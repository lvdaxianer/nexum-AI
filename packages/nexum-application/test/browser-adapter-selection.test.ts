import { expect, test } from "bun:test"
import { createNexumBrowserAdapterRegistry, createNexumBrowserArtifactStore, type McpPort, type NexumBrowserBackend } from "@nexum/core"
import type { BrowserAdapterSelection, BrowserBackendDescriptor, BrowserObservation, BrowserPage, BrowserSelection, BrowserSession } from "@nexum/protocol"
import { createEmbeddedRuntime, createNexumApplicationBrowserRuntime } from "../src/index.ts"

test("Application 只初始化用户选择的 Browser Adapter", async () => {
  const backend = createBackend()
  const selection: BrowserAdapterSelection = { adapterID: "selected", mode: "normalized" }
  const registry = createNexumBrowserAdapterRegistry({
    adapters: [{
      descriptor: {
        adapterID: selection.adapterID,
        name: "Selected Browser Adapter",
        status: "available",
        modes: [selection.mode],
        capabilities: ["browser.observe", "browser.navigate"],
      },
      createBackend: () => backend,
    }],
  })

  const runtime = createNexumApplicationBrowserRuntime({ adapterRegistry: registry, adapterSelection: selection })

  expect(runtime.backend).toBe(backend)
  expect(runtime.adapter?.adapterID).toBe(selection.adapterID)
  await runtime.close()
})

test("Application 使用统一 Browser Selection 初始化 Normalized Adapter", async () => {
  const backend = createBackend()
  const selection: BrowserSelection = { mode: "normalized", adapterID: "selected", serverID: "browser-use", scope: { kind: "global" } }
  const registry = createNexumBrowserAdapterRegistry({
    adapters: [{
      descriptor: {
        adapterID: selection.adapterID,
        name: "Selected Browser Adapter",
        status: "available",
        modes: [selection.mode],
        capabilities: ["browser.observe"],
      },
      createBackend: () => backend,
    }],
  })

  const runtime = createNexumApplicationBrowserRuntime({ selection, adapterRegistry: registry })

  expect(runtime.backend).toBe(backend)
  expect(runtime.adapter?.adapterID).toBe("selected")
  await runtime.close()
})

test("未配置 Browser 时 Embedded Runtime 不创建 Browser Runtime", () => {
  expect(createEmbeddedRuntime().browserRuntime).toBeUndefined()
})

test("Browser Passthrough Selection 复用 browser.mcp 且不创建 Browser Runtime", async () => {
  const listed: string[] = []
  const selection: BrowserSelection = { mode: "passthrough", serverID: "browser-use" }
  const mcp: McpPort = {
    async listServers() { return [{ id: "browser-use", name: "Browser Use", status: "connected" as const }] },
    async listTools(serverID) {
      listed.push(serverID)
      return [{ name: "snapshot" }]
    },
    async listResources() { return [] },
    async listPrompts() { return [] },
    async callTool() { return { ok: true, output: "ok" } },
  }

  const runtime = createEmbeddedRuntime({ browser: { selection, mcp } })
  await runtime.mcpReady

  expect(runtime.browserRuntime).toBeUndefined()
  expect(listed).toContain("browser-use")
  await runtime.close()
})

test("Browser Runtime 关闭 owned Adapter Registry，并在删除 Session 时清理 Browser owner 资源", async () => {
  const events: string[] = []
  let adapterClosed = 0
  const backend = createBackend()
  const registry = createNexumBrowserAdapterRegistry({
    adapters: [{
      descriptor: {
        adapterID: "owned",
        name: "Owned Browser Adapter",
        status: "available",
        modes: ["normalized"],
        capabilities: ["browser.observe", "browser.navigate"],
      },
      createBackend: () => backend,
      close: async () => {
        adapterClosed += 1
      },
    }],
  })
  const artifactStore = createNexumBrowserArtifactStore()
  const runtime = createEmbeddedRuntime({
    browser: {
      adapterRegistry: registry,
      adapterSelection: { adapterID: "owned", mode: "normalized" },
      adapterRegistryOwnership: "owned",
      artifactStore,
      events: {
        publish: async (event) => {
          events.push(event.type)
        },
      },
    },
  })
  const session = await runtime.sessionService.create({ directory: process.cwd(), name: "browser owner" })
  const browserSession = await runtime.browserRuntime!.controller.createSession({
    workspaceID: `workspace:${session.directory}`,
    ownerSessionID: session.sessionID,
    backend: "headless-local",
  })
  await runtime.browserRuntime!.controller.createPage(browserSession.id, { url: "about:blank" }, { callerSessionID: session.sessionID })

  expect(runtime.browserRuntime!.artifactStore).toBe(artifactStore)
  await runtime.sessionService.delete(session.sessionID)
  expect(runtime.browserRuntime!.controller.listSessions().find((item) => item.id === browserSession.id)?.status).toBe("closed")
  expect(events).toEqual(["browser.session.created", "browser.page.created", "browser.page.closed", "browser.session.closed"])

  await runtime.close()
  expect(adapterClosed).toBe(1)
})

test("Normalized Browser Selection 不加载选中 MCP Server 的 raw 工具", async () => {
  const listed: string[] = []
  const selection: BrowserSelection = { mode: "normalized", adapterID: "browser-use-mcp", serverID: "browser-use" }
  const mcp: McpPort = {
    async listServers() { return [{ id: "browser-use", name: "Browser Use", status: "connected" as const }] },
    async listTools(serverID) {
      listed.push(serverID)
      return [{ name: "snapshot" }]
    },
    async listResources() { return [] },
    async listPrompts() { return [] },
    async callTool() { return { ok: true, output: "raw" } },
  }
  const registry = createNexumBrowserAdapterRegistry({
    adapters: [{
      descriptor: {
        adapterID: "browser-use-mcp",
        name: "Browser Use MCP",
        status: "available",
        modes: ["normalized"],
        capabilities: ["browser.observe"],
      },
      createBackend: () => createBackend(),
    }],
  })

  const runtime = createEmbeddedRuntime({ browser: { selection, adapterRegistry: registry, mcp } })
  await runtime.mcpReady

  expect(listed).toEqual([])
  await runtime.close()
})

function createBackend(): NexumBrowserBackend {
  const descriptor: BrowserBackendDescriptor = {
    backend: "headless-local",
    status: "available",
    headed: false,
    capabilities: ["browser.observe", "browser.navigate"],
  }
  return {
    descriptor,
    createSession: async () => {},
    closeSession: async () => {},
    createPage: async (_session: BrowserSession, input) => ({ url: input.url ?? "about:blank", status: "ready", createdAt: new Date().toISOString() }),
    observe: async (session: BrowserSession, page: BrowserPage): Promise<Omit<BrowserObservation, "observationID" | "revision">> => ({
      browserSessionID: session.id,
      pageID: page.id,
      url: page.url,
      elementRefs: [],
      occurredAt: new Date().toISOString(),
    }),
    act: async () => ({ status: "completed", completedAt: new Date().toISOString() }),
  }
}

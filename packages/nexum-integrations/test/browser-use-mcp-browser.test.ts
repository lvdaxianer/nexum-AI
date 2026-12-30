import { expect, test } from "bun:test"
import { createNexumBrowserArtifactStore, createNexumBrowserController } from "@nexum/core"
import type { McpPort } from "@nexum/core"
import type { BrowserAdapterSelection } from "@nexum/protocol"
import { createBrowserUseMcpBrowserAdapter } from "../src/index.ts"

test("browser-use MCP Adapter 显式映射 exec、screenshot、diagnostics 和 credentialRef login", async () => {
  const calls: Array<{ readonly toolName: string; readonly input: Record<string, unknown> }> = []
  const mcp = createFakeMcp(calls)
  const adapter = createBrowserUseMcpBrowserAdapter({ mcp, serverID: "browser-use", credentialRef: "credential:browser-use", artifactStore: createNexumBrowserArtifactStore() })
  expect(adapter.descriptor.adapterID).toBe("browser-use-mcp")
  expect(adapter.descriptor.modes).toEqual(["normalized"])

  const backend = adapter.createBackend({ adapterID: "browser-use-mcp", mode: "normalized" } satisfies BrowserAdapterSelection)
  const controller = createNexumBrowserController({
    backend,
    permission: { authorize: () => true, authorizeLogin: ({ credentialRef }) => credentialRef === "credential:browser-use" },
  })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-remote" })
  const page = await controller.createPage(session.id, { url: "https://example.test" })
  await controller.observe(page.id)
  const screenshot = await controller.act(page.id, { type: "screenshot", actionID: "action-001", pageID: page.id })
  expect(screenshot.screenshotRef).toMatch(/^browser:\/\/browser-artifact-/)
  await backend.diagnostics?.(session, page, { kinds: ["console", "network"] })
  await controller.login(page.id, { credentialRef: "credential:browser-use" })

  expect(calls.map((call) => call.toolName)).toEqual([
    "browser_exec",
    "browser_exec",
    "browser_screenshot",
    "browser_exec",
    "browser_exec",
    "browser_login",
  ])
  expect(calls[0]?.input.code).toContain("goto_url")
  expect(calls[2]?.input).toEqual({ full: false })
  expect(calls[5]?.input).toEqual({ force: false })
})

test("browser-use MCP Adapter 使用 selection 覆盖默认 Server 和 Scope", async () => {
  const calls: Array<{ readonly operation: string; readonly serverID?: string; readonly scope?: unknown }> = []
  const mcp: McpPort = {
    ...createFakeMcp([]),
    listTools: async (serverID, scope) => {
      calls.push({ operation: "listTools", serverID, scope })
      return [{ name: "browser_exec" }, { name: "browser_screenshot" }]
    },
    callTool: async (input) => {
      calls.push({ operation: "callTool", serverID: input.serverID, scope: input.scope })
      return { ok: true, output: "page-info" }
    },
  }
  const adapter = createBrowserUseMcpBrowserAdapter({ mcp, serverID: "default-server" })
  const backend = adapter.createBackend({
    adapterID: "browser-use-mcp",
    mode: "normalized",
    serverID: "selected-server",
    scope: { kind: "session", sessionID: "session_a" },
  })
  const controller = createNexumBrowserController({ backend, permission: { authorize: () => true } })

  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-remote", ownerSessionID: "session_a" })
  await controller.createPage(session.id, { url: "about:blank" }, { callerSessionID: "session_a" })

  expect(calls).toEqual([
    { operation: "listTools", serverID: "selected-server", scope: { kind: "session", sessionID: "session_a" } },
  ])
})

test("browser-use MCP Adapter 不自动转换未知工具且保留 stale observation 约束", async () => {
  const calls: Array<{ readonly toolName: string; readonly input: Record<string, unknown> }> = []
  const adapter = createBrowserUseMcpBrowserAdapter({ mcp: createFakeMcp(calls), serverID: "browser-use" })
  const backend = adapter.createBackend({ adapterID: "browser-use-mcp", mode: "normalized" })
  const controller = createNexumBrowserController({ backend, permission: { authorize: () => true } })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-remote" })
  const page = await controller.createPage(session.id, { url: "https://example.test" })
  const first = await controller.observe(page.id)
  await controller.observe(page.id)

  await expect(controller.act(page.id, {
    type: "click",
    actionID: "stale-click",
    pageID: page.id,
    observationID: first.observationID,
    revision: first.revision,
    elementRef: "#submit",
  })).rejects.toMatchObject({ code: "browser_observation_stale" })
  expect(calls.some((call) => call.toolName === "browser_feedback")).toBe(false)
})

test("browser-use MCP Adapter 将上游错误归一化", async () => {
  const calls: Array<{ readonly toolName: string; readonly input: Record<string, unknown> }> = []
  const adapter = createBrowserUseMcpBrowserAdapter({ mcp: createFakeMcp(calls, true), serverID: "browser-use" })
  const backend = adapter.createBackend({ adapterID: "browser-use-mcp", mode: "normalized" })
  const controller = createNexumBrowserController({ backend, permission: { authorize: () => true } })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-remote" })

  await expect(controller.createPage(session.id, { url: "https://example.test" })).rejects.toMatchObject({ code: "browser_upstream_failed" })
})

function createFakeMcp(calls: Array<{ readonly toolName: string; readonly input: Record<string, unknown> }>, fail = false): McpPort {
  return {
    listServers: async () => [{ id: "browser-use", name: "browser-use", status: "connected" }],
    listTools: async () => ["browser_exec", "browser_screenshot", "browser_login", "browser_feedback"].map((name) => ({ name })),
    listResources: async () => [],
    listPrompts: async () => [],
    callTool: async (input) => {
      calls.push({ toolName: input.toolName, input: input.input })
      if (fail) return { ok: false, output: "upstream disconnected", errorCode: "tool_failed", status: "failed" }
      return { ok: true, output: input.toolName === "browser_screenshot" ? "screenshot-bytes" : "page-info" }
    },
  }
}

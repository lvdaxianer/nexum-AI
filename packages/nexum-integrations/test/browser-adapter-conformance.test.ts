import { expect, test } from "bun:test"
import { createNexumBrowserArtifactStore, createNexumBrowserController, type McpPort, type NexumBrowserAdapter } from "@nexum/core"
import type { BrowserAdapterSelection, BrowserBackendDescriptor, BrowserObservation, BrowserPage, BrowserSession } from "@nexum/protocol"
import {
  createBrowserUseMcpBrowserAdapter,
  createBrowserbaseBrowserAdapter,
  createChromeDevToolsBrowserAdapter,
  createPlaywrightMcpBrowserAdapter,
  type BrowserbaseTransport,
  type NexumRemoteBrowserTransport,
} from "../src/index.ts"

test("所有 Browser Adapter 通过统一生命周期和 stale observation conformance", async () => {
  const fixtures = [
    createPlaywrightFixture(),
    createChromeFixture(),
    createBrowserUseFixture(),
    createBrowserbaseFixture(),
  ]

  for (const fixture of fixtures) await runConformance(fixture)
})

async function runConformance(fixture: Fixture): Promise<void> {
  const selection: BrowserAdapterSelection = { adapterID: fixture.adapter.descriptor.adapterID, mode: "normalized" }
  const backend = fixture.adapter.createBackend(selection)
  expect(fixture.adapter.descriptor.modes).toContain("normalized")
  expect(fixture.adapter.descriptor.adapterID).not.toBe("passthrough")
  expect(backend.descriptor.backend).toBe(fixture.backend)

  const controller = createNexumBrowserController({ backend, permission: { authorize: () => true } })
  const ownerSessionID = `session:${fixture.name}:owner`
  const session = await controller.createSession({ workspaceID: `workspace:${fixture.name}`, ownerSessionID, backend: fixture.backend })
  const page = await controller.createPage(session.id, { url: "about:blank" }, { callerSessionID: ownerSessionID })
  const callsBeforeOwnershipCheck = fixture.calls.events.length
  await expect(controller.observe(page.id, {}, { callerSessionID: `session:${fixture.name}:other` })).rejects.toMatchObject({ code: "browser_ownership_denied" })
  expect(fixture.calls.events).toHaveLength(callsBeforeOwnershipCheck)
  const first = await controller.observe(page.id, {}, { callerSessionID: ownerSessionID })
  await controller.observe(page.id, {}, { callerSessionID: ownerSessionID })
  await expect(controller.act(page.id, {
    type: "click",
    actionID: "stale-action",
    pageID: page.id,
    observationID: first.observationID,
    revision: first.revision,
    elementRef: "@e1",
  }, { callerSessionID: ownerSessionID })).rejects.toMatchObject({ code: "browser_observation_stale" })
  await controller.act(page.id, { type: "navigate", actionID: "navigate-action", pageID: page.id, url: "https://example.test/next" }, { callerSessionID: ownerSessionID })
  await controller.closeSession(session.id, { callerSessionID: ownerSessionID })
  await controller.closeSession(session.id, { callerSessionID: ownerSessionID })
  await backend.close?.()

  expect(fixture.calls.events).not.toContain("browser_feedback")
}

type Fixture = {
  readonly name: string
  readonly adapter: NexumBrowserAdapter
  readonly backend: "cdp-attach" | "headless-remote"
  readonly calls: { readonly events: string[]; closed: boolean }
}

function createPlaywrightFixture(): Fixture {
  const calls: { events: string[]; closed: boolean } = { events: [], closed: false }
  const adapter = createPlaywrightMcpBrowserAdapter({ mcp: createMcp(calls, ["browser_navigate", "browser_snapshot", "browser_click", "browser_type", "browser_press_key", "browser_run_code_unsafe", "browser_wait_for", "browser_take_screenshot"]), serverID: "playwright" })
  return { name: "playwright", adapter, backend: "headless-remote", calls }
}

function createChromeFixture(): Fixture {
  const calls: { events: string[]; closed: boolean } = { events: [], closed: false }
  const transport: NexumRemoteBrowserTransport = {
    descriptor: descriptor("cdp-attach"),
    createSession: async () => { calls.events.push("createSession") },
    closeSession: async () => { calls.events.push("closeSession") },
    createPage: async (_session, input) => ({ url: input.url ?? "about:blank", status: "ready", createdAt: new Date().toISOString() }),
    closePage: async () => { calls.events.push("closePage") },
    observe: async (session, page) => observation(session, page),
    act: async () => ({ status: "completed", completedAt: new Date().toISOString() }),
    close: async () => { calls.closed = true },
  }
  return { name: "chrome-devtools", adapter: createChromeDevToolsBrowserAdapter({ transport }), backend: "cdp-attach", calls }
}

function createBrowserUseFixture(): Fixture {
  const calls: { events: string[]; closed: boolean } = { events: [], closed: false }
  const mcp = createMcp(calls, ["browser_exec", "browser_screenshot", "browser_login", "browser_feedback"])
  return { name: "browser-use", adapter: createBrowserUseMcpBrowserAdapter({ mcp, serverID: "browser-use", artifactStore: createNexumBrowserArtifactStore() }), backend: "headless-remote", calls }
}

function createBrowserbaseFixture(): Fixture {
  const calls: { events: string[]; closed: boolean } = { events: [], closed: false }
  const transport: BrowserbaseTransport = {
    createSession: async () => ({ remoteSessionID: "remote-1" }),
    closeSession: async () => { calls.events.push("closeSession") },
    createPage: async (_remote, _session, input) => ({ url: input.url ?? "about:blank", status: "ready", createdAt: new Date().toISOString() }),
    closePage: async () => { calls.events.push("closePage") },
    observe: async (remote, session, page) => observation(session, page),
    act: async () => ({ status: "completed", completedAt: new Date().toISOString() }),
    close: async () => { calls.closed = true },
  }
  return { name: "browserbase", adapter: createBrowserbaseBrowserAdapter({ transport, credentialRef: "credential:browserbase" }), backend: "headless-remote", calls }
}

function createMcp(calls: { readonly events: string[]; closed: boolean }, tools: readonly string[]): McpPort {
  return {
    listServers: async () => [{ id: "server", name: "server", status: "connected" }],
    listTools: async () => tools.map((name) => ({ name })),
    listResources: async () => [],
    listPrompts: async () => [],
    callTool: async (input) => {
      calls.events.push(input.toolName)
      return { ok: true, output: input.toolName === "browser_screenshot" ? "screenshot" : "page-info" }
    },
  }
}

function descriptor(backend: "cdp-attach" | "headless-remote"): BrowserBackendDescriptor {
  return { backend, status: "available", headed: backend === "cdp-attach", capabilities: ["browser.session.create", "browser.session.close", "browser.page.create", "browser.page.close", "browser.observe", "browser.navigate", "browser.click"] }
}

function observation(session: BrowserSession, page: BrowserPage): Promise<Omit<BrowserObservation, "observationID" | "revision">> {
  return Promise.resolve({ browserSessionID: session.id, pageID: page.id, url: page.url, elementRefs: [], occurredAt: new Date().toISOString() })
}

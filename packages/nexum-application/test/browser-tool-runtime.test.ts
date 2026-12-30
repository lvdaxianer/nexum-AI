import { expect, test } from "bun:test"
import { createNexumBrowserController, type NexumBrowserBackend, type NexumSessionService } from "@nexum/core"
import { createNexumBrowserToolRuntime } from "../src/browser-tool-runtime.ts"
import type { BrowserActionResult, BrowserBackendDescriptor, BrowserConsoleMessage, BrowserLoginResult, BrowserNetworkRequest, BrowserObservation, BrowserPage, BrowserRequestResult, BrowserSession } from "@nexum/protocol"

test("Browser Tool Runtime 注册完整工具集并隔离 Session", async () => {
  const sessions = createSessions()
  const backend = createFakeBackend()
  const controller = createNexumBrowserController({ backend })
  const tools = createNexumBrowserToolRuntime({ controller, sessions, backend: "headless-local" })
  const first = await sessions.create({ directory: process.cwd() })
  const second = await sessions.create({ directory: process.cwd() })

  expect(tools.definitions.map((definition) => definition.name)).toEqual([
    "browser_snapshot",
    "browser_navigate",
    "browser_click",
    "browser_fill",
    "browser_press",
    "browser_scroll",
    "browser_wait",
    "browser_screenshot",
    "browser_console_messages",
    "browser_network_requests",
    "browser_request",
    "browser_login",
  ])

  const snapshot = await tools.execute(request(first.sessionID, "browser_snapshot", {}))
  expect(snapshot.ok).toBe(true)
  const observation = JSON.parse(snapshot.output) as BrowserObservation
  const pageID = observation.pageID
  const action = await tools.execute(request(first.sessionID, "browser_click", {
    pageID,
    observationID: observation.observationID,
    revision: observation.revision,
    elementRef: "@e1",
  }))
  expect(action.ok).toBe(true)
  await tools.execute(request(first.sessionID, "browser_snapshot", { pageID }))

  const stale = await tools.execute(request(first.sessionID, "browser_click", {
    pageID,
    observationID: observation.observationID,
    revision: observation.revision,
    elementRef: "@e1",
  }))
  expect(stale.ok).toBe(false)

  const denied = await tools.execute(request(second.sessionID, "browser_snapshot", { pageID }))
  expect(denied.ok).toBe(false)
})

test("Browser Tool Runtime 只暴露 Adapter 支持的能力", async () => {
  const sessions = createSessions()
  const backend = createFakeBackend()
  const controller = createNexumBrowserController({ backend })
  const tools = createNexumBrowserToolRuntime({
    controller,
    sessions,
    backend: "headless-local",
    capabilities: ["browser.observe", "browser.navigate"],
  })

  expect(tools.definitions.map((definition) => definition.name)).toEqual(["browser_snapshot", "browser_navigate"])
  const session = await sessions.create({ directory: process.cwd() })
  const unsupported = await tools.execute(request(session.sessionID, "browser_click", {}))
  expect(unsupported).toMatchObject({ ok: false, errorCode: "browser_unsupported_capability", status: "failed" })
})

test("Browser Tool Runtime 映射诊断、请求和 credentialRef 登录工具", async () => {
  const sessions = createSessions()
  const backend = createExtendedBackend()
  const controller = createNexumBrowserController({
    backend,
    permission: {
      authorize: () => true,
      authorizeRequest: () => true,
      authorizeLogin: () => true,
    },
  })
  const tools = createNexumBrowserToolRuntime({
    controller,
    sessions,
    backend: "headless-local",
    capabilities: ["browser.console.read", "browser.network.read", "browser.request", "browser.auth.login"],
  })
  const session = await sessions.create({ directory: process.cwd() })

  expect(tools.definitions.map((definition) => definition.name)).toEqual([
    "browser_console_messages",
    "browser_network_requests",
    "browser_request",
    "browser_login",
  ])
  await expect(tools.execute(request(session.sessionID, "browser_console_messages", { limit: 10 }))).resolves.toMatchObject({ ok: true })
  await expect(tools.execute(request(session.sessionID, "browser_network_requests", { limit: 10 }))).resolves.toMatchObject({ ok: true })
  const response = await tools.execute(request(session.sessionID, "browser_request", { url: "http://localhost:3000/api", method: "GET" }))
  expect(response).toMatchObject({ ok: true })
  expect(JSON.parse(response.output)).toMatchObject({ bodyRef: "browser://response-001" })
  await expect(tools.execute(request(session.sessionID, "browser_login", { credentialRef: "credential:example" }))).resolves.toMatchObject({ ok: true })
  const rawHeader = await tools.execute(request(session.sessionID, "browser_request", { url: "http://localhost:3000/api", method: "GET", headers: { authorization: "secret" } }))
  expect(rawHeader).toMatchObject({ ok: true })
  expect(JSON.parse(rawHeader.output)).not.toHaveProperty("headers.authorization")

  const requestCalls: number[] = []
  const loginCalls: number[] = []
  const deniedController = createNexumBrowserController({
    backend: createExtendedBackend({ requestCalls, loginCalls }),
    permission: { authorize: () => true, authorizeRequest: () => false, authorizeLogin: () => false },
  })
  const deniedTools = createNexumBrowserToolRuntime({ controller: deniedController, sessions, backend: "headless-local", capabilities: ["browser.request"] })
  const denied = await deniedTools.execute(request(session.sessionID, "browser_request", { url: "http://localhost:3000/api", method: "GET" }))
  expect(denied).toMatchObject({ ok: false, errorCode: "tool_failed", status: "failed" })
  const deniedLoginTools = createNexumBrowserToolRuntime({ controller: deniedController, sessions, backend: "headless-local", capabilities: ["browser.auth.login"] })
  const deniedLogin = await deniedLoginTools.execute(request(session.sessionID, "browser_login", { credentialRef: "credential:example" }))
  expect(deniedLogin).toMatchObject({ ok: false, errorCode: "tool_failed", status: "failed" })
  expect(requestCalls).toHaveLength(0)
  expect(loginCalls).toHaveLength(0)
})

function request(sessionID: string, toolName: string, input: Record<string, unknown>) {
  return { sessionID, toolName, action: toolName, resource: toolName, input }
}

function createSessions(): NexumSessionService {
  const sessions = new Map<string, Awaited<ReturnType<NexumSessionService["create"]>>>()
  return {
    create: async (input) => {
      const session = {
        sessionID: input.sessionID ?? crypto.randomUUID(),
        name: input.name ?? "browser-test",
        directory: input.directory,
        status: "idle" as const,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      sessions.set(session.sessionID, session)
      return session
    },
    get: async (sessionID) => sessions.get(sessionID),
    list: async () => [...sessions.values()],
    update: async () => { throw new Error("not implemented") },
    setMode: async () => { throw new Error("not implemented") },
    setGoalMode: async () => { throw new Error("not implemented") },
    setStatus: async () => { throw new Error("not implemented") },
    delete: async (sessionID) => { sessions.delete(sessionID) },
  }
}

function createFakeBackend(): NexumBrowserBackend {
  const descriptor: BrowserBackendDescriptor = {
    backend: "headless-local",
    status: "available",
    headed: false,
    capabilities: [
      "browser.session.create",
      "browser.session.close",
      "browser.page.create",
      "browser.page.close",
      "browser.observe",
      "browser.navigate",
      "browser.click",
      "browser.fill",
      "browser.press",
      "browser.scroll",
      "browser.wait",
      "browser.screenshot",
    ],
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
      elementRefs: [{ ref: "@e1", role: "button", name: "Submit" }],
      occurredAt: new Date().toISOString(),
    }),
    act: async (): Promise<Omit<BrowserActionResult, "actionID" | "pageID">> => ({ status: "completed", completedAt: new Date().toISOString() }),
  }
}

function createExtendedBackend(options: { readonly requestCalls?: number[]; readonly loginCalls?: number[] } = {}): NexumBrowserBackend {
  const base = createFakeBackend()
  const consoleMessage: BrowserConsoleMessage = { level: "info", text: "ready", timestamp: new Date().toISOString() }
  const networkRequest: BrowserNetworkRequest = { requestID: "request-001", url: "http://localhost:3000/api", method: "GET", status: 200 }
  const requestResult: BrowserRequestResult = { status: 200, headers: { "content-type": "application/json" }, bodyRef: "browser://response-001", truncated: false }
  const loginResult: BrowserLoginResult = { status: "authenticated" }
  return {
    ...base,
    consoleMessages: async () => [consoleMessage],
    networkRequests: async () => [networkRequest],
    request: async () => {
      options.requestCalls?.push(1)
      return requestResult
    },
    login: async () => {
      options.loginCalls?.push(1)
      return loginResult
    },
  }
}

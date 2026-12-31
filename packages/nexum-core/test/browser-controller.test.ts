import { expect, test } from "bun:test"
import {
  createNexumBrowserController,
  NexumBrowserError,
  type NexumBrowserBackend,
} from "../src/browser-controller.ts"
import type {
  BrowserAction,
  BrowserActionResult,
  BrowserBackendDescriptor,
  BrowserConsoleMessage,
  BrowserDiagnostic,
  BrowserLoginInput,
  BrowserLoginResult,
  BrowserNetworkRequest,
  BrowserObservation,
  BrowserPage,
  BrowserRequestInput,
  BrowserRequestResult,
  BrowserSession,
  BrowserSessionCreateInput,
} from "@nexum/protocol"
import { NEXUM_BROWSER_LIMITS } from "@nexum/protocol"

const createdAt = "2026-12-20T00:00:00.000Z"

test("BrowserController 隔离 owner，并为 observation/action 发布有序事件", async () => {
  const events: Array<{ readonly type: string; readonly data?: Record<string, unknown> }> = []
  const controller = createNexumBrowserController({
    backend: createFakeBackend(),
    events: {
      publish: async (event) => {
        events.push(event)
      },
    },
  })
  const session = await controller.createSession({
    workspaceID: "workspace_001",
    ownerSessionID: "session_a",
    backend: "headless-local",
  })
  const page = await controller.createPage(session.id, { url: "http://localhost:3000" }, { callerSessionID: "session_a" })
  const observation = await controller.observe(page.id, {}, { callerSessionID: "session_a" })
  const action: BrowserAction = {
    type: "click",
    actionID: "action_001",
    pageID: page.id,
    observationID: observation.observationID,
    revision: observation.revision,
    elementRef: "@e1",
  }

  await expect(controller.observe(page.id, {}, { callerSessionID: "session_b" })).rejects.toMatchObject({
    code: "browser_ownership_denied",
  })
  await expect(controller.act(page.id, action, { callerSessionID: "session_a" })).resolves.toMatchObject({
    status: "completed",
  })
  expect(events.map((event) => event.type)).toEqual([
    "browser.session.created",
    "browser.page.created",
    "browser.page.observed",
    "browser.action.started",
    "browser.action.completed",
  ])
})

test("旧 observation revision 被拒绝且不会调用 backend action", async () => {
  const backend = createFakeBackend()
  const controller = createNexumBrowserController({ backend })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-local" })
  const page = await controller.createPage(session.id, { url: "http://localhost:3000" })
  const first = await controller.observe(page.id)
  await controller.observe(page.id)
  const stale: BrowserAction = {
    type: "click",
    actionID: "action_stale",
    pageID: page.id,
    observationID: first.observationID,
    revision: first.revision,
    elementRef: "@e1",
  }

  await expect(controller.act(page.id, stale)).rejects.toBeInstanceOf(NexumBrowserError)
  await expect(controller.act(page.id, stale)).rejects.toMatchObject({ code: "browser_observation_stale" })
  expect(backend.actions).toHaveLength(0)
})

test("导航成功后更新 Page URL、观察结果和 navigated 事件", async () => {
  const events: string[] = []
  const controller = createNexumBrowserController({
    backend: createFakeBackend(),
    events: { publish: async (event) => { events.push(event.type) } },
  })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-local" })
  const page = await controller.createPage(session.id, { url: "about:blank" })

  await expect(controller.act(page.id, {
    type: "navigate",
    actionID: "navigate_001",
    pageID: page.id,
    url: "http://localhost:3000/next",
  })).resolves.toMatchObject({ status: "completed" })

  const observation = await controller.observe(page.id)
  expect(observation.url).toBe("http://localhost:3000/next")
  expect(events).toContain("browser.page.navigated")
})

test("导航权限拒绝时不调用 backend，并返回稳定错误", async () => {
  const backend = createFakeBackend()
  const controller = createNexumBrowserController({
    backend,
    permission: {
      authorize: ({ action }) => action.type !== "navigate" || action.url.startsWith("http://localhost"),
    },
  })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-local" })
  const page = await controller.createPage(session.id, { url: "http://localhost:3000" })
  const action: BrowserAction = {
    type: "navigate",
    actionID: "action_denied",
    pageID: page.id,
    url: "https://external.example.com",
  }

  await expect(controller.act(page.id, action)).rejects.toMatchObject({ code: "browser_navigation_denied" })
  expect(backend.actions).toHaveLength(0)
})

test("重复关闭 Browser Session 只释放一次 Page 和 Backend 资源", async () => {
  const closeSessionCalls: string[] = []
  const closePageCalls: string[] = []
  const backend: NexumBrowserBackend = {
    ...createFakeBackend(),
    closeSession: async (sessionID) => { closeSessionCalls.push(sessionID) },
    closePage: async (_session, page) => { closePageCalls.push(page.id) },
  }
  const controller = createNexumBrowserController({ backend })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-local" })
  await controller.createPage(session.id, { url: "http://localhost:3000" })

  await controller.closeSession(session.id)
  await controller.closeSession(session.id)

  expect(closePageCalls).toHaveLength(1)
  expect(closeSessionCalls).toEqual([session.id])
})

test("Controller 将通用 diagnostics 归一化为 Console 和 Network Contract", async () => {
  const diagnostics: readonly BrowserDiagnostic[] = [
    { kind: "console", level: "error", message: "console failed", metadata: { occurredAt: createdAt, source: "page" } },
    { kind: "network", level: "info", message: "request completed", metadata: { occurredAt: createdAt, url: "http://localhost:3000/api?token=secret", method: "GET", status: 200 } },
  ]
  const backend: NexumBrowserBackend = {
    ...createFakeBackend(),
    diagnostics: async (_session, _page, input) => diagnostics.filter((diagnostic) => input.kinds.includes(diagnostic.kind)),
  }
  const controller = createNexumBrowserController({ backend })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-local" })
  const page = await controller.createPage(session.id, { url: "http://localhost:3000" })

  await expect(controller.consoleMessages(page.id)).resolves.toEqual([{ level: "error", text: "console failed", timestamp: createdAt, source: "page" }])
  await expect(controller.networkRequests(page.id)).resolves.toEqual([{ requestID: expect.any(String), url: "http://localhost:3000/api", method: "GET", status: 200 }])
})

test("Controller 统一执行 diagnostics、request、login 和 profile ownership", async () => {
  const backend = createExtendedBackend()
  const controller = createNexumBrowserController({
    backend,
    permission: {
      authorize: () => true,
      authorizeRequest: () => true,
      authorizeLogin: ({ credentialRef }) => credentialRef === "credential:example",
    },
  })
  const session = await controller.createSession({ workspaceID: "workspace_001", ownerSessionID: "session_a", backend: "headless-local" })
  const page = await controller.createPage(session.id, { url: "http://localhost:3000" }, { callerSessionID: "session_a" })

  await expect(controller.consoleMessages(page.id, 1000, { callerSessionID: "session_b" })).rejects.toMatchObject({ code: "browser_ownership_denied" })
  expect(await controller.consoleMessages(page.id, 1000, { callerSessionID: "session_a" })).toEqual([{ level: "error", text: "failed", timestamp: createdAt }])
  expect(backend.consoleLimits).toEqual([500])
  expect(await controller.networkRequests(page.id, 10, { callerSessionID: "session_a" })).toEqual([{ requestID: "request_001", url: "http://localhost:3000/api", method: "GET", status: 200 }])

  const response = await controller.request(page.id, { url: "http://localhost:3000/api", method: "GET" }, { callerSessionID: "session_a" })
  expect(response.headers).toEqual({ "content-type": "application/json" })
  expect(response.bodyRef).toBe("browser://response-001")
  await expect(controller.login(page.id, { credentialRef: "credential:wrong" }, { callerSessionID: "session_a" })).rejects.toMatchObject({ code: "browser_profile_denied" })
  await expect(controller.login(page.id, { credentialRef: "credential:example" }, { callerSessionID: "session_a" })).resolves.toEqual({ status: "authenticated" })
  await expect(controller.profileStatus(session.id, { callerSessionID: "session_b" })).rejects.toMatchObject({ code: "browser_ownership_denied" })
  await expect(controller.profileStatus(session.id, { callerSessionID: "session_a" })).resolves.toEqual({ authenticated: true, profileID: undefined })
})

test("Controller 拒绝被 Backend 标记为超限的 response", async () => {
  const backend = createExtendedBackend({ truncated: true })
  const controller = createNexumBrowserController({ backend, permission: { authorize: () => true, authorizeRequest: () => true } })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-local" })
  const page = await controller.createPage(session.id, { url: "http://localhost:3000" })

  await expect(controller.request(page.id, { url: "http://localhost:3000/api", method: "GET" })).rejects.toMatchObject({ code: "browser_response_limit_exceeded" })
})

test("request 和 login 权限拒绝时 Backend 不收到调用", async () => {
  const requestCalls: number[] = []
  const loginCalls: number[] = []
  const backend = createExtendedBackend({ requestCalls, loginCalls })
  const controller = createNexumBrowserController({
    backend,
    permission: { authorize: () => true, authorizeRequest: () => false, authorizeLogin: () => false },
  })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-local" })
  const page = await controller.createPage(session.id, { url: "http://localhost:3000" })

  await expect(controller.request(page.id, { url: "http://localhost:3000/api", method: "GET" })).rejects.toMatchObject({ code: "browser_request_denied" })
  await expect(controller.login(page.id, { credentialRef: "credential:example" })).rejects.toMatchObject({ code: "browser_profile_denied" })
  expect(requestCalls).toHaveLength(0)
  expect(loginCalls).toHaveLength(0)
})

test("request 在 URL、method、body、timeout 和敏感字段越界时不调用 Backend", async () => {
  const requestCalls: number[] = []
  const backend = createExtendedBackend({ requestCalls })
  const controller = createNexumBrowserController({
    backend,
    permission: { authorize: () => true, authorizeRequest: () => true },
  })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-local" })
  const page = await controller.createPage(session.id, { url: "http://localhost:3000" })
  const invalidRequests: BrowserRequestInput[] = [
    { url: "file:///tmp/request", method: "GET" },
    { url: "http://localhost:3000/api", method: "OPTIONS" as BrowserRequestInput["method"] },
    { url: "http://localhost:3000/api", method: "POST", body: "a".repeat(NEXUM_BROWSER_LIMITS.requestBodyBytes + 1) },
    { url: "http://localhost:3000/api", method: "GET", timeoutMs: NEXUM_BROWSER_LIMITS.requestTimeoutMs + 1 },
    { url: "http://localhost:3000/api", method: "GET", headers: { "x-api-key": "sensitive" } },
  ]

  await Promise.all(invalidRequests.map((input) => expect(controller.request(page.id, input)).rejects.toMatchObject({ code: expect.stringMatching(/^browser_(invalid_request|sensitive_data_denied)$/) })))
  expect(requestCalls).toHaveLength(0)
})

test("Controller 拒绝敏感请求输入并限制诊断输出", async () => {
  const backend = createExtendedBackend({ longDiagnostics: true })
  const controller = createNexumBrowserController({ backend, permission: { authorize: () => true, authorizeRequest: () => true } })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-local" })
  const page = await controller.createPage(session.id, { url: "http://localhost:3000" })

  const consoleMessages = await controller.consoleMessages(page.id)
  expect(Buffer.byteLength(consoleMessages[0]!.text, "utf8")).toBeLessThanOrEqual(8 * 1024)
  const networkRequests = await controller.networkRequests(page.id)
  expect(networkRequests[0]!.url).not.toContain("token=")
  await expect(controller.request(page.id, {
    url: "http://localhost:3000/api",
    method: "GET",
    headers: { Authorization: "Bearer secret" },
  })).rejects.toMatchObject({ code: "browser_sensitive_data_denied" })
  await expect(controller.login(page.id, { credentialRef: "credential:example", loginURL: "file:///tmp/login.html" })).rejects.toMatchObject({ code: "browser_invalid_request" })
  await controller.clearProfile(session.id)
  expect(backend.profileClears).toEqual([session.id])
})

function createFakeBackend(): NexumBrowserBackend & { readonly actions: BrowserAction[] } {
  const actions: BrowserAction[] = []
  const descriptor: BrowserBackendDescriptor = {
    backend: "headless-local",
    status: "available",
    headed: false,
    capabilities: ["browser.observe", "browser.click", "browser.navigate", "browser.screenshot"],
  }
  return {
    descriptor,
    actions,
    async createSession(input: BrowserSessionCreateInput & { readonly sessionID: string }): Promise<void> {
      void input
    },
    async closeSession(sessionID: string): Promise<void> {
      void sessionID
    },
    async createPage(session: BrowserSession, input): Promise<Omit<BrowserPage, "id" | "browserSessionID">> {
      return {
        url: input.url ?? "about:blank",
        status: "ready",
        createdAt,
      }
    },
    async observe(session: BrowserSession, page: BrowserPage): Promise<Omit<BrowserObservation, "observationID" | "revision">> {
      return {
        browserSessionID: session.id,
        pageID: page.id,
        url: page.url,
        title: "Demo",
        elementRefs: [{ ref: "@e1", role: "button", name: "Submit" }],
        occurredAt: createdAt,
      }
    },
    async act(session: BrowserSession, page: BrowserPage, action: BrowserAction): Promise<Omit<BrowserActionResult, "actionID" | "pageID">> {
      void session
      void page
      actions.push(action)
      return { status: "completed", completedAt: createdAt }
    },
  }
}

function createExtendedBackend(options: { readonly truncated?: boolean; readonly longDiagnostics?: boolean; readonly requestCalls?: number[]; readonly loginCalls?: number[] } = {}): NexumBrowserBackend & { readonly consoleLimits: number[]; readonly profileClears: string[] } {
  const base = createFakeBackend()
  const consoleLimits: number[] = []
  const profileClears: string[] = []
  const consoleMessage: BrowserConsoleMessage = { level: "error", text: options.longDiagnostics ? "a".repeat(9 * 1024) : "failed", timestamp: createdAt }
  const networkRequest: BrowserNetworkRequest = { requestID: "request_001", url: options.longDiagnostics ? "http://localhost:3000/api?token=secret&ok=1" : "http://localhost:3000/api", method: "GET", status: 200 }
  const loginResult: BrowserLoginResult = { status: "authenticated" }
  return {
    ...base,
    consoleLimits,
    profileClears,
    consoleMessages: async (_session, _page, limit) => {
      consoleLimits.push(limit)
      return [consoleMessage]
    },
    networkRequests: async () => [networkRequest],
    request: async (_session, _page, _input: BrowserRequestInput): Promise<BrowserRequestResult> => {
      options.requestCalls?.push(1)
      return {
        status: 200,
        headers: { "content-type": "application/json", authorization: "Bearer secret", cookie: "session=secret" },
        bodyRef: "browser://response-001",
        truncated: options.truncated === true,
      }
    },
    login: async (_session, _page, _input: BrowserLoginInput) => {
      options.loginCalls?.push(1)
      return loginResult
    },
    profileStatus: async () => ({ authenticated: true }),
    clearProfile: async (session) => {
      profileClears.push(session.id)
    },
  }
}

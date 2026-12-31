import type {
  BrowserAction,
  BrowserActionResult,
  BrowserConsoleMessage,
  BrowserDiagnostic,
  BrowserDiagnosticInput,
  BrowserObservation,
  BrowserPage,
  BrowserPageCreateInput,
  BrowserLoginInput,
  BrowserLoginResult,
  BrowserNetworkRequest,
  BrowserSession,
  BrowserSessionCreateInput,
  BrowserObserveInput,
  BrowserRequestInput,
  BrowserRequestResult,
} from "@nexum/protocol"
import { NEXUM_BROWSER_LIMITS, NEXUM_BROWSER_REQUEST_METHODS } from "@nexum/protocol"
import { createNexumBrowserEventPublisher } from "./browser-events.js"
import { createNexumBrowserPermissionPolicy } from "./browser-permission.js"
import { createNexumBrowserSessionState } from "./browser-session.js"
import {
  NexumBrowserError,
  type NexumBrowserBackend,
  type NexumBrowserCallerContext,
  type NexumBrowserEventSink,
  type NexumBrowserPermissionPolicy,
} from "./browser-port.js"

const SENSITIVE_HEADER_PATTERN = /authorization|cookie|set-cookie|proxy-authorization|api[-_]?key|token/i

export interface NexumBrowserControllerOptions {
  readonly backend: NexumBrowserBackend
  readonly permission?: NexumBrowserPermissionPolicy
  readonly events?: NexumBrowserEventSink
  readonly now?: () => string
}

export interface NexumBrowserController {
  readonly createSession: (input: BrowserSessionCreateInput) => Promise<BrowserSession>
  readonly closeSession: (sessionID: string, caller?: NexumBrowserCallerContext) => Promise<void>
  readonly listSessions: () => readonly BrowserSession[]
  readonly createPage: (sessionID: string, input: BrowserPageCreateInput, caller?: NexumBrowserCallerContext) => Promise<BrowserPage>
  readonly closePage: (pageID: string, caller?: NexumBrowserCallerContext) => Promise<void>
  readonly observe: (pageID: string, input?: BrowserObserveInput, caller?: NexumBrowserCallerContext) => Promise<BrowserObservation>
  readonly act: (pageID: string, action: BrowserAction, caller?: NexumBrowserCallerContext) => Promise<BrowserActionResult>
  readonly consoleMessages: (pageID: string, limit?: number, caller?: NexumBrowserCallerContext) => Promise<readonly BrowserConsoleMessage[]>
  readonly networkRequests: (pageID: string, limit?: number, caller?: NexumBrowserCallerContext) => Promise<readonly BrowserNetworkRequest[]>
  readonly request: (pageID: string, input: BrowserRequestInput, caller?: NexumBrowserCallerContext) => Promise<BrowserRequestResult>
  readonly login: (pageID: string, input: BrowserLoginInput, caller?: NexumBrowserCallerContext) => Promise<BrowserLoginResult>
  readonly profileStatus: (sessionID: string, caller?: NexumBrowserCallerContext) => Promise<{ readonly authenticated: boolean; readonly profileID?: string }>
  readonly clearProfile: (sessionID: string, caller?: NexumBrowserCallerContext) => Promise<void>
}

export function createNexumBrowserController(options: NexumBrowserControllerOptions): NexumBrowserController {
  const now = options.now ?? (() => new Date().toISOString())
  const state = createNexumBrowserSessionState()
  const sessions = state.sessions
  const pages = state.pages
  const observations = state.observations
  const actionResults = state.actionResults
  const permission = options.permission ?? createNexumBrowserPermissionPolicy({
    allowedHosts: ["localhost", "127.0.0.1", "::1", "[::1]"],
  })
  const events = createNexumBrowserEventPublisher({
    sink: options.events,
    now,
    createID,
  })

  return {
    createSession: async (input) => {
      if (input.backend !== options.backend.descriptor.backend) {
        throw new NexumBrowserError("browser_backend_unavailable", `Browser Backend 不可用：${input.backend}`)
      }
      if (options.backend.descriptor.status !== "available") {
        throw new NexumBrowserError("browser_backend_unavailable", `Browser Backend 当前不可用：${input.backend}`)
      }
      const sessionID = createID("browser-session")
      const session: BrowserSession = {
        id: sessionID,
        workspaceID: input.workspaceID,
        ...(input.ownerSessionID ? { ownerSessionID: input.ownerSessionID } : {}),
        backend: input.backend,
        ...(input.profileID ? { profileID: input.profileID } : {}),
        capabilities: options.backend.descriptor.capabilities,
        status: "starting",
        createdAt: now(),
      }
      await options.backend.createSession({ ...input, sessionID })
      const ready = { ...session, status: "ready" as const }
      sessions.set(sessionID, ready)
      await events.session(ready, "browser.session.created")
      return ready
    },
    closeSession: async (sessionID, caller) => {
      const session = requireSession(sessions, sessionID)
      assertOwner(session, caller)
      if (session.status === "closed") return
      const sessionPages = [...pages.values()].filter((page) => page.browserSessionID === sessionID)
      for (const page of sessionPages) await closePage(page.id, caller)
      await options.backend.closeSession(sessionID)
      sessions.set(sessionID, { ...session, status: "closed" })
      await events.session({ ...session, status: "closed" }, "browser.session.closed")
    },
    listSessions: () => [...sessions.values()].map((session) => ({ ...session })),
    createPage: async (sessionID, input, caller) => {
      const session = requireSession(sessions, sessionID)
      assertOwner(session, caller)
      assertSessionReady(session)
      const pageID = createID("browser-page")
      const created = await options.backend.createPage(session, { ...input, pageID })
      const page: BrowserPage = { ...created, id: pageID, browserSessionID: sessionID }
      pages.set(pageID, page)
      await events.page(session, page, "browser.page.created")
      return page
    },
    closePage: async (pageID, caller) => closePage(pageID, caller),
    observe: async (pageID, input = {}, caller) => {
      const page = requirePage(pages, pageID)
      const session = requireSession(sessions, page.browserSessionID)
      assertOwner(session, caller)
      assertSessionReady(session)
      const previous = observations.get(pageID)
      const observed = await options.backend.observe(session, page, input)
      const observation: BrowserObservation = {
        ...observed,
        observationID: createID("browser-observation"),
        revision: (previous?.revision ?? 0) + 1,
        browserSessionID: session.id,
        pageID,
        occurredAt: now(),
      }
      observations.set(pageID, observation)
      await events.observation(session, observation)
      return observation
    },
    act: async (pageID, action, caller) => {
      const page = requirePage(pages, pageID)
      if (action.pageID !== pageID) throw new NexumBrowserError("browser_invalid_request", "Browser Action 与 Page 不匹配", pageID)
      const session = requireSession(sessions, page.browserSessionID)
      assertOwner(session, caller)
      assertSessionReady(session)
      const idempotencyKey = action.idempotencyKey ? `${pageID}:${action.idempotencyKey}` : undefined
      if (idempotencyKey && actionResults.has(idempotencyKey)) return actionResults.get(idempotencyKey)!
      const current = observations.get(pageID)
      if (requiresObservation(action) && (!current || current.observationID !== action.observationID || current.revision !== action.revision)) {
        throw new NexumBrowserError("browser_observation_stale", "Browser Observation 已过期，请重新获取页面状态", pageID)
      }
      if (!(await permission.authorize({ session, page, action }))) {
        const code = action.type === "navigate" ? "browser_navigation_denied" : "browser_profile_denied"
        throw new NexumBrowserError(code, "Browser Action 被权限策略拒绝", action.actionID)
      }
      await events.action(session, page, action, "browser.action.started")
      const result = await options.backend.act(session, page, action)
      const completed: BrowserActionResult = { ...result, actionID: action.actionID, pageID }
      const eventPage = completed.status === "completed" && action.type === "navigate"
        ? { ...page, url: action.url, status: "ready" as const }
        : page
      if (completed.status === "completed" && action.type === "navigate") {
        pages.set(pageID, eventPage)
        await events.page(session, eventPage, "browser.page.navigated")
      }
      if (idempotencyKey) actionResults.set(idempotencyKey, completed)
      await events.action(session, eventPage, action, completed.status === "completed" ? "browser.action.completed" : "browser.action.failed", completed)
      return completed
    },
    consoleMessages: async (pageID, limit = 100, caller) => {
      const { session, page } = requireOwnedPage(pages, sessions, pageID, caller)
      const boundedLimit = normalizeLimit(limit)
      const messages = options.backend.consoleMessages
        ? await options.backend.consoleMessages(session, page, boundedLimit)
        : await diagnosticsToConsoleMessages(options.backend, session, page, boundedLimit, now)
      return messages.slice(0, boundedLimit).map((message) => ({
        ...message,
        text: boundText(message.text),
        ...(message.source ? { source: boundText(message.source) } : {}),
      }))
    },
    networkRequests: async (pageID, limit = 100, caller) => {
      const { session, page } = requireOwnedPage(pages, sessions, pageID, caller)
      const boundedLimit = normalizeLimit(limit)
      const requests = options.backend.networkRequests
        ? await options.backend.networkRequests(session, page, boundedLimit)
        : await diagnosticsToNetworkRequests(options.backend, session, page, boundedLimit)
      return requests.slice(0, boundedLimit).map((request) => ({
        ...request,
        url: sanitizeURL(request.url),
        ...(request.failureReason ? { failureReason: boundText(request.failureReason) } : {}),
      }))
    },
    request: async (pageID, input, caller) => {
      const { session, page } = requireOwnedPage(pages, sessions, pageID, caller)
      if (!options.backend.request) throw unsupported("browser.request")
      if (!isValidRequest(input)) throw new NexumBrowserError("browser_invalid_request", "Browser Request 参数无效", pageID)
      if (hasSensitiveHeader(input.headers)) throw new NexumBrowserError("browser_sensitive_data_denied", "Browser Request 不允许携带敏感 Header", pageID)
      if (!(await permission.authorizeRequest?.({ session, page, request: input }))) throw new NexumBrowserError("browser_request_denied", "Browser Request 被权限策略拒绝", pageID)
      const result = sanitizeRequestResult(await options.backend.request(session, page, input))
      if (result.truncated) throw new NexumBrowserError("browser_response_limit_exceeded", "Browser Request Response 超出大小限制", pageID)
      return result
    },
    login: async (pageID, input, caller) => {
      const { session, page } = requireOwnedPage(pages, sessions, pageID, caller)
      if (!options.backend.login) throw unsupported("browser.auth.login")
      if (!isValidLogin(input)) throw new NexumBrowserError("browser_invalid_request", "Browser Login 参数无效", pageID)
      if (!(await permission.authorizeLogin?.({ session, page, credentialRef: input.credentialRef }))) throw new NexumBrowserError("browser_profile_denied", "Browser Login 被权限策略拒绝", pageID)
      return options.backend.login(session, page, input)
    },
    profileStatus: async (sessionID, caller) => {
      const session = requireSession(sessions, sessionID)
      assertOwner(session, caller)
      if (!options.backend.profileStatus) throw unsupported("browser.profile.status")
      return options.backend.profileStatus(session)
    },
    clearProfile: async (sessionID, caller) => {
      const session = requireSession(sessions, sessionID)
      assertOwner(session, caller)
      if (!options.backend.clearProfile) throw unsupported("browser.profile.clear")
      await options.backend.clearProfile(session)
    },
  }

  async function closePage(pageID: string, caller?: NexumBrowserCallerContext): Promise<void> {
    const page = requirePage(pages, pageID)
    const session = requireSession(sessions, page.browserSessionID)
    assertOwner(session, caller)
    await options.backend.closePage?.(session, page)
    pages.delete(pageID)
    observations.delete(pageID)
    await events.page(session, page, "browser.page.closed")
  }
}

function requireSession(sessions: Map<string, BrowserSession>, sessionID: string): BrowserSession {
  const session = sessions.get(sessionID)
  if (!session) throw new NexumBrowserError("browser_session_not_found", "Browser Session 不存在", sessionID)
  return session
}

function requirePage(pages: Map<string, BrowserPage>, pageID: string): BrowserPage {
  const page = pages.get(pageID)
  if (!page) throw new NexumBrowserError("browser_page_not_found", "Browser Page 不存在", pageID)
  return page
}

/**
 * 校验并返回当前调用方有权访问的 Page 及其 Session。
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function requireOwnedPage(
  pages: Map<string, BrowserPage>,
  sessions: Map<string, BrowserSession>,
  pageID: string,
  caller: NexumBrowserCallerContext | undefined,
): { readonly session: BrowserSession; readonly page: BrowserPage } {
  const page = requirePage(pages, pageID)
  const session = requireSession(sessions, page.browserSessionID)
  assertOwner(session, caller)
  assertSessionReady(session)
  return { session, page }
}

/**
 * 将诊断查询限制在一个有限范围内，避免后端被异常输入拖垮。
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function normalizeLimit(limit: number): number {
  if (!Number.isFinite(limit) || limit <= 0) return 100
  return Math.min(NEXUM_BROWSER_LIMITS.diagnosticItems, Math.floor(limit))
}

async function diagnosticsToConsoleMessages(
  backend: NexumBrowserBackend,
  session: BrowserSession,
  page: BrowserPage,
  limit: number,
  now: () => string,
): Promise<readonly BrowserConsoleMessage[]> {
  const diagnostics = await readDiagnostics(backend, session, page, "console", limit)
  return diagnostics.map((diagnostic) => ({
    level: diagnostic.level === "debug" || diagnostic.level === "warning" || diagnostic.level === "error" ? diagnostic.level : "info",
    text: boundText(diagnostic.message ?? ""),
    timestamp: metadataString(diagnostic, "occurredAt") ?? now(),
    ...(metadataString(diagnostic, "source") ? { source: boundText(metadataString(diagnostic, "source")!) } : {}),
  }))
}

async function diagnosticsToNetworkRequests(
  backend: NexumBrowserBackend,
  session: BrowserSession,
  page: BrowserPage,
  limit: number,
): Promise<readonly BrowserNetworkRequest[]> {
  const diagnostics = await readDiagnostics(backend, session, page, "network", limit)
  return diagnostics.map((diagnostic, index) => ({
    requestID: metadataString(diagnostic, "requestID") ?? `browser-diagnostic-${index + 1}`,
    url: sanitizeURL(metadataString(diagnostic, "url") ?? "about:blank"),
    method: metadataString(diagnostic, "method") ?? "UNKNOWN",
    ...(metadataNumber(diagnostic, "status") !== undefined ? { status: metadataNumber(diagnostic, "status") } : {}),
    ...(metadataString(diagnostic, "resourceType") ? { resourceType: metadataString(diagnostic, "resourceType") } : {}),
    ...(metadataNumber(diagnostic, "durationMs") !== undefined ? { durationMs: metadataNumber(diagnostic, "durationMs") } : {}),
    ...(metadataBoolean(diagnostic, "failed") !== undefined ? { failed: metadataBoolean(diagnostic, "failed") } : {}),
    ...(diagnostic.message && (diagnostic.level === "error" || metadataBoolean(diagnostic, "failed") === true) ? { failureReason: boundText(diagnostic.message) } : {}),
  }))
}

async function readDiagnostics(
  backend: NexumBrowserBackend,
  session: BrowserSession,
  page: BrowserPage,
  kind: BrowserDiagnosticInput["kinds"][number],
  limit: number,
): Promise<readonly BrowserDiagnostic[]> {
  if (!backend.diagnostics) throw unsupported(`browser.${kind}.read`)
  return (await backend.diagnostics(session, page, {
    kinds: [kind],
    maxBytes: NEXUM_BROWSER_LIMITS.diagnosticTextBytes,
  })).filter((diagnostic) => diagnostic.kind === kind).slice(0, limit)
}

function metadataString(diagnostic: BrowserDiagnostic, key: string): string | undefined {
  const value = diagnostic.metadata?.[key]
  return typeof value === "string" && value.trim() ? value : undefined
}

function metadataNumber(diagnostic: BrowserDiagnostic, key: string): number | undefined {
  const value = diagnostic.metadata?.[key]
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

function metadataBoolean(diagnostic: BrowserDiagnostic, key: string): boolean | undefined {
  const value = diagnostic.metadata?.[key]
  return typeof value === "boolean" ? value : undefined
}

/**
 * 校验 Browser Request 的协议、方法、Body 和超时边界。
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function isValidRequest(input: BrowserRequestInput): boolean {
  if (!URL.canParse(input.url)) return false
  const url = new URL(input.url)
  if (url.protocol !== "http:" && url.protocol !== "https:") return false
  if (!(NEXUM_BROWSER_REQUEST_METHODS as readonly string[]).includes(input.method)) return false
  if (input.body !== undefined && new TextEncoder().encode(input.body).byteLength > NEXUM_BROWSER_LIMITS.requestBodyBytes) return false
  if (input.timeoutMs === undefined) return true
  return Number.isFinite(input.timeoutMs) && input.timeoutMs > 0 && input.timeoutMs <= NEXUM_BROWSER_LIMITS.requestTimeoutMs
}

/**
 * 校验登录地址和超时，确保凭据引用是唯一的秘密输入。
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function isValidLogin(input: BrowserLoginInput): boolean {
  if (!input.credentialRef.trim()) return false
  if (input.loginURL !== undefined) {
    if (!URL.canParse(input.loginURL)) return false
    const url = new URL(input.loginURL)
    if (url.protocol !== "http:" && url.protocol !== "https:") return false
  }
  if (input.timeoutMs === undefined) return true
  return Number.isFinite(input.timeoutMs) && input.timeoutMs > 0 && input.timeoutMs <= NEXUM_BROWSER_LIMITS.requestTimeoutMs
}

/**
 * 判断请求 Header 是否尝试注入凭据或会话秘密。
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function hasSensitiveHeader(headers: Readonly<Record<string, string>> | undefined): boolean {
  return Object.keys(headers ?? {}).some((key) => SENSITIVE_HEADER_PATTERN.test(key))
}

/**
 * 清理后端返回的敏感响应 Header，保留可用于调试的非秘密元数据。
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function sanitizeRequestResult(result: BrowserRequestResult): BrowserRequestResult {
  const headers = Object.fromEntries(
    Object.entries(result.headers).filter(([key]) => !SENSITIVE_HEADER_PATTERN.test(key)),
  )
  return { ...result, headers }
}

/**
 * 将诊断文本限制为有限字节数，避免后端返回超大内容进入模型上下文。
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function boundText(value: string): string {
  if (Buffer.byteLength(value, "utf8") <= NEXUM_BROWSER_LIMITS.diagnosticTextBytes) return value
  return new TextDecoder().decode(new TextEncoder().encode(value).slice(0, NEXUM_BROWSER_LIMITS.diagnosticTextBytes))
}

/**
 * 移除 Network URL 中的认证信息和敏感查询参数。
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function sanitizeURL(value: string): string {
  if (!URL.canParse(value)) return boundText(value)
  const url = new URL(value)
  url.username = ""
  url.password = ""
  for (const key of [...url.searchParams.keys()]) {
    if (SENSITIVE_HEADER_PATTERN.test(key)) url.searchParams.delete(key)
  }
  return boundText(url.toString())
}

/**
 * 返回统一的能力不支持错误，避免适配器差异泄露到上层。
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function unsupported(capability: string): NexumBrowserError {
  return new NexumBrowserError("browser_unsupported_capability", `Browser Capability 不支持：${capability}`)
}

function assertOwner(session: BrowserSession, caller: NexumBrowserCallerContext | undefined): void {
  if (caller?.workspaceID && caller.workspaceID !== session.workspaceID) {
    throw new NexumBrowserError("browser_ownership_denied", "Browser Session 不属于当前 Workspace", session.id)
  }
  if (session.ownerSessionID && caller?.callerSessionID !== session.ownerSessionID) {
    throw new NexumBrowserError("browser_ownership_denied", "Browser Session 不属于当前 Session", session.id)
  }
}

function assertSessionReady(session: BrowserSession): void {
  if (session.status !== "ready") throw new NexumBrowserError("browser_closed", "Browser Session 已关闭", session.id)
}

function requiresObservation(action: BrowserAction): action is Extract<BrowserAction, { readonly observationID: string }> {
  return action.type === "click" || action.type === "fill" || action.type === "press" || action.type === "scroll" || action.type === "wait"
}

function createID(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`
}

export { NexumBrowserError } from "./browser-port.js"
export type {
  NexumBrowserBackend,
  NexumBrowserCallerContext,
  NexumBrowserEventSink,
  NexumBrowserPermissionPolicy,
} from "./browser-port.js"

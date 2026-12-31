import type { BrowserAction, BrowserPageCreateInput, BrowserObserveInput, BrowserSession } from "@nexum/protocol"
import type { NexumApplicationBrowserRuntime } from "@nexum/application"
import { NEXUM_ERROR_CODES, toNexumErrorInfo, type NexumBrowserError, type NexumErrorCode, type NexumSessionService } from "@nexum/core"

const NEXUM_ERROR_MARKER = "__nexumError"
const NEXUM_ERROR_CODE_MARKER = "__nexumErrorCode"

export async function listBrowserSessions(sessionID: string, runtime: NexumApplicationBrowserRuntime, sessions: NexumSessionService, traceId: string): Promise<Response> {
  const existing = await requireUserSession(sessionID, sessions, traceId)
  if (existing instanceof Response) return existing
  return jsonResponse({ data: runtime.controller.listSessions().filter((session) => session.ownerSessionID === sessionID) }, traceId)
}

export async function createBrowserSession(request: Request, sessionID: string, runtime: NexumApplicationBrowserRuntime, sessions: NexumSessionService, traceId: string): Promise<Response> {
  const existing = await requireUserSession(sessionID, sessions, traceId)
  if (existing instanceof Response) return existing
  const body = await readJsonRequest(request)
  const input = isRecord(body) ? body : {}
  const backend = typeof input.backend === "string" ? input.backend : runtime.backend.descriptor.backend
  if (backend !== runtime.backend.descriptor.backend) return errorResponse(400, "NEXUM_BROWSER_BACKEND_UNAVAILABLE", "请求的 Browser Backend 不可用", traceId)
  try {
    const session = await runtime.controller.createSession({
      workspaceID: typeof input.workspaceID === "string" ? input.workspaceID : `workspace:${existing.directory}`,
      ownerSessionID: sessionID,
      backend: runtime.backend.descriptor.backend,
      ...(typeof input.profileID === "string" ? { profileID: input.profileID } : {}),
    })
    return jsonResponse({ data: session }, traceId)
  } catch (error) {
    return browserErrorResponse(error, traceId)
  }
}

export async function closeBrowserSession(sessionID: string, browserSessionID: string, runtime: NexumApplicationBrowserRuntime, sessions: NexumSessionService, traceId: string): Promise<Response> {
  const browserSession = await requireBrowserSession(sessionID, browserSessionID, runtime, sessions, traceId)
  if (browserSession instanceof Response) return browserSession
  try {
    await runtime.controller.closeSession(browserSessionID, { callerSessionID: sessionID })
    return jsonResponse({ data: { closed: true, browserSessionID } }, traceId)
  } catch (error) {
    return browserErrorResponse(error, traceId)
  }
}

export async function getBrowserSession(sessionID: string, browserSessionID: string, runtime: NexumApplicationBrowserRuntime, sessions: NexumSessionService, traceId: string): Promise<Response> {
  const browserSession = await requireBrowserSession(sessionID, browserSessionID, runtime, sessions, traceId)
  if (browserSession instanceof Response) return browserSession
  return jsonResponse({ data: browserSession }, traceId)
}

export async function createBrowserPage(request: Request, sessionID: string, browserSessionID: string, runtime: NexumApplicationBrowserRuntime, sessions: NexumSessionService, traceId: string): Promise<Response> {
  const browserSession = await requireBrowserSession(sessionID, browserSessionID, runtime, sessions, traceId)
  if (browserSession instanceof Response) return browserSession
  const body = await readJsonRequest(request)
  const input = isRecord(body) ? body : {}
  try {
    const page = await runtime.controller.createPage(browserSessionID, {
      ...(typeof input.url === "string" ? { url: input.url } : {}),
      ...(typeof input.title === "string" ? { title: input.title } : {}),
    } satisfies BrowserPageCreateInput, { callerSessionID: sessionID })
    return jsonResponse({ data: page }, traceId)
  } catch (error) {
    return browserErrorResponse(error, traceId)
  }
}

export async function observeBrowserPage(request: Request, sessionID: string, browserSessionID: string, pageID: string, runtime: NexumApplicationBrowserRuntime, sessions: NexumSessionService, traceId: string): Promise<Response> {
  const browserSession = await requireBrowserSession(sessionID, browserSessionID, runtime, sessions, traceId)
  if (browserSession instanceof Response) return browserSession
  const body = await readJsonRequest(request)
  const input = isRecord(body) ? body : {}
  try {
    const observation = await runtime.controller.observe(pageID, {
      includeDOM: input.includeDOM === true,
      includeAccessibility: input.includeAccessibility === true,
      includeScreenshot: input.includeScreenshot === true,
    } satisfies BrowserObserveInput, { callerSessionID: sessionID })
    return jsonResponse({ data: observation }, traceId)
  } catch (error) {
    return browserErrorResponse(error, traceId)
  }
}

export async function actBrowserPage(request: Request, sessionID: string, browserSessionID: string, pageID: string, runtime: NexumApplicationBrowserRuntime, sessions: NexumSessionService, traceId: string): Promise<Response> {
  const browserSession = await requireBrowserSession(sessionID, browserSessionID, runtime, sessions, traceId)
  if (browserSession instanceof Response) return browserSession
  const body = await readJsonRequest(request)
  if (!isRecord(body) || body.pageID !== undefined && body.pageID !== pageID) return errorResponse(400, "NEXUM_BROWSER_INVALID_REQUEST", "Browser Action 的 pageID 与路径不一致", traceId)
  try {
    const action = { ...body, pageID } as unknown as BrowserAction
    const result = await runtime.controller.act(pageID, action, { callerSessionID: sessionID })
    return jsonResponse({ data: result }, traceId)
  } catch (error) {
    return browserErrorResponse(error, traceId)
  }
}

export async function listBrowserArtifacts(sessionID: string, browserSessionID: string, runtime: NexumApplicationBrowserRuntime, sessions: NexumSessionService, traceId: string): Promise<Response> {
  const browserSession = await requireBrowserSession(sessionID, browserSessionID, runtime, sessions, traceId)
  if (browserSession instanceof Response) return browserSession
  return jsonResponse({ data: await runtime.artifactStore.list(browserSessionID) }, traceId)
}

async function requireUserSession(sessionID: string, sessions: NexumSessionService, traceId: string) {
  const session = await sessions.get(sessionID)
  return session ?? errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
}

async function requireBrowserSession(sessionID: string, browserSessionID: string, runtime: NexumApplicationBrowserRuntime, sessions: NexumSessionService, traceId: string): Promise<BrowserSession | Response> {
  const existing = await requireUserSession(sessionID, sessions, traceId)
  if (existing instanceof Response) return existing
  const browserSession = runtime.controller.listSessions().find((session) => session.id === browserSessionID)
  if (!browserSession) return errorResponse(404, "NEXUM_BROWSER_SESSION_NOT_FOUND", "Browser Session 不存在", traceId)
  if (browserSession.ownerSessionID !== sessionID) return errorResponse(403, "NEXUM_BROWSER_OWNERSHIP_DENIED", "Browser Session 不属于当前 Session", traceId)
  return browserSession
}

function browserErrorResponse(error: unknown, traceId: string): Response {
  if (!(error instanceof Error)) return errorResponse(500, "NEXUM_BROWSER_FAILED", "Browser 操作失败", traceId)
  const code = "code" in error ? String((error as NexumBrowserError).code) : "browser_upstream_failed"
  const status = code === "browser_ownership_denied" || code === "browser_navigation_denied" || code === "browser_profile_denied" ? 403 : code === "browser_observation_stale" || code === "browser_duplicate_action" ? 409 : code === "browser_session_not_found" || code === "browser_page_not_found" ? 404 : code === "browser_backend_unavailable" ? 503 : 400
  return errorResponse(status, `NEXUM_${code.replaceAll("browser_", "BROWSER_").toUpperCase()}`, browserErrorMessage(code), traceId, {
    [NEXUM_ERROR_MARKER]: error,
    [NEXUM_ERROR_CODE_MARKER]: "NEXUM_HTTP_ERROR",
  })
}

/**
 * 将 Browser 内部错误码映射为 caller-safe 消息。
 */
function browserErrorMessage(code: string): string {
  if (code === "browser_ownership_denied") return "Browser Session 不属于当前 Session"
  if (code === "browser_navigation_denied") return "Browser 导航被拒绝"
  if (code === "browser_backend_unavailable") return "请求的 Browser Backend 不可用"
  if (code === "browser_session_not_found" || code === "browser_page_not_found") return "Browser 资源不存在"
  return "Browser 操作失败"
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

async function readJsonRequest(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    return undefined
  }
}

function jsonResponse(body: object, traceId: string): Response {
  return Response.json({ ...body, meta: { protocolVersion: "nexum.runtime.v1", traceId } }, { headers: { "cache-control": "no-store", "x-trace-id": traceId } })
}

/**
 * 生成带可选结构化错误的 Browser HTTP 响应。
 */
function errorResponse(status: number, errorCode: string, message: string, traceId: string, data?: Record<string, unknown>): Response {
  const cause = data?.[NEXUM_ERROR_MARKER]
  if (cause === undefined) return Response.json({ errorCode, message, traceId, meta: { protocolVersion: "nexum.runtime.v1", traceId } }, { status, headers: { "cache-control": "no-store", "x-trace-id": traceId } })
  const candidate = data?.[NEXUM_ERROR_CODE_MARKER]
  const error = toNexumErrorInfo(cause, { code: isNexumErrorCode(candidate) ? candidate : "NEXUM_HTTP_ERROR", phase: "http", traceId })
  return Response.json({ errorCode, message, traceId, ...(error ? { error } : {}), meta: { protocolVersion: "nexum.runtime.v1", traceId } }, { status, headers: { "cache-control": "no-store", "x-trace-id": traceId } })
}

/**
 * 判断候选值是否为 Core 注册的稳定错误码。
 */
function isNexumErrorCode(value: unknown): value is NexumErrorCode {
  return typeof value === "string" && NEXUM_ERROR_CODES.includes(value as NexumErrorCode)
}

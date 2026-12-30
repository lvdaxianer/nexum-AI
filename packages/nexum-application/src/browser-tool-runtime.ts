import type {
  ModelToolDefinition,
  NexumBrowserController,
  NexumSessionService,
  ToolPort,
  ToolRequest,
  ToolResult,
} from "@nexum/core"
import type { BrowserAction, BrowserBackend, BrowserCapability, BrowserLoginInput, BrowserPage, BrowserRequestInput, BrowserWaitCondition } from "@nexum/protocol"
import { NEXUM_BROWSER_LIMITS, NEXUM_BROWSER_REQUEST_METHODS, NEXUM_BROWSER_TOOL_NAMES } from "@nexum/protocol"

const browserToolNames = NEXUM_BROWSER_TOOL_NAMES
const browserToolCapabilities: Readonly<Record<typeof browserToolNames[number], BrowserCapability>> = {
  browser_snapshot: "browser.observe",
  browser_navigate: "browser.navigate",
  browser_click: "browser.click",
  browser_fill: "browser.fill",
  browser_press: "browser.press",
  browser_scroll: "browser.scroll",
  browser_wait: "browser.wait",
  browser_screenshot: "browser.screenshot",
  browser_console_messages: "browser.console.read",
  browser_network_requests: "browser.network.read",
  browser_request: "browser.request",
  browser_login: "browser.auth.login",
}

export interface NexumBrowserToolRuntime extends ToolPort {
  readonly definitions: readonly ModelToolDefinition[]
  readonly close: () => Promise<void>
}

export function createNexumBrowserToolRuntime(options: {
  readonly controller: NexumBrowserController
  readonly sessions: NexumSessionService
  readonly backend: BrowserBackend
  readonly capabilities?: readonly BrowserCapability[]
}): NexumBrowserToolRuntime {
  const browserPages = new Map<string, BrowserPage>()
  const capabilities = options.capabilities ?? browserToolNames.map((toolName) => browserToolCapabilities[toolName])
  const definitions = createDefinitions(capabilities)
  return {
    definitions,
    execute,
    close: async () => {
      browserPages.clear()
    },
  }

  async function execute(request: ToolRequest): Promise<ToolResult> {
    if (!browserToolNames.includes(request.toolName as typeof browserToolNames[number])) return invalid("未知 Browser Tool")
    if (!capabilities.includes(browserToolCapabilities[request.toolName as typeof browserToolNames[number]])) return unsupported(request.toolName)
    try {
      const page = await ensurePage(request.sessionID, request.input.pageID, request.toolName === "browser_request" || request.toolName === "browser_login" ? undefined : request.input.url)
      if (request.toolName === "browser_snapshot") {
        const observation = await options.controller.observe(page.id, {
          includeDOM: request.input.includeDOM === true,
          includeAccessibility: request.input.includeAccessibility !== false,
          includeScreenshot: request.input.includeScreenshot === true,
        }, { callerSessionID: request.sessionID })
        return ok(observation)
      }
      if (request.toolName === "browser_console_messages") return ok(await options.controller.consoleMessages(page.id, numberValue(request.input.limit), { callerSessionID: request.sessionID }))
      if (request.toolName === "browser_network_requests") return ok(await options.controller.networkRequests(page.id, numberValue(request.input.limit), { callerSessionID: request.sessionID }))
      if (request.toolName === "browser_request") {
        const input = createRequestInput(request.input)
        if (!input) return invalid("Browser Request 参数无效")
        return ok(await options.controller.request(page.id, input, { callerSessionID: request.sessionID }))
      }
      if (request.toolName === "browser_login") {
        const input = createLoginInput(request.input)
        if (!input) return invalid("Browser Login 参数无效")
        return ok(await options.controller.login(page.id, input, { callerSessionID: request.sessionID }))
      }
      const action = createAction(request, page.id)
      if (!action) return invalid("Browser Tool 参数无效")
      return ok(await options.controller.act(page.id, action, { callerSessionID: request.sessionID }))
    } catch (error) {
      return failure(error)
    }
  }

  async function ensurePage(ownerSessionID: string, requestedPageID: unknown, url: unknown) {
    const existingPage = browserPages.get(ownerSessionID)
    if (typeof requestedPageID === "string" && requestedPageID.trim()) {
      if (existingPage?.id !== requestedPageID) throw new Error("Browser Page 不属于当前 Session")
      return existingPage
    }
    if (existingPage) return existingPage
    const session = await options.sessions.get(ownerSessionID)
    if (!session) throw new Error("Session 不存在")
    const browserSession = options.controller.listSessions().find((item) => item.ownerSessionID === ownerSessionID && item.status === "ready")
      ?? await options.controller.createSession({ workspaceID: `workspace:${session.directory}`, ownerSessionID, backend: options.backend })
    const page = await options.controller.createPage(browserSession.id, { ...(typeof url === "string" ? { url } : {}) }, { callerSessionID: ownerSessionID })
    browserPages.set(ownerSessionID, page)
    return page
  }
}

function createDefinitions(capabilities: readonly BrowserCapability[]): readonly ModelToolDefinition[] {
  return [
    definition("browser_snapshot", "读取浏览器当前页面的结构化快照；动作前必须重新 snapshot。", { pageID: { type: "string" }, includeDOM: { type: "boolean" }, includeAccessibility: { type: "boolean" }, includeScreenshot: { type: "boolean" }, url: { type: "string" } }),
    definition("browser_navigate", "导航到 URL，并返回动作结果。", { pageID: { type: "string" }, url: { type: "string" } }, ["url"]),
    definition("browser_click", "点击最近一次 snapshot 中的元素引用。", actionProperties({ elementRef: { type: "string" } }), ["pageID", "observationID", "revision", "elementRef"]),
    definition("browser_fill", "填写最近一次 snapshot 中的输入元素。", actionProperties({ elementRef: { type: "string" }, value: { type: "string" } }), ["pageID", "observationID", "revision", "elementRef", "value"]),
    definition("browser_press", "在最近一次 snapshot 中的元素上发送按键。", actionProperties({ elementRef: { type: "string" }, key: { type: "string" } }), ["pageID", "observationID", "revision", "key"]),
    definition("browser_scroll", "滚动当前页面。", actionProperties({ direction: { type: "string", enum: ["up", "down"] }, amount: { type: "number" } }), ["pageID", "observationID", "revision", "direction"]),
    definition("browser_wait", "等待页面满足文本、selector、URL 或 load 条件。", actionProperties({ condition: { type: "object" } }), ["pageID", "observationID", "revision", "condition"]),
    definition("browser_screenshot", "创建当前页面截图 Artifact 引用。", { pageID: { type: "string" } }, ["pageID"]),
    definition("browser_console_messages", "读取有界、脱敏的 Console 消息。", { pageID: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: NEXUM_BROWSER_LIMITS.diagnosticItems } }),
    definition("browser_network_requests", "读取有界、脱敏的 Network 请求摘要。", { pageID: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: NEXUM_BROWSER_LIMITS.diagnosticItems } }),
    definition("browser_request", "在 Browser 权限策略允许的范围内发起 HTTP 请求；不接受 raw headers。", { pageID: { type: "string" }, url: { type: "string" }, method: { type: "string", enum: ["GET", "POST", "PUT", "PATCH", "DELETE"] }, body: { type: "string" }, timeoutMs: { type: "integer", minimum: 1, maximum: NEXUM_BROWSER_LIMITS.requestTimeoutMs } }, ["url", "method"]),
    definition("browser_login", "使用宿主凭据边界中的 credentialRef 登录，不接受密码、Cookie 或 Token。", { pageID: { type: "string" }, credentialRef: { type: "string" }, loginURL: { type: "string" }, timeoutMs: { type: "integer", minimum: 1, maximum: NEXUM_BROWSER_LIMITS.requestTimeoutMs } }, ["credentialRef"]),
  ].filter((definition) => capabilities.includes(browserToolCapabilities[definition.name as typeof browserToolNames[number]]))
}

function definition(name: string, description: string, properties: Record<string, unknown>, required: readonly string[] = []): ModelToolDefinition {
  return { name, description, parameters: { type: "object", properties, required, additionalProperties: false } }
}

function actionProperties(properties: Record<string, unknown>): Record<string, unknown> {
  return { pageID: { type: "string" }, observationID: { type: "string" }, revision: { type: "number" }, ...properties }
}

function createAction(request: ToolRequest, pageID: string): BrowserAction | undefined {
  const observationID = stringValue(request.input.observationID)
  const revision = numberValue(request.input.revision)
  const actionID = stringValue(request.input.actionID) ?? crypto.randomUUID()
  if (request.toolName === "browser_navigate") return stringValue(request.input.url) ? { type: "navigate", actionID, pageID, url: stringValue(request.input.url)! } : undefined
  if (request.toolName === "browser_screenshot") return { type: "screenshot", actionID, pageID }
  if (!observationID || revision === undefined) return undefined
  if (request.toolName === "browser_click") return stringValue(request.input.elementRef) ? { type: "click", actionID, pageID, observationID, revision, elementRef: stringValue(request.input.elementRef)! } : undefined
  if (request.toolName === "browser_fill") return stringValue(request.input.elementRef) && stringValue(request.input.value) !== undefined ? { type: "fill", actionID, pageID, observationID, revision, elementRef: stringValue(request.input.elementRef)!, value: stringValue(request.input.value)! } : undefined
  if (request.toolName === "browser_press") return { type: "press", actionID, pageID, observationID, revision, ...(stringValue(request.input.elementRef) ? { elementRef: stringValue(request.input.elementRef) } : {}), key: stringValue(request.input.key) ?? "Enter" }
  if (request.toolName === "browser_scroll") return request.input.direction === "up" || request.input.direction === "down" ? { type: "scroll", actionID, pageID, observationID, revision, direction: request.input.direction, ...(numberValue(request.input.amount) !== undefined ? { amount: numberValue(request.input.amount) } : {}) } : undefined
  if (request.toolName === "browser_wait" && isWaitCondition(request.input.condition)) return { type: "wait", actionID, pageID, observationID, revision, condition: request.input.condition }
  return undefined
}

function isWaitCondition(value: unknown): value is BrowserWaitCondition {
  if (typeof value !== "object" || value === null || typeof (value as { type?: unknown }).type !== "string") return false
  const type = (value as { type: string }).type
  return type === "load" || ((type === "text" || type === "selector" || type === "url") && typeof (value as { value?: unknown }).value === "string")
}

/**
 * 将模型输入转换为不携带 raw headers 的 Browser Request。
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function createRequestInput(input: Record<string, unknown>): BrowserRequestInput | undefined {
  const url = stringValue(input.url)
  const method = stringValue(input.method)
  if (!url || !method || !NEXUM_BROWSER_REQUEST_METHODS.includes(method as BrowserRequestInput["method"])) return undefined
  const timeoutMs = numberValue(input.timeoutMs)
  return {
    url,
    method: method as BrowserRequestInput["method"],
    ...(typeof input.body === "string" ? { body: input.body } : {}),
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
  }
}

/**
 * 将模型输入转换为只包含 credentialRef 的 Browser Login。
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function createLoginInput(input: Record<string, unknown>): BrowserLoginInput | undefined {
  const credentialRef = stringValue(input.credentialRef)
  if (!credentialRef) return undefined
  const loginURL = stringValue(input.loginURL)
  const timeoutMs = numberValue(input.timeoutMs)
  return {
    credentialRef,
    ...(loginURL ? { loginURL } : {}),
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
  }
}

function stringValue(value: unknown): string | undefined { return typeof value === "string" && value.trim() ? value : undefined }
function numberValue(value: unknown): number | undefined { return typeof value === "number" && Number.isFinite(value) ? value : undefined }
function ok(value: unknown): ToolResult { return { ok: true, output: JSON.stringify(value) } }
function invalid(output: string): ToolResult { return { ok: false, output, errorCode: "invalid_input", status: "failed" } }

/**
 * 返回当前 Adapter 未声明的 Browser 能力错误。
 *
 * @param toolName 不受支持的 Browser Tool 名称
 * @returns 稳定失败结果
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function unsupported(toolName: string): ToolResult { return { ok: false, output: `Browser Tool 不支持当前能力：${toolName}`, errorCode: "browser_unsupported_capability", status: "failed" } }
function failure(error: unknown): ToolResult {
  const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : "tool_failed"
  const errorCode = code === "browser_observation_stale" ? "invalid_input" : code === "browser_unsupported_capability" ? "browser_unsupported_capability" : "tool_failed"
  return { ok: false, output: error instanceof Error ? error.message : "Browser Tool 执行失败", errorCode, status: "failed" }
}

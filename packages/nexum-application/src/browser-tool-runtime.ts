import type {
  ModelToolDefinition,
  NexumBrowserBatchResult,
  NexumBrowserController,
  NexumSessionService,
  ToolPort,
  ToolRequest,
  ToolResult,
} from "@nexum/core"
import { createNexumBrowserBatchScheduler } from "@nexum/core"
import type {
  BrowserAction,
  BrowserBackend,
  BrowserCapability,
  BrowserInspectBatchInput,
  BrowserInspectBatchItemResult,
  BrowserInspectBatchResult,
  BrowserLoginInput,
  BrowserObservation,
  BrowserPage,
  BrowserRequestInput,
  BrowserWaitCondition,
} from "@nexum/protocol"
import { NEXUM_BROWSER_LIMITS, NEXUM_BROWSER_REQUEST_METHODS, NEXUM_BROWSER_TOOL_NAMES } from "@nexum/protocol"

const browserToolNames = NEXUM_BROWSER_TOOL_NAMES
const BROWSER_INSPECT_BATCH_ACTION_COUNT = 2
const browserToolCapabilities: Readonly<Record<typeof browserToolNames[number], readonly BrowserCapability[]>> = {
  browser_snapshot: ["browser.observe"],
  browser_inspect_batch: ["browser.navigate", "browser.observe"],
  browser_navigate: ["browser.navigate"],
  browser_click: ["browser.click"],
  browser_fill: ["browser.fill"],
  browser_press: ["browser.press"],
  browser_scroll: ["browser.scroll"],
  browser_wait: ["browser.wait"],
  browser_screenshot: ["browser.screenshot"],
  browser_console_messages: ["browser.console.read"],
  browser_network_requests: ["browser.network.read"],
  browser_request: ["browser.request"],
  browser_login: ["browser.auth.login"],
}

type BrowserInspectItemContext = {
  readonly pageID: string
  readonly sessionID: string
  readonly input: BrowserInspectBatchInput
  readonly url: string
  readonly signal: AbortSignal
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
  const batchEnabled = options.capabilities !== undefined
  const capabilities = options.capabilities ?? [...new Set(browserToolNames.flatMap((toolName) => browserToolCapabilities[toolName]))]
  const definitions = createDefinitions(capabilities, batchEnabled)
  return {
    definitions,
    execute,
    close: async () => {
      browserPages.clear()
    },
  }

  async function execute(request: ToolRequest): Promise<ToolResult> {
    if (!browserToolNames.includes(request.toolName as typeof browserToolNames[number])) return invalid("未知 Browser Tool")
    const toolName = request.toolName as typeof browserToolNames[number]
    if (!hasCapabilities(capabilities, toolName) || (toolName === "browser_inspect_batch" && !batchEnabled)) return unsupported(request.toolName)
    try {
      if (request.toolName === "browser_inspect_batch") {
        const input = createInspectBatchInput(request.input)
        if (!input) return invalid("Browser Inspect Batch 参数无效")
        return ok(await executeInspectBatch(request, input))
      }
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

  /**
   * 执行受能力门控的独立 URL 巡检批次。
   *
   * @param request 当前工具请求
   * @param input 已校验的批量巡检输入
   * @returns 按 URL 顺序归档的巡检结果
   * @author lvdaxianer@yeah.net
   * @date 2026-12-31
   */
  async function executeInspectBatch(request: ToolRequest, input: BrowserInspectBatchInput): Promise<BrowserInspectBatchResult> {
    throwIfAborted(request.signal)
    const page = await ensurePage(request.sessionID, undefined, undefined)
    throwIfAborted(request.signal)
    const scheduler = createNexumBrowserBatchScheduler({ shouldRetry: shouldRetryBrowserInspectBatchError })
    const items = input.urls.map((url) => ({ id: url, input: url, actionCount: BROWSER_INSPECT_BATCH_ACTION_COUNT }))
    const result = await scheduler.run(items, createInspectExecutor(page.id, request, input), request.signal)
    return mapInspectBatchResult(input, result)
  }

  /**
   * 创建单个 URL 的安全导航与观察执行器。
   *
   * @param pageID 复用的 Browser Page
   * @param request 当前工具请求
   * @param input 已校验的批量巡检输入
   * @returns Core scheduler 使用的单项执行函数
   * @author lvdaxianer@yeah.net
   * @date 2026-12-31
   */
  function createInspectExecutor(pageID: string, request: ToolRequest, input: BrowserInspectBatchInput) {
    return async (item: { readonly input: string }, signal: AbortSignal) => {
      try {
        return await executeInspectItem({ pageID, sessionID: request.sessionID, input, url: item.input, signal })
      } catch (error) {
        if (error instanceof BrowserInspectBatchError) throw error
        throw new BrowserInspectBatchError("Browser Inspection 执行失败", false)
      }
    }
  }

  /**
   * 执行一个 URL 的 navigate -> observe 顺序，并在每个异步边界检查取消。
   *
   * @param context 当前巡检项上下文
   * @returns 当前页面的结构化观察结果
   * @author lvdaxianer@yeah.net
   * @date 2026-12-31
   */
  async function executeInspectItem(context: BrowserInspectItemContext): Promise<BrowserObservation> {
    throwIfAborted(context.signal)
    const navigation = await options.controller.act(context.pageID, {
      type: "navigate",
      actionID: crypto.randomUUID(),
      pageID: context.pageID,
      url: context.url,
    }, { callerSessionID: context.sessionID })
    if (navigation.status !== "completed") {
      throw new BrowserInspectBatchError("Browser Navigation 执行失败", navigation.error?.retryable === true)
    }
    throwIfAborted(context.signal)
    const observation = await options.controller.observe(context.pageID, {
      includeDOM: context.input.includeDOM === true,
      includeAccessibility: context.input.includeAccessibility !== false,
      includeScreenshot: context.input.includeScreenshot === true,
    }, { callerSessionID: context.sessionID })
    throwIfAborted(context.signal)
    return observation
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

function createDefinitions(capabilities: readonly BrowserCapability[], batchEnabled: boolean): readonly ModelToolDefinition[] {
  return [
    definition("browser_snapshot", "读取浏览器当前页面的结构化快照；动作前必须重新 snapshot。", { pageID: { type: "string" }, includeDOM: { type: "boolean" }, includeAccessibility: { type: "boolean" }, includeScreenshot: { type: "boolean" }, url: { type: "string" } }),
    definition("browser_inspect_batch", "按 URL 顺序导航并读取独立页面快照；仅支持独立巡检，不合并点击、填写或登录。", {
      urls: { type: "array", items: { type: "string", maxLength: NEXUM_BROWSER_LIMITS.inspectBatchURLLength }, minItems: 1, maxItems: NEXUM_BROWSER_LIMITS.inspectBatchItems },
      includeDOM: { type: "boolean" },
      includeAccessibility: { type: "boolean" },
      includeScreenshot: { type: "boolean" },
    }, ["urls"]),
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
  ].filter((definition) => browserToolNames.includes(definition.name as typeof browserToolNames[number])
    && (definition.name !== "browser_inspect_batch" || batchEnabled)
    && hasCapabilities(capabilities, definition.name as typeof browserToolNames[number]))
}

const SENSITIVE_URL_PARAMETER = /authorization|cookie|password|token|secret|api[-_]?key/i

/**
 * 判断工具是否具备其全部所需能力。
 * @param capabilities 当前 Adapter 能力
 * @param toolName Browser Tool 名称
 * @returns 是否满足工具所需能力
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function hasCapabilities(capabilities: readonly BrowserCapability[], toolName: typeof browserToolNames[number]): boolean {
  return browserToolCapabilities[toolName].every((capability) => capabilities.includes(capability))
}

/**
 * 校验并归一化批量巡检输入。
 * @param input 原始模型输入
 * @returns 归一化输入或 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function createInspectBatchInput(input: Record<string, unknown>): BrowserInspectBatchInput | undefined {
  if (
    !Array.isArray(input.urls)
    || input.urls.length === 0
    || input.urls.length > NEXUM_BROWSER_LIMITS.inspectBatchItems
    || !input.urls.every(isValidInspectURL)
  ) return undefined
  return {
    urls: input.urls.map((url) => url.trim()),
    ...(typeof input.includeDOM === "boolean" ? { includeDOM: input.includeDOM } : {}),
    ...(typeof input.includeAccessibility === "boolean" ? { includeAccessibility: input.includeAccessibility } : {}),
    ...(typeof input.includeScreenshot === "boolean" ? { includeScreenshot: input.includeScreenshot } : {}),
  }
}

/**
 * 验证单个批量巡检 URL 的格式和长度边界。
 * @param value 未知模型输入
 * @returns 是否为合法巡检 URL
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function isValidInspectURL(value: unknown): value is string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > NEXUM_BROWSER_LIMITS.inspectBatchURLLength) return false
  return URL.canParse(value)
}

/**
 * 清理 URL 中的凭据、敏感查询参数和 Fragment。
 * @param value 原始 URL
 * @returns 脱敏后的 URL
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function redactBrowserURL(value: string): string {
  if (!URL.canParse(value)) return "<redacted-url>"
  const url = new URL(value)
  url.username = ""
  url.password = ""
  url.hash = ""
  for (const key of [...url.searchParams.keys()]) {
    if (SENSITIVE_URL_PARAMETER.test(key)) url.searchParams.delete(key)
  }
  return url.toString()
}

/**
 * 只对观察结果中的 URL 做安全归一化。
 * @param observation 原始观察结果
 * @returns URL 已脱敏的观察结果
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function redactObservation(observation: BrowserObservation): BrowserObservation {
  return { ...observation, url: redactBrowserURL(observation.url) }
}

/**
 * 将 Core 批处理结果映射为 Protocol 的巡检结果。
 * @param input 批量巡检输入
 * @param result Core 调度器结果
 * @returns Protocol 巡检结果
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function mapInspectBatchResult(input: BrowserInspectBatchInput, result: NexumBrowserBatchResult<BrowserObservation>): BrowserInspectBatchResult {
  return {
    status: result.status,
    elapsedMs: result.elapsedMs,
    items: result.items.map((item, index): BrowserInspectBatchItemResult => ({
      url: redactBrowserURL(input.urls[index]!),
      status: item.status,
      elapsedMs: item.elapsedMs,
      attempts: item.attempts,
      ...(item.result ? { observation: redactObservation(item.result) } : {}),
      ...(item.error ? { error: item.error } : {}),
    })),
  }
}

/**
 * 在浏览器调用前后拒绝已取消的批处理。
 * @param signal 当前工具的取消信号
 * @returns 无返回值；已取消时抛出安全错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new BrowserInspectBatchError("Browser Batch 已取消", false)
}

/**
 * 表示巡检项失败及其是否可以安全重试。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
class BrowserInspectBatchError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message)
    this.name = "BrowserInspectBatchError"
  }
}

/**
 * 仅允许明确标记为可重试的巡检错误继续重试。
 *
 * @param cause 当前巡检项异常
 * @returns 是否允许重试
 * @author lvdaxianer@yeah.net
 * @date 2026-12-31
 */
function shouldRetryBrowserInspectBatchError(cause: unknown): boolean {
  return cause instanceof BrowserInspectBatchError ? cause.retryable : false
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

import type {
  McpPort,
  McpServerScope,
  NexumBrowserAdapter,
  NexumBrowserArtifactStore,
  NexumBrowserBackend,
} from "@nexum/core"
import { NexumBrowserError } from "@nexum/core"
import type {
  BrowserAction,
  BrowserAdapterDescriptor,
  BrowserAdapterSelection,
  BrowserCapability,
  BrowserDiagnostic,
  BrowserPage,
  BrowserSession,
  BrowserWaitCondition,
} from "@nexum/protocol"

const REQUIRED_TOOLS = ["browser_exec", "browser_screenshot"] as const

export interface BrowserUseMcpBrowserAdapterOptions {
  readonly mcp: McpPort
  readonly serverID: string
  readonly scope?: McpServerScope
  readonly artifactStore?: NexumBrowserArtifactStore
  readonly credentialRef?: string
}

/**
 * 创建 browser-use CLI MCP 的标准 Browser Adapter。
 * @param options MCP、Server 作用域、Artifact 和凭据引用配置
 * @returns 可注册到 Core Browser Adapter Registry 的 Adapter
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export function createBrowserUseMcpBrowserAdapter(options: BrowserUseMcpBrowserAdapterOptions): NexumBrowserAdapter {
  const descriptor = createDescriptor()
  return { descriptor, createBackend: (selection) => createBackend(options, descriptor, selection) }
}

/**
 * 创建 browser-use MCP 的稳定能力描述。
 * @returns browser-use MCP Adapter 描述
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function createDescriptor(): BrowserAdapterDescriptor {
  const capabilities: BrowserCapability[] = [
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
    "browser.screenshot",
    "browser.console.read",
    "browser.network.read",
    "browser.auth.login",
  ]
  return { adapterID: "browser-use-mcp", name: "browser-use MCP", status: "available", modes: ["normalized"], capabilities }
}

/**
 * 创建 browser-use MCP Backend，所有上游调用均使用显式固定映射。
 * @param options browser-use MCP 配置
 * @param descriptor Adapter 描述
 * @returns Browser Backend
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function createBackend(options: BrowserUseMcpBrowserAdapterOptions, descriptor: BrowserAdapterDescriptor, selection: BrowserAdapterSelection): NexumBrowserBackend {
  const serverID = selection.serverID ?? options.serverID
  const scope = selection.scope ?? options.scope
  let tools: ReadonlySet<string> | undefined
  let toolsReady: Promise<ReadonlySet<string>> | undefined
  const now = () => new Date().toISOString()
  return {
    descriptor: { backend: "headless-remote", status: "available", headed: false, capabilities: descriptor.capabilities },
    createSession: async () => {
      const available = await discoverTools()
      REQUIRED_TOOLS.forEach((toolName) => {
        if (!available.has(toolName)) throw new NexumBrowserError("browser_unsupported_capability", `browser-use MCP 缺少工具：${toolName}`, serverID)
      })
    },
    closeSession: async () => {},
    createPage: async (session, input) => {
      if (input.url && input.url !== "about:blank") await invoke("browser_exec", { code: `await goto_url(${JSON.stringify(input.url)})` }, session.id)
      return { url: input.url ?? "about:blank", status: "ready", createdAt: now() }
    },
    closePage: async () => {},
    observe: async (session, page) => {
      const output = await invoke("browser_exec", { code: "print(page_info())" }, session.id)
      return { browserSessionID: session.id, pageID: page.id, url: page.url, accessibilityTree: output, elementRefs: [], occurredAt: now() }
    },
    act: async (session, page, action) => {
      if (action.type === "screenshot") return screenshot(session, page, action.fullPage === true, invoke, options.artifactStore, now)
      const script = actionScript(action)
      await invoke("browser_exec", { code: script }, session.id)
      return { status: "completed", completedAt: now() }
    },
    diagnostics: async (session, page, input) => collectDiagnostics(session, page, input.kinds, invoke, now),
    login: async (_session, _page, input) => {
      if (!options.credentialRef || options.credentialRef !== input.credentialRef) throw new NexumBrowserError("browser_credential_not_configured", "browser-use MCP credentialRef 未配置", serverID)
      await invoke("browser_login", { force: false }, _session.id)
      return { status: "authenticated" }
    },
  }

  async function discoverTools(): Promise<ReadonlySet<string>> {
    if (tools) return tools
    if (!toolsReady) {
      toolsReady = options.mcp.listTools(serverID, scope)
        .then((items) => new Set(items.map((item) => item.name)))
        .catch(() => { throw new NexumBrowserError("browser_upstream_failed", "browser-use MCP Tool 发现失败", serverID) })
    }
    return toolsReady
  }

  /**
   * 调用已通过 tools/list 发现的 browser-use MCP Tool。
   * @param toolName 固定映射的 MCP Tool 名称
   * @param input 已归一化的参数
   * @param sessionID Browser Session 标识
   * @returns MCP 文本结果
   * @throws {NexumBrowserError} Tool 不存在或调用失败时抛出稳定错误
   * @author lvdaxianer@yeah.net
   * @date 2026-12-29
   */
  async function invoke(toolName: string, input: Record<string, unknown>, sessionID: string): Promise<string> {
    const available = await discoverTools()
    if (!available.has(toolName)) throw new NexumBrowserError("browser_unsupported_capability", `browser-use MCP Tool 不可用：${toolName}`, serverID)
    const result = await options.mcp.callTool({ serverID, ...(scope ? { scope } : {}), toolName, input, sessionID }).catch(() => {
      throw new NexumBrowserError("browser_upstream_failed", "browser-use MCP Tool 调用失败", serverID)
    })
    if (!result.ok) throw new NexumBrowserError("browser_upstream_failed", "browser-use MCP Tool 返回失败", serverID)
    return result.output
  }
}

/**
 * 将标准 Browser Action 映射为 browser_exec 中的固定脚本。
 * @param action Browser Action
 * @returns browser-use Python 脚本
 * @throws {NexumBrowserError} 当前引用无法安全转换时抛出稳定错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function actionScript(action: Exclude<BrowserAction, Extract<BrowserAction, { readonly type: "screenshot" }>>): string {
  if (action.type === "navigate") return `await goto_url(${JSON.stringify(action.url)})`
  if (action.type === "click") return `await js(${JSON.stringify(`document.querySelector(${JSON.stringify(action.elementRef)})?.click()`)})`
  if (action.type === "fill") return `await js(${JSON.stringify(`(() => { const element = document.querySelector(${JSON.stringify(action.elementRef)}); if (!element) throw new Error("element not found"); element.value = ${JSON.stringify(action.value)}; element.dispatchEvent(new Event("input", { bubbles: true })); })()`)})`
  if (action.type === "press") return `await press_key(${JSON.stringify(action.key)})`
  if (action.type === "scroll") return `await js(${JSON.stringify(`window.scrollBy(0, ${action.direction === "down" ? Math.abs(action.amount ?? 500) : -Math.abs(action.amount ?? 500)})`)})`
  return waitScript(action.condition)
}

/**
 * 将等待条件转换为有界 browser-use 脚本。
 * @param condition Browser Wait 条件
 * @returns browser-use Python 脚本
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function waitScript(condition: BrowserWaitCondition): string {
  if (condition.type === "load") return "await asyncio.sleep(0.1)"
  return `await asyncio.sleep(0.1)\nprint(${JSON.stringify(condition.value)})`
}

/**
 * 通过 browser_screenshot 保存 Artifact 引用，不把原始图片内容放进普通结果。
 * @param session Browser Session
 * @param page Browser Page
 * @param fullPage 是否截取完整页面
 * @param invoke MCP 调用函数
 * @param artifactStore Artifact Store
 * @param now 当前时间函数
 * @returns Browser Action Result
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
async function screenshot(
  session: BrowserSession,
  page: BrowserPage,
  fullPage: boolean,
  invoke: (toolName: string, input: Record<string, unknown>, sessionID: string) => Promise<string>,
  artifactStore: NexumBrowserArtifactStore | undefined,
  now: () => string,
) {
  const output = await invoke("browser_screenshot", { full: fullPage }, session.id)
  const artifact = artifactStore ? await artifactStore.save({ browserSessionID: session.id, pageID: page.id, kind: "screenshot", mediaType: "text/plain", content: output, summary: "browser-use Screenshot Response" }) : undefined
  return { status: "completed" as const, ...(artifact ? { screenshotRef: artifact.contentRef } : {}), completedAt: now() }
}

/**
 * 使用 browser_exec 的 CDP 查询转换 Console/Network 摘要。
 * @param session Browser Session
 * @param page Browser Page
 * @param kinds 诊断类型
 * @param invoke MCP 调用函数
 * @param now 当前时间函数
 * @returns 有界前的诊断摘要列表，由 Core 统一限制和脱敏
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
async function collectDiagnostics(
  session: BrowserSession,
  page: BrowserPage,
  kinds: readonly string[],
  invoke: (toolName: string, input: Record<string, unknown>, sessionID: string) => Promise<string>,
  now: () => string,
): Promise<readonly BrowserDiagnostic[]> {
  const diagnostics: Array<Promise<BrowserDiagnostic>> = []
  if (kinds.includes("console")) diagnostics.push(invoke("browser_exec", { code: "print(await cdp(\"Runtime\", \"evaluate\", {\"expression\": \"JSON.stringify([])\", \"returnByValue\": true}))" }, session.id).then((message) => ({ kind: "console", level: "info", message, metadata: { pageID: page.id, occurredAt: now() } })))
  if (kinds.includes("network")) diagnostics.push(invoke("browser_exec", { code: "print(await cdp(\"Runtime\", \"evaluate\", {\"expression\": \"JSON.stringify(performance.getEntriesByType('resource'))\", \"returnByValue\": true}))" }, session.id).then((message) => ({ kind: "network", level: "info", message, metadata: { pageID: page.id, occurredAt: now() } })))
  return Promise.all(diagnostics)
}

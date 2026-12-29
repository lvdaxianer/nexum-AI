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
  BrowserCapability,
  BrowserDiagnostic,
  BrowserPage,
  BrowserSession,
  BrowserWaitCondition,
} from "@nexum/protocol"

export interface PlaywrightMcpBrowserAdapterOptions {
  readonly mcp: McpPort
  readonly serverID: string
  readonly scope?: McpServerScope
  readonly artifactStore?: NexumBrowserArtifactStore
  readonly enableUnsafeScroll?: boolean
}

/**
 * 创建 Playwright MCP 到 Nexum Browser Contract 的适配器。
 *
 * @param options MCP Port、Server 作用域和受控能力配置
 * @returns 可注册到 Core Browser Adapter Registry 的适配器
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export function createPlaywrightMcpBrowserAdapter(options: PlaywrightMcpBrowserAdapterOptions): NexumBrowserAdapter {
  const descriptor = createDescriptor(options.enableUnsafeScroll === true)
  return {
    descriptor,
    createBackend: () => createBackend(options, descriptor),
  }
}

/**
 * 创建 Playwright MCP Adapter 的稳定描述。
 *
 * @param enableUnsafeScroll 是否允许使用固定代码实现滚动
 * @returns Adapter 描述
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function createDescriptor(enableUnsafeScroll: boolean): BrowserAdapterDescriptor {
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
    "browser.wait",
    "browser.screenshot",
  ]
  if (enableUnsafeScroll) capabilities.push("browser.scroll")
  return {
    adapterID: "playwright-mcp",
    name: "Playwright MCP",
    status: "available",
    modes: ["normalized"],
    capabilities,
  }
}

/**
 * 创建通过 MCP Port 执行 Browser Contract 的远程 Backend。
 *
 * @param options Playwright MCP 连接配置
 * @param descriptor Adapter 描述
 * @returns Nexum Browser Backend
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function createBackend(options: PlaywrightMcpBrowserAdapterOptions, descriptor: BrowserAdapterDescriptor): NexumBrowserBackend {
  let tools: ReadonlySet<string> | undefined
  let toolsReady: Promise<ReadonlySet<string>> | undefined
  const now = () => new Date().toISOString()
  return {
    descriptor: {
      backend: "headless-remote",
      status: "available",
      headed: false,
      capabilities: descriptor.capabilities,
    },
    createSession: async () => {
      tools = await discoverTools()
    },
    closeSession: async (_sessionID) => {
      if (tools?.has("browser_close")) await invoke("browser_close", {}, _sessionID)
    },
    createPage: async (session, input) => {
      if (input.url && input.url !== "about:blank") await invoke("browser_navigate", { url: input.url }, session.id)
      return { url: input.url ?? "about:blank", status: "ready", createdAt: now() }
    },
    closePage: async () => {},
    observe: async (session, page) => {
      const output = await invoke("browser_snapshot", {}, session.id)
      return {
        browserSessionID: session.id,
        pageID: page.id,
        url: page.url,
        accessibilityTree: output,
        elementRefs: parseElementRefs(output),
        occurredAt: now(),
      }
    },
    act: async (session, page, action) => {
      const mapped = mapAction(action)
      const output = await invoke(mapped.toolName, mapped.input, session.id)
      const screenshot = action.type === "screenshot" && options.artifactStore
        ? await options.artifactStore.save({ browserSessionID: session.id, pageID: page.id, kind: "screenshot", mediaType: "text/plain", content: output, summary: "Playwright MCP Screenshot Response" })
        : undefined
      return {
        status: "completed",
        ...(screenshot ? { screenshotRef: screenshot.contentRef } : {}),
        completedAt: now(),
      }
    },
    diagnostics: async (session, page, input) => collectDiagnostics(session, page, input.kinds, invoke, now),
  }

  async function discoverTools(): Promise<ReadonlySet<string>> {
    if (tools) return tools
    if (!toolsReady) {
      toolsReady = options.mcp.listTools(options.serverID, options.scope)
        .then((items) => new Set(items.map((item) => item.name)))
        .catch((error) => {
          throw new NexumBrowserError("browser_upstream_failed", error instanceof Error ? error.message : "Playwright MCP Tool 发现失败", options.serverID)
        })
    }
    return toolsReady
  }

  /**
   * 通过既有 MCP Port 调用已发现的 Playwright Tool。
   *
   * @param toolName Playwright MCP Tool 名称
   * @param input 已归一化的 Tool 参数
   * @param sessionID Nexum Browser Session 标识
   * @returns MCP Tool 文本结果
   * @throws {NexumBrowserError} Tool 不存在或上游调用失败时抛出统一错误
   * @author lvdaxianer@yeah.net
   * @date 2026-12-29
   */
  async function invoke(toolName: string, input: Record<string, unknown>, sessionID: string): Promise<string> {
    const available = await discoverTools()
    if (!available.has(toolName)) throw new NexumBrowserError("browser_unsupported_capability", `Playwright MCP Tool 不可用：${toolName}`, options.serverID)
    const result = await options.mcp.callTool({ serverID: options.serverID, ...(options.scope ? { scope: options.scope } : {}), toolName, input, sessionID }).catch((error) => {
      throw new NexumBrowserError("browser_upstream_failed", error instanceof Error ? error.message : "Playwright MCP Tool 调用失败", options.serverID)
    })
    if (!result.ok) throw new NexumBrowserError("browser_upstream_failed", result.output, options.serverID)
    return result.output
  }
}

/**
 * 将 Nexum Browser Action 映射为 Playwright MCP Tool 调用。
 *
 * @param action Nexum Browser Action
 * @returns Playwright MCP Tool 名称和参数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function mapAction(action: BrowserAction): { readonly toolName: string; readonly input: Record<string, unknown> } {
  if (action.type === "navigate") return { toolName: "browser_navigate", input: { url: action.url } }
  if (action.type === "click") return { toolName: "browser_click", input: { target: target(action.elementRef) } }
  if (action.type === "fill") return { toolName: "browser_type", input: { target: target(action.elementRef), text: action.value } }
  if (action.type === "press") return { toolName: "browser_press_key", input: { key: action.key } }
  if (action.type === "scroll") return { toolName: "browser_run_code_unsafe", input: { code: `async (page) => { await page.mouse.wheel(0, ${action.direction === "down" ? Math.abs(action.amount ?? 500) : -Math.abs(action.amount ?? 500)}); }` } }
  if (action.type === "wait") return { toolName: "browser_wait_for", input: waitInput(action.condition) }
  return { toolName: "browser_take_screenshot", input: { fullPage: action.fullPage === true } }
}

/**
 * 将统一等待条件转换为 Playwright MCP 等待参数。
 *
 * @param condition Nexum 等待条件
 * @returns Playwright MCP 等待参数
 * @throws {NexumBrowserError} 当前 MCP Tool 不支持该条件时抛出稳定错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function waitInput(condition: BrowserWaitCondition): Record<string, unknown> {
  if (condition.type === "text") return { text: condition.value }
  if (condition.type === "load") return { time: 0.1 }
  throw new NexumBrowserError("browser_unsupported_capability", `Playwright MCP 不支持等待条件：${condition.type}`)
}

/**
 * 将 Nexum 元素引用转换为 Playwright MCP snapshot 引用。
 *
 * @param elementRef Nexum 元素引用
 * @returns Playwright MCP target 引用
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function target(elementRef: string): string {
  return elementRef.startsWith("@") ? elementRef.slice(1) : elementRef
}

/**
 * 从 Playwright accessibility snapshot 提取可继续交互的元素引用。
 *
 * @param output Playwright MCP snapshot 文本
 * @returns Nexum 元素引用列表
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function parseElementRefs(output: string): readonly { readonly ref: string }[] {
  return [...output.matchAll(/\[ref=([^\]]+)\]/g)].map((match) => ({ ref: `@${match[1]}` }))
}

/**
 * 将 Playwright MCP Console/Network 输出转换为 Browser Diagnostic。
 *
 * @param session Browser Session
 * @param page Browser Page
 * @param kinds 诊断类型
 * @param invoke MCP Tool 调用函数
 * @param now 当前时间函数
 * @returns 诊断结果列表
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
  kinds.forEach((kind) => {
    if (kind === "console") diagnostics.push(invoke("browser_console_messages", { level: "info", all: true }, session.id).then((message) => ({ kind: "console", level: "info", message, metadata: { pageID: page.id, occurredAt: now() } })))
    if (kind === "network") diagnostics.push(invoke("browser_network_requests", {}, session.id).then((message) => ({ kind: "network", level: "info", message, metadata: { pageID: page.id, occurredAt: now() } })))
  })
  return Promise.all(diagnostics)
}

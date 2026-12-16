/**
 * Plugin 挂载结果与 Session 工具绑定的边界校验。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */

import type {
  ModelMessage,
  ModelToolDefinition,
  NexumLoopHookInput,
  NexumLoopHookPhase,
  NexumLoopHookResult,
  NexumModelUsage,
  NexumPluginHookEvent,
  ToolPort,
} from "@nexum/core"

const LOOP_HOOK_PHASES: readonly NexumLoopHookPhase[] = [
  "prompt.received",
  "prompt.prepared",
  "before.model",
  "after.model",
  "before.tool",
  "after.tool",
  "before.compaction",
  "before.continue",
  "before.terminal",
]

/** Plugin 入口收到的 Session 作用域上下文。 */
export interface NexumPluginMountContext {
  readonly sessionID: string
  readonly pluginID: string
  readonly source: "explicit" | "automatic"
  readonly extensionContext: Record<string, unknown>
  readonly services: NexumPluginServices
}

/** Plugin 可使用的受限模型请求输入。 */
export interface NexumPluginModelInput {
  readonly purpose: string
  readonly messages: readonly ModelMessage[]
  readonly runID?: string
  readonly executionID?: string
  readonly signal?: AbortSignal
}

/** Plugin 模型流的协议中立增量。 */
export type NexumPluginModelChunk =
  | { readonly type: "reasoning"; readonly content: string }
  | { readonly type: "text"; readonly content: string }
  | { readonly type: "completed"; readonly finishReason?: string; readonly usage?: NexumModelUsage }

/** 宿主向 Plugin 注入的无工具模型能力。 */
export interface NexumPluginModelPort {
  readonly stream: (input: NexumPluginModelInput) => AsyncIterable<NexumPluginModelChunk>
  readonly complete: (input: NexumPluginModelInput) => Promise<{
    readonly text: string
    readonly usage?: NexumModelUsage
  }>
}

/** Plugin 可以使用的宿主服务集合。 */
export interface NexumPluginServices {
  readonly model: NexumPluginModelPort
}

/** Plugin 在当前 Session 注册的 Hook。 */
export interface NexumPluginHook {
  readonly id: string
  readonly events: readonly string[]
  readonly handle: (event: NexumPluginHookEvent) => Promise<void> | void
}

/** Plugin 在 Coding Loop 生命周期边界注册的可变 Hook。 */
export interface NexumPluginLoopHook {
  readonly id: string
  readonly priority?: number
  readonly phases: readonly NexumLoopHookPhase[]
  readonly handle: (input: NexumLoopHookInput) => Promise<NexumLoopHookResult | undefined>
}

/** Plugin Function 对宿主暴露的模型定义和执行端口。 */
export interface NexumPluginTool {
  readonly definition: ModelToolDefinition
  readonly execute: ToolPort["execute"]
}

/** Plugin 入口成功挂载后交给宿主的能力和卸载函数。 */
export interface NexumPluginMount {
  readonly capabilities: readonly string[]
  readonly tools?: readonly NexumPluginTool[]
  readonly hooks?: readonly NexumPluginHook[]
  readonly loopHooks?: readonly NexumPluginLoopHook[]
  readonly unmount: () => Promise<void>
}

/** Plugin 入口模块的最小实现约定。 */
export interface NexumPluginEntrypoint {
  readonly mount: (context: NexumPluginMountContext) => Promise<NexumPluginMount>
}

/** active scope 内带宿主命名空间的工具绑定。 */
export interface NexumPluginActiveTool {
  readonly name: string
  readonly definition: ModelToolDefinition
  readonly execute: ToolPort["execute"]
}

/**
 * 校验入口返回的挂载句柄，避免不完整能力进入 active scope。
 *
 * @param mount - Plugin 入口返回的未知挂载值
 * @returns 经过校验的挂载句柄
 * @throws {Error} 挂载值或工具定义无效时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
export function normalizeNexumPluginMount(mount: unknown): NexumPluginMount {
  if (!isRecord(mount) || !isStringArray(mount.capabilities) || typeof mount.unmount !== "function") {
    throw new Error("Plugin 挂载结果无效")
  }
  const unmount = mount.unmount as unknown as () => Promise<unknown>
  return {
    capabilities: [...mount.capabilities],
    tools: normalizeTools(mount.tools),
    hooks: normalizeHooks(mount.hooks),
    loopHooks: normalizeLoopHooks(mount.loopHooks),
    unmount: async () => void (await unmount()),
  }
}

/** 校验 Plugin 注册的 Loop Hook 集合。 */
function normalizeLoopHooks(input: unknown): readonly NexumPluginLoopHook[] {
  if (input === undefined) return []
  if (!Array.isArray(input)) throw new Error("Plugin Loop Hook 集合无效")
  return input.map((hook) => normalizeLoopHook(hook))
}

/** 校验单个 Plugin Loop Hook。 */
function normalizeLoopHook(input: unknown): NexumPluginLoopHook {
  if (!isRecord(input) || typeof input.id !== "string" || !input.id.trim() || !isStringArray(input.phases) || input.phases.length === 0 || !input.phases.every((phase) => LOOP_HOOK_PHASES.includes(phase as NexumLoopHookPhase)) || typeof input.handle !== "function") {
    throw new Error("Plugin Loop Hook 定义无效")
  }
  return {
    id: input.id,
    ...(typeof input.priority === "number" ? { priority: input.priority } : {}),
    phases: [...input.phases] as readonly NexumLoopHookPhase[],
    handle: input.handle as unknown as NexumPluginLoopHook["handle"],
  }
}

/**
 * 校验 Plugin Hook 集合。
 *
 * @param hooks - 未知 Hook 集合
 * @returns 经过校验的 Hook
 * @throws {Error} Hook 定义无效时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-06
 */
function normalizeHooks(hooks: unknown): readonly NexumPluginHook[] {
  if (hooks === undefined) return []
  if (!Array.isArray(hooks)) throw new Error("Plugin Hook 集合无效")
  return hooks.map((hook) => normalizeHook(hook))
}

/**
 * 校验单个 Plugin Hook。
 *
 * @param hook - 未知 Hook
 * @returns 经过校验的 Hook
 * @throws {Error} Hook 字段无效时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-06
 */
function normalizeHook(hook: unknown): NexumPluginHook {
  if (!isRecord(hook) || typeof hook.id !== "string" || !hook.id.trim() || !isStringArray(hook.events) || hook.events.length === 0 || typeof hook.handle !== "function") {
    throw new Error("Plugin Hook 定义无效")
  }
  return {
    id: hook.id,
    events: [...hook.events],
    handle: hook.handle as unknown as NexumPluginHook["handle"],
  }
}

/**
 * 为 Plugin 工具生成不会与宿主工具冲突的名字并复制定义。
 *
 * @param pluginID - Plugin ID
 * @param tools - Plugin 工具
 * @returns 带命名空间的工具绑定
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
export function createNexumPluginActiveTools(
  pluginID: string,
  tools: readonly NexumPluginTool[],
): readonly NexumPluginActiveTool[] {
  return tools.map((tool) => {
    const normalized = tool.definition.name.trim().replace(/[^a-zA-Z0-9_-]+/g, "_") || "tool"
    const name = `plugin__${pluginID}__${normalized}`
    return { name, definition: { ...tool.definition, name }, execute: tool.execute }
  })
}

/**
 * 校验 Plugin 挂载返回的工具集合。
 *
 * @param tools - 未知工具集合
 * @returns 经过校验的 Plugin 工具
 * @throws {Error} 工具定义或执行函数无效时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
function normalizeTools(tools: unknown): readonly NexumPluginTool[] {
  if (tools === undefined) return []
  if (!Array.isArray(tools)) throw new Error("Plugin 工具集合无效")
  return tools.map((tool) => normalizeTool(tool))
}

/**
 * 校验单个 Plugin 工具，并保留宿主 ToolPort 形状。
 *
 * @param tool - 未知工具
 * @returns 经过校验的 Plugin 工具
 * @throws {Error} 工具字段无效时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
function normalizeTool(tool: unknown): NexumPluginTool {
  if (
    !isRecord(tool) ||
    !isRecord(tool.definition) ||
    !isModelToolDefinition(tool.definition) ||
    typeof tool.execute !== "function"
  ) {
    throw new Error("Plugin 工具定义无效")
  }
  return {
    definition: tool.definition as unknown as ModelToolDefinition,
    execute: tool.execute as unknown as ToolPort["execute"],
  }
}

/**
 * 判断值是否为模型工具定义。
 *
 * @param input - 未知工具定义
 * @returns 是否具备模型工具必填字段
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
function isModelToolDefinition(input: Record<string, unknown>): boolean {
  return typeof input.name === "string" && input.name.trim().length > 0 &&
    typeof input.description === "string" && isRecord(input.parameters)
}

/**
 * 判断值是否为对象记录。
 *
 * @param input - 未知输入
 * @returns 是否为对象记录
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input)
}

/**
 * 判断值是否为字符串数组。
 *
 * @param input - 未知输入
 * @returns 是否为只包含字符串的数组
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
function isStringArray(input: unknown): input is readonly string[] {
  return Array.isArray(input) && input.every((item) => typeof item === "string")
}

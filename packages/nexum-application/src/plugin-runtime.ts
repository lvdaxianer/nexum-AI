/**
 * Application 层 Plugin 的 Session 作用域、挂载和卸载生命周期。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */

import {
  NEXUM_PLUGIN_HOOK_PROTOCOL,
  NexumPluginInvocationError,
  type NexumPluginActivationInput,
  type NexumPluginActivationPort,
  type NexumPluginActivationResult,
  type NexumPluginHookEventInput,
  type NexumLoopHookInput,
  type NexumLoopHookPort,
  type NexumLoopHookResult,
  type EventSink,
  type ModelMessage,
  type ModelPort,
  type NexumModelUsage,
  type PermissionPort,
  type NexumSessionService,
  type ToolRequest,
  type ToolResult,
} from "@nexum/core"
import type { NexumApplicationPluginRegistry, NexumApplicationPluginPackage } from "./plugin-registry.ts"
import {
  createNexumPluginActiveTools,
  normalizeNexumPluginMount,
  type NexumPluginActiveTool,
  type NexumPluginEntrypoint,
  type NexumPluginHook,
  type NexumPluginLoopHook,
  type NexumPluginModelChunk,
  type NexumPluginModelInput,
  type NexumPluginModelPort,
  type NexumPluginMount,
} from "./plugin-mount.ts"
export type {
  NexumPluginEntrypoint,
  NexumPluginHook,
  NexumPluginLoopHook,
  NexumPluginMount,
  NexumPluginMountContext,
  NexumPluginModelChunk,
  NexumPluginModelInput,
  NexumPluginModelPort,
  NexumPluginServices,
  NexumPluginTool,
} from "./plugin-mount.ts"
export { normalizeNexumPluginMount } from "./plugin-mount.ts"

/** 创建只允许无工具文本生成的 Plugin 模型端口。 */
export function createNexumPluginModelPort(options: {
  readonly model: ModelPort
  readonly pluginID: string
  readonly sessionID: string
  readonly sessions: Pick<NexumSessionService, "get">
  readonly events?: EventSink
  readonly timeoutMs?: number
  readonly maxDurationMs?: number
}): NexumPluginModelPort {
  return {
    stream: (input) => streamPluginModelResponse(options, input),
    complete: async (input) => {
      const text: string[] = []
      let usage: NexumModelUsage | undefined
      for await (const chunk of streamPluginModelResponse(options, input)) {
        if (chunk.type === "text") text.push(chunk.content)
        if (chunk.type === "completed") usage = chunk.usage
      }
      return { text: text.join(""), ...(usage ? { usage } : {}) }
    },
  }
}

/** 转发 Plugin 模型流，并为每个真实 Provider 增量发布统一事件。 */
async function* streamPluginModelResponse(
  options: {
    readonly model: ModelPort
    readonly pluginID: string
    readonly sessionID: string
    readonly sessions: Pick<NexumSessionService, "get">
    readonly events?: EventSink
    readonly timeoutMs?: number
    readonly maxDurationMs?: number
  },
  input: NexumPluginModelInput,
): AsyncIterable<NexumPluginModelChunk> {
  const session = await options.sessions.get(options.sessionID)
  if (!session) throw new Error("Plugin 模型调用的 Session 不存在")
  const invocationID = crypto.randomUUID()
  const controller = new AbortController()
  const abort = () => controller.abort()
  let timedOut = false
  let maxDurationExceeded = false
  let reasoningSeen = false
  let completed = false
  input.signal?.addEventListener("abort", abort, { once: true })
  if (input.signal?.aborted) controller.abort()
  const startedAt = Date.now()
  try {
    await publishPluginModelEvent(options.events, options, input, invocationID, "plugin.model.started", { purpose: input.purpose })
    const iterator = options.model.prompt({
      sessionID: `plugin:${options.sessionID}`,
      text: "",
      messages: input.messages,
      ...(session.modelSnapshot ? { modelSnapshot: session.modelSnapshot } : {}),
      tools: [],
      toolChoice: "none",
      signal: controller.signal,
    })[Symbol.asyncIterator]()
    while (true) {
      const chunkResult = await nextPluginModelChunk(iterator, {
        timeoutMs: options.timeoutMs,
        maxDurationMs: options.maxDurationMs,
        startedAt,
        controller,
        onTimeout: () => { timedOut = true },
        onMaxDuration: () => { maxDurationExceeded = true },
      })
      if (chunkResult.done) break
      const chunk = chunkResult.value
      if (chunk.type === "reasoning") {
        const content = chunk.reasoningContent ?? ""
        if (!content) continue
        reasoningSeen = true
        await publishPluginModelEvent(options.events, options, input, invocationID, "plugin.model.reasoning", { delta: content })
        yield { type: "reasoning", content }
        continue
      }
      if (chunk.type === "text") {
        const content = chunk.content ?? ""
        if (!content) continue
        await publishPluginModelEvent(options.events, options, input, invocationID, "plugin.model.text", { delta: content })
        yield { type: "text", content }
        continue
      }
      if (chunk.type !== "completed") throw new Error("Plugin 模型端口不允许工具或交互请求")
      completed = true
      if (!reasoningSeen) await publishPluginModelEvent(options.events, options, input, invocationID, "plugin.model.reasoning.unavailable", { reason: "not_returned" })
      await publishPluginModelEvent(options.events, options, input, invocationID, "plugin.model.completed", {
        ...(chunk.finishReason ? { finishReason: chunk.finishReason } : {}),
        ...(chunk.usage?.promptTokens !== undefined ? { promptTokens: chunk.usage.promptTokens } : {}),
        ...(chunk.usage?.completionTokens !== undefined ? { completionTokens: chunk.usage.completionTokens } : {}),
      })
      yield { type: "completed", ...(chunk.finishReason ? { finishReason: chunk.finishReason } : {}), ...(chunk.usage ? { usage: chunk.usage } : {}) }
    }
    if (maxDurationExceeded) throw new Error("Plugin 模型调用总时限")
    if (timedOut) throw new Error("Plugin 模型调用超时")
    if (!completed) {
      if (!reasoningSeen) await publishPluginModelEvent(options.events, options, input, invocationID, "plugin.model.reasoning.unavailable", { reason: "not_returned" })
      await publishPluginModelEvent(options.events, options, input, invocationID, "plugin.model.completed", {})
      yield { type: "completed" }
    }
  } catch (error) {
    const failure = maxDurationExceeded
      ? new Error("Plugin 模型调用总时限")
      : timedOut
        ? new Error("Plugin 模型调用超时")
        : error
    await publishPluginModelEvent(options.events, options, input, invocationID, "plugin.model.failed", {
      errorCode: failure instanceof Error && (failure.message === "Plugin 模型调用超时" || failure.message === "Plugin 模型调用总时限")
        ? "timeout"
        : "plugin_model_failed",
    })
    throw failure
  } finally {
    input.signal?.removeEventListener("abort", abort)
  }
}

async function nextPluginModelChunk<T>(
  iterator: AsyncIterator<T>,
  options: {
    readonly timeoutMs?: number
    readonly maxDurationMs?: number
    readonly startedAt: number
    readonly controller: AbortController
    readonly onTimeout: () => void
    readonly onMaxDuration: () => void
  },
): Promise<IteratorResult<T>> {
  const remainingDuration = options.maxDurationMs && options.maxDurationMs > 0
    ? options.maxDurationMs - (Date.now() - options.startedAt)
    : Number.POSITIVE_INFINITY
  if (remainingDuration <= 0) {
    options.onMaxDuration()
    options.controller.abort()
    throw new Error("Plugin 模型调用总时限")
  }
  const idleTimeout = options.timeoutMs && options.timeoutMs > 0 ? options.timeoutMs : Number.POSITIVE_INFINITY
  const waitMs = Math.min(idleTimeout, remainingDuration)
  if (!Number.isFinite(waitMs)) return iterator.next()
  let timer: ReturnType<typeof setTimeout> | undefined
  const next = iterator.next()
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      if (remainingDuration <= idleTimeout) {
        options.onMaxDuration()
        options.controller.abort()
        reject(new Error("Plugin 模型调用总时限"))
        return
      }
      options.onTimeout()
      options.controller.abort()
      reject(new Error("Plugin 模型调用超时"))
    }, waitMs)
  })
  try {
    return await Promise.race([next, timeout])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** 发布 Plugin 模型协议事件；观测链路失败时不改变模型调用结果。 */
async function publishPluginModelEvent(
  events: EventSink | undefined,
  options: { readonly pluginID: string; readonly sessionID: string },
  input: NexumPluginModelInput,
  invocationID: string,
  type: string,
  data: Record<string, unknown>,
): Promise<void> {
  if (!events) return
  const event = {
    eventID: crypto.randomUUID(),
    type,
    sessionID: options.sessionID,
    ...(input.runID ? { runID: input.runID } : {}),
    occurredAt: new Date().toISOString(),
    data: {
      pluginID: options.pluginID,
      invocationID,
      ...(input.executionID ? { executionID: input.executionID } : {}),
      ...data,
    },
  }
  try {
    if (events.append) {
      await events.append(event)
      return
    }
    await events.publish({ ...event, sequence: events.nextSequence ? await events.nextSequence(options.sessionID) : 0 })
  } catch {
    return
  }
}

/** 发布 Plugin Loop 失败事件；观测链路失败时不改变 Loop 结果。 */
async function publishPluginRuntimeEvent(
  events: EventSink | undefined,
  input: NexumLoopHookInput,
  type: string,
  data: Record<string, unknown>,
): Promise<void> {
  if (!events) return
  const event = {
    eventID: crypto.randomUUID(),
    type,
    sessionID: input.sessionID,
    ...(input.runID ? { runID: input.runID } : {}),
    occurredAt: new Date().toISOString(),
    data: {
      ...(input.executionID ? { executionID: input.executionID } : {}),
      ...data,
    },
  }
  try {
    if (events.append) {
      await events.append(event)
      return
    }
    await events.publish({ ...event, sequence: events.nextSequence ? await events.nextSequence(input.sessionID) : 0 })
  } catch {
    return
  }
}

/** 当前 Session 已挂载的 Plugin 快照。 */
export interface NexumActivePlugin {
  readonly sessionID: string
  readonly pluginID: string
  readonly capabilities: readonly string[]
}

/** Plugin 作用域诊断的稳定错误码。 */
export type NexumPluginRuntimeDiagnosticCode =
  | "plugin_mount_failed"
  | "plugin_unmount_failed"
  | "plugin_hook_failed"
  | "plugin_loop_hook_failed"
  | "plugin_automatic_activation_failed"

/** Plugin 作用域诊断。 */
export interface NexumPluginRuntimeDiagnostic {
  readonly code: NexumPluginRuntimeDiagnosticCode
  readonly pluginID: string
  readonly sessionID: string
  readonly eventType?: string
  readonly message?: string
}

/** Plugin 作用域生命周期错误。 */
export class NexumPluginRuntimeError extends Error {
  /**
   * 创建 Plugin 作用域错误。
   *
   * @param code - 稳定错误码
   * @param message - 面向日志或 UI 的错误消息
   * @param pluginID - 目标 Plugin ID
   * @param sessionID - 目标 Session ID
   * @author lvdaxianer@yeah.net
   * @date 2026-11-25
   */
  constructor(
    readonly code: NexumPluginRuntimeDiagnosticCode,
    message: string,
    readonly pluginID: string,
    readonly sessionID: string,
  ) {
    super(message)
    this.name = "NexumPluginRuntimeError"
  }
}

/** Plugin 作用域运行时配置。 */
export interface NexumPluginRuntimeOptions {
  readonly registry: NexumApplicationPluginRegistry
  readonly permission?: PermissionPort
  readonly model?: (sessionID: string, pluginID?: string) => Promise<NexumPluginModelPort>
  readonly automaticLoopPluginIDs?: readonly string[]
  readonly events?: EventSink
}

/** Plugin 作用域运行时端口。 */
export interface NexumPluginRuntime extends NexumPluginActivationPort {
  readonly deactivate: (input: { readonly sessionID: string; readonly pluginID: string }) => Promise<void>
  readonly listActive: (sessionID: string) => Promise<readonly NexumActivePlugin[]>
  readonly listActiveSessions: (pluginID: string) => Promise<readonly string[]>
  readonly listTools: (sessionID: string) => Promise<readonly NexumPluginActiveTool["definition"][]>
  readonly executeTool: (request: ToolRequest) => Promise<ToolResult | undefined>
  readonly dispatch: (input: NexumPluginHookEventInput) => Promise<void>
  readonly runLoopHooks: NexumLoopHookPort["run"]
  readonly loopHooks: NexumLoopHookPort
  readonly listDiagnostics: () => Promise<readonly NexumPluginRuntimeDiagnostic[]>
  readonly close: () => Promise<void>
}

interface ActivePlugin extends NexumActivePlugin {
  readonly mount: NexumPluginMount
  readonly tools: readonly NexumPluginActiveTool[]
  readonly hooks: readonly NexumPluginHook[]
  readonly loopHooks: readonly NexumPluginLoopHook[]
  readonly extensionContext: Record<string, unknown>
}

/** 带所属 Plugin 身份的 Loop Hook，便于隔离故障诊断。 */
interface ActiveLoopHook {
  readonly pluginID: string
  readonly hook: NexumPluginLoopHook
}

/**
 * 创建按 Session 隔离的 Plugin 作用域运行时。
 *
 * 只有挂载成功后才写入 active scope；卸载先从作用域移除，再执行 Plugin 自己的清理函数。
 * @param options - Plugin Registry
 * @returns 可被显式和自然路由共同调用的激活端口
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
export function createNexumPluginRuntime(options: NexumPluginRuntimeOptions): NexumPluginRuntime {
  const scopes = new Map<string, Map<string, ActivePlugin>>()
  const diagnostics: NexumPluginRuntimeDiagnostic[] = []
  const automaticActivations = new Map<string, Promise<void>>()

  return {
    activate,
    deactivate,
    listActive: async (sessionID) => [...(scopes.get(sessionID)?.values() ?? [])].map(copyActivePlugin),
    listActiveSessions: async (pluginID) => [...scopes.entries()]
      .filter(([, scope]) => scope.has(pluginID))
      .map(([sessionID]) => sessionID),
    listTools: async (sessionID) => [...(scopes.get(sessionID)?.values() ?? [])]
      .flatMap((plugin) => plugin.tools.map((tool) => tool.definition)),
    executeTool: async (request) => executePluginTool(request),
    dispatch,
    runLoopHooks,
    loopHooks: { run: runLoopHooks },
    listDiagnostics: async () => diagnostics.map((item) => ({ ...item })),
    close: async () => closeScopes(),
  }

  async function activate(input: NexumPluginActivationInput): Promise<NexumPluginActivationResult> {
    const current = scopes.get(input.sessionID)?.get(input.pluginID)
    if (current) return { pluginID: input.pluginID, status: "active", source: input.source }
    const plugin = await options.registry.get(input.pluginID)
    const available = assertPluginAvailable(plugin, input)
    if (!isConfiguredLoopPlugin(input.pluginID)) await requestPluginPermission(options.permission, input)
    const mount = await mountPlugin(available, input)
    const sessionScope = scopes.get(input.sessionID) ?? new Map<string, ActivePlugin>()
    sessionScope.set(input.pluginID, {
      sessionID: input.sessionID,
      pluginID: input.pluginID,
      capabilities: [...mount.capabilities],
      mount,
      tools: createNexumPluginActiveTools(input.pluginID, mount.tools ?? []),
      hooks: mount.hooks ?? [],
      loopHooks: mount.loopHooks ?? [],
      extensionContext: input.extensionContext ?? {},
    })
    scopes.set(input.sessionID, sessionScope)
    return { pluginID: input.pluginID, status: "active", source: input.source }
  }

  async function deactivate(input: { readonly sessionID: string; readonly pluginID: string }): Promise<void> {
    const sessionScope = scopes.get(input.sessionID)
    const active = sessionScope?.get(input.pluginID)
    if (!sessionScope || !active) return
    automaticActivations.delete(input.sessionID)
    sessionScope.delete(input.pluginID)
    if (sessionScope.size === 0) scopes.delete(input.sessionID)
    try {
      await active.mount.unmount()
    } catch {
      diagnostics.push({ code: "plugin_unmount_failed", pluginID: input.pluginID, sessionID: input.sessionID })
      throw new NexumPluginRuntimeError(
        "plugin_unmount_failed",
        `Plugin 卸载失败: ${input.pluginID}`,
        input.pluginID,
        input.sessionID,
      )
    }
  }

  async function closeScopes(): Promise<void> {
    const active = [...scopes.values()].flatMap((scope) => [...scope.values()])
    await Promise.all(active.map((plugin) => deactivate(plugin)))
  }

  async function executePluginTool(request: ToolRequest): Promise<ToolResult | undefined> {
    const tools = [...(scopes.get(request.sessionID)?.values() ?? [])].flatMap((plugin) => plugin.tools)
    const tool = tools.find((item) => item.name === request.toolName)
    return tool ? tool.execute(request) : undefined
  }

  /** 自动激活配置为 Loop 入口的 Plugin，并隔离激活失败。 */
  async function ensureAutomaticLoopPlugins(sessionID: string): Promise<void> {
    const key = sessionID
    const existing = automaticActivations.get(key)
    if (existing) return existing
    const activation = Promise.all((options.automaticLoopPluginIDs ?? []).map(async (pluginID) => {
      try {
        await activate({ sessionID, pluginID, source: "automatic" })
      } catch {
        diagnostics.push({ code: "plugin_automatic_activation_failed", pluginID, sessionID })
      }
    })).then(() => undefined)
    automaticActivations.set(key, activation)
    return activation
  }

  /** 判断 Plugin 是否由宿主显式配置为可信的 Loop 入口。 */
  function isConfiguredLoopPlugin(pluginID: string): boolean {
    return options.automaticLoopPluginIDs?.includes(pluginID) ?? false
  }

  /** 按优先级串行运行当前 Session 的 Loop Hook。 */
  async function runLoopHooks(input: NexumLoopHookInput): Promise<NexumLoopHookResult | undefined> {
    await ensureAutomaticLoopPlugins(input.sessionID)
    const hooks = [...(await activeLoopHooks(input.sessionID, input.phase))]
      .sort((left, right) => (left.hook.priority ?? 0) - (right.hook.priority ?? 0))
    if (hooks.length === 0) return undefined
    return applyLoopHooks(hooks, input)
  }

  /** 读取指定 Session 在当前阶段可运行的 Hook。 */
  async function activeLoopHooks(sessionID: string, phase: NexumLoopHookInput["phase"]): Promise<readonly ActiveLoopHook[]> {
    return [...(scopes.get(sessionID)?.values() ?? [])]
      .flatMap((plugin) => plugin.loopHooks
        .filter((hook) => hook.phases.includes(phase))
        .map((hook) => ({ pluginID: plugin.pluginID, hook })))
  }

  /** 串行合并 Hook 返回的运行时补丁。 */
  async function applyLoopHooks(
    hooks: readonly ActiveLoopHook[],
    input: NexumLoopHookInput,
  ): Promise<NexumLoopHookResult> {
    let currentInput = input
    let runtimeMessages: ModelMessage[] = []
    let orchestrationPlan: NexumLoopHookResult["orchestrationPlan"]
    let modelPrompt = input.modelPrompt
    let toolRequest = input.toolRequest
    for (const active of hooks) {
      try {
        const result = await active.hook.handle(currentInput)
        if (!result) continue
        runtimeMessages = [...runtimeMessages, ...(result.runtimeMessages ?? [])]
        if (result.orchestrationPlan) {
          if (!orchestrationPlan) orchestrationPlan = result.orchestrationPlan
          else if (orchestrationPlan.planID !== result.orchestrationPlan.planID) {
            diagnostics.push({ code: "plugin_loop_hook_failed", pluginID: active.pluginID, sessionID: input.sessionID })
          }
        }
        modelPrompt = result.modelPrompt ?? modelPrompt
        toolRequest = result.toolRequest ?? toolRequest
        currentInput = {
          ...currentInput,
          ...(runtimeMessages.length > 0 ? { messages: [...(input.messages ?? []), ...runtimeMessages] } : {}),
          ...(modelPrompt ? { modelPrompt } : {}),
          ...(toolRequest ? { toolRequest } : {}),
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        diagnostics.push({ code: "plugin_loop_hook_failed", pluginID: active.pluginID, sessionID: input.sessionID, message })
        await publishPluginRuntimeEvent(options.events, input, "plugin.loop.failed", {
          pluginID: active.pluginID,
          errorCode: "plugin_loop_hook_failed",
          message,
        })
      }
    }
    return {
      ...(runtimeMessages.length > 0 ? { runtimeMessages } : {}),
      ...(orchestrationPlan ? { orchestrationPlan } : {}),
      ...(modelPrompt ? { modelPrompt } : {}),
      ...(toolRequest ? { toolRequest } : {}),
    }
  }

  async function dispatch(input: NexumPluginHookEventInput): Promise<void> {
    const plugins = [...(scopes.get(input.sessionID)?.values() ?? [])]
    const eventID = input.eventID ?? crypto.randomUUID()
    const occurredAt = input.occurredAt ?? new Date().toISOString()
    await Promise.all(plugins.flatMap((plugin) => plugin.hooks
      .filter((hook) => hook.events.includes(input.eventType))
      .map(async (hook) => {
        const event = {
          protocol: NEXUM_PLUGIN_HOOK_PROTOCOL,
          eventID,
          eventType: input.eventType,
          occurredAt,
          sessionID: input.sessionID,
          ...(input.runID ? { runID: input.runID } : {}),
          ...(input.requestId ? { requestId: input.requestId } : {}),
          ...(input.traceId ? { traceId: input.traceId } : {}),
          ...(input.workflowId ? { workflowId: input.workflowId } : {}),
          extensionContext: input.extensionContext ?? plugin.extensionContext,
          ...(input.data ? { data: input.data } : {}),
        }
        try {
          await hook.handle(event)
        } catch {
          diagnostics.push({ code: "plugin_hook_failed", pluginID: plugin.pluginID, sessionID: plugin.sessionID, eventType: input.eventType })
        }
      })))
  }

  async function mountPlugin(
    plugin: NexumApplicationPluginPackage,
    input: NexumPluginActivationInput,
  ): Promise<NexumPluginMount> {
    try {
      const entry = requireEntrypoint(await plugin.load(), input)
      const mount = await entry.mount({
        sessionID: input.sessionID,
        pluginID: input.pluginID,
        source: input.source,
        extensionContext: input.extensionContext ?? {},
        services: {
          model: options.model
            ? await options.model(input.sessionID, input.pluginID)
            : unavailablePluginModel(),
        },
      })
      return normalizeNexumPluginMount(mount)
    } catch (error) {
      if (error instanceof NexumPluginRuntimeError) throw error
      diagnostics.push({ code: "plugin_mount_failed", pluginID: input.pluginID, sessionID: input.sessionID })
      throw new NexumPluginRuntimeError(
        "plugin_mount_failed",
        `Plugin 挂载失败: ${input.pluginID}`,
        input.pluginID,
        input.sessionID,
      )
    }
  }
}

/** 返回未配置模型时的稳定失败端口，避免普通 Plugin 激活被模型配置阻断。 */
function unavailablePluginModel(): NexumPluginModelPort {
  return {
    stream: async function* () {
      throw new Error("Plugin 模型服务未配置")
    },
    complete: async () => {
      throw new Error("Plugin 模型服务未配置")
    },
  }
}

/**
 * 校验 Plugin 在 Registry 中仍可被激活。
 *
 * @param plugin - Registry 返回的包
 * @param input - 激活请求
 * @returns 无返回值；失败时抛出稳定调用错误
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
function assertPluginAvailable(
  plugin: NexumApplicationPluginPackage | undefined,
  input: NexumPluginActivationInput,
): NexumApplicationPluginPackage {
  if (!plugin) {
    throw new NexumPluginInvocationError("plugin_not_found", `Plugin 不存在: ${input.pluginID}`, input.pluginID)
  }
  if (plugin.summary.status !== "registered") {
    throw new NexumPluginInvocationError("plugin_not_ready", `Plugin 不可激活: ${input.pluginID}`, input.pluginID)
  }
  return plugin
}

/**
 * 在动态入口执行前请求 Plugin 激活权限。
 *
 * @param permission - 可选宿主权限端口
 * @param input - 激活请求
 * @returns 权限允许后的完成 Promise
 * @throws {NexumPluginInvocationError} 权限拒绝或需要审批时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
async function requestPluginPermission(
  permission: PermissionPort | undefined,
  input: NexumPluginActivationInput,
): Promise<void> {
  if (!permission) return
  const effect = await permission.evaluate({
    sessionID: input.sessionID,
    toolName: "plugin.activate",
    action: "plugin.activate",
    resource: input.pluginID,
    input: { pluginID: input.pluginID },
  })
  if (effect !== "allow") {
    throw new NexumPluginInvocationError("plugin_permission_denied", `Plugin 权限被拒绝: ${input.pluginID}`, input.pluginID)
  }
}

/**
 * 从动态模块中读取并校验默认 Plugin 入口。
 *
 * @param module - 动态导入得到的未知模块
 * @param input - 激活请求
 * @returns 经过边界校验的入口
 * @throws {NexumPluginRuntimeError} 模块没有合法 mount 函数时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
function requireEntrypoint(module: unknown, input: NexumPluginActivationInput): NexumPluginEntrypoint {
  const entry = isRecord(module) && isRecord(module.default) ? module.default : undefined
  const mount = entry?.mount
  if (typeof mount !== "function") {
    throw new NexumPluginRuntimeError(
      "plugin_mount_failed",
      `Plugin 缺少 mount: ${input.pluginID}`,
      input.pluginID,
      input.sessionID,
    )
  }
  return { mount: mount as unknown as NexumPluginEntrypoint["mount"] }
}

/**
 * 复制 active Plugin 快照，不返回宿主持有的卸载闭包。
 *
 * @param plugin - 内部 active Plugin
 * @returns 对外安全快照
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
function copyActivePlugin(plugin: ActivePlugin): NexumActivePlugin {
  return { sessionID: plugin.sessionID, pluginID: plugin.pluginID, capabilities: [...plugin.capabilities] }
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

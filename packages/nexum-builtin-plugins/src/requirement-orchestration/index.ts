import type {
  NexumPluginSource,
  NexumPluginEntrypoint,
  NexumPluginMount,
  NexumPluginMountContext,
} from "@nexum/application"
import { createNexumInProcessPluginSource } from "@nexum/application"
import {
  NEXUM_ORCHESTRATION_PLAN_SCHEMA_VERSION,
  validateNexumOrchestrationPlan,
  type NexumLoopHookInput,
  type NexumPluginManifest,
} from "@nexum/core"
import {
  REQUIREMENT_ORCHESTRATION_COMPLEXITY_SIGNALS,
  REQUIREMENT_ORCHESTRATION_PURPOSE,
  REQUIREMENT_ORCHESTRATION_REPAIR_PROMPT,
  REQUIREMENT_ORCHESTRATION_SHORT_PROMPT_THRESHOLD,
  REQUIREMENT_ORCHESTRATION_SOURCE_ID,
  REQUIREMENT_ORCHESTRATION_SYSTEM_PROMPT,
} from "./constants.ts"
import { formatRequirementOrchestrationPrompt } from "./formatter.ts"
import { requirementOrchestrationManifest } from "./manifest.ts"
import { parseRequirementOrchestrationResponse } from "./schema.ts"
import type { RequirementOrchestrationResult } from "./types.ts"

/**
 * 可直接交给 Application In-Process Plugin Source 的内置 Plugin 定义。
 */
export interface NexumBuiltinPluginDefinition {
  readonly manifest: NexumPluginManifest
  readonly load: () => Promise<unknown>
}

/**
 * 需求编排 Plugin 的默认内置定义。
 */
export const requirementOrchestrationPlugin: NexumBuiltinPluginDefinition = {
  manifest: requirementOrchestrationManifest,
  load: async () => ({ default: createRequirementOrchestrationEntrypoint() }),
}

/**
 * 创建只包含需求编排 Plugin 的进程内来源。
 */
export function createRequirementOrchestrationPluginSource(): NexumPluginSource {
  return createNexumInProcessPluginSource([requirementOrchestrationPlugin])
}

/**
 * 创建需求编排 Plugin 入口。
 *
 * @returns 可挂载到 Application Plugin Runtime 的入口
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function createRequirementOrchestrationEntrypoint(): NexumPluginEntrypoint {
  return { mount: mountRequirementOrchestration }
}

/**
 * 挂载需求编排 Loop Hook。
 *
 * @param context - 当前 Session 的宿主服务
 * @returns Loop Hook 能力和卸载函数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
async function mountRequirementOrchestration(context: NexumPluginMountContext): Promise<NexumPluginMount> {
  return {
    capabilities: ["requirement-orchestration"],
    loopHooks: [{
      id: "requirement-orchestration.loop",
      priority: 0,
      phases: ["prompt.received" as const],
      handle: async (input) => {
        const continuation = input.continuation === true || isSubagentSettlementContinuation(input)
        const text = (continuation ? originalRequirement(input) : input.text)?.trim()
        if (input.phase !== "prompt.received" || !text) return undefined
        if (continuation) return createContinuationPatch()
        if (input.orchestration?.active) return createActivePlanPatch(input.orchestration)
        const isShortPrompt = Array.from(text).length < REQUIREMENT_ORCHESTRATION_SHORT_PROMPT_THRESHOLD
        const hasComplexitySignal = REQUIREMENT_ORCHESTRATION_COMPLEXITY_SIGNALS.some((signal) => text.includes(signal))
        if (isShortPrompt && !hasComplexitySignal) return undefined
        try {
          const result = await analyzeRequirement(context, input, text)
          return createRuntimePatch(result, input)
        } catch (error) {
          if (!isOrchestrationAnalysisTimeout(error)) throw error
          return createAnalysisTimeoutPatch()
        }
      },
    }],
    unmount: async () => undefined,
  }
}

/**
 * 调用宿主模型并解析需求编排结果。
 *
 * @param context - 当前 Session 的宿主服务
 * @param input - 当前 Loop 的生命周期快照
 * @returns 已校验的需求编排结果
 * @throws {Error} 模型返回内容无法通过需求编排契约时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
async function analyzeRequirement(context: NexumPluginMountContext, input: NexumLoopHookInput, text = input.text ?? ""): Promise<RequirementOrchestrationResult> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  input.signal?.addEventListener("abort", abort, { once: true })
  let responseText = ""
  let reasoningText = ""
  let streamedText = false
  try {
    for await (const chunk of context.services.model.stream({
      purpose: REQUIREMENT_ORCHESTRATION_PURPOSE,
      messages: [
        { role: "system", content: REQUIREMENT_ORCHESTRATION_SYSTEM_PROMPT },
        { role: "user", content: text },
      ],
      ...(input.runID ? { runID: input.runID } : {}),
      ...(input.executionID ? { executionID: input.executionID } : {}),
      signal: controller.signal,
    })) {
      if (chunk.type === "reasoning") {
        reasoningText += chunk.content
        continue
      }
      if (chunk.type !== "text") continue
      streamedText = true
      responseText += chunk.content
      try {
        const result = parseRequirementOrchestrationResponse(responseText)
        controller.abort()
        return result
      } catch {
        continue
      }
    }
    if (streamedText) {
      try {
        return parseRequirementOrchestrationResponse(responseText)
      } catch {
        // The analyzer gets one bounded repair attempt before the host isolates it.
      }
    }
    if (reasoningText) {
      try {
        return parseRequirementOrchestrationResponse(reasoningText)
      } catch {
        // Some providers place structured output in the reasoning channel. Only accept it after the stream completes.
      }
    }
    const response = await context.services.model.complete({
      purpose: REQUIREMENT_ORCHESTRATION_PURPOSE,
      messages: [
        { role: "system", content: REQUIREMENT_ORCHESTRATION_SYSTEM_PROMPT },
        { role: "user", content: text },
        { role: "user", content: REQUIREMENT_ORCHESTRATION_REPAIR_PROMPT },
      ],
      ...(input.runID ? { runID: input.runID } : {}),
      ...(input.executionID ? { executionID: input.executionID } : {}),
      signal: controller.signal,
    })
    return parseRequirementOrchestrationResponse(response.text)
  } finally {
    input.signal?.removeEventListener("abort", abort)
    controller.abort()
  }
}

/**
 * 将复杂需求分析结果转换成 Loop 临时上下文。
 *
 * @param result - 已校验的需求编排结果
 * @param input - 当前 Loop 的执行身份
 * @returns 要注入当前 Loop 的临时运行时消息和结构化计划
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */
function createRuntimePatch(result: RequirementOrchestrationResult, input: NexumLoopHookInput) {
  if (!result.shouldDecompose) return undefined
  const orchestrationPlan = createOrchestrationPlan(result, input)
  return {
    runtimeMessages: [{
      role: "system" as const,
      sourceID: REQUIREMENT_ORCHESTRATION_SOURCE_ID,
      content: formatRequirementOrchestrationPrompt(result),
    }],
    ...(orchestrationPlan ? { orchestrationPlan } : {}),
  }
}

/**
 * 创建子任务结算后的确定性续跑提示，不再次调用需求分析模型。
 *
 * @returns 续跑所需的临时系统消息
 * @author lvdaxianer@yeah.net
 * @date 2026-12-21
 */
function createContinuationPatch() {
  return {
    runtimeMessages: [{
      role: "system" as const,
      sourceID: REQUIREMENT_ORCHESTRATION_SOURCE_ID,
      content: "这是 Runtime 自动唤醒的子任务结算续跑，不是新的用户需求：读取已有的持久化计划、子任务状态和工作区证据，只继续调度尚未完成的任务。没有提交、没有交付物或验收证据时，一律视为未完成；不能回复无需拆解，不能在全部委派完成前结束目标，也不能等待用户再次发送。",
    }],
  }
}

function createAnalysisTimeoutPatch() {
  return {
    runtimeMessages: [{
      role: "system" as const,
      sourceID: REQUIREMENT_ORCHESTRATION_SOURCE_ID,
      content: "需求编排已超时，Runtime 已将控制权交回主 Coding Loop。不要结束目标或等待用户再次发送；请立即根据原始需求使用 subagent 工具拆解可并行的子任务，并持续核对结算结果，直到原始目的完成。",
    }],
  }
}

function isOrchestrationAnalysisTimeout(error: unknown): boolean {
  return error instanceof Error && (error.message === "Plugin 模型调用超时" || error.message === "Plugin 模型调用总时限")
}

/**
 * 创建已有计划的进度提示，阻止中途输入重新生成并发计划。
 *
 * @param orchestration - Runtime 提供的持久化编排摘要
 * @returns 当前计划的临时系统消息
 * @author lvdaxianer@yeah.net
 * @date 2026-12-21
 */
function createActivePlanPatch(orchestration: NonNullable<NexumLoopHookInput["orchestration"]>) {
  return {
    runtimeMessages: [{
      role: "system" as const,
      sourceID: REQUIREMENT_ORCHESTRATION_SOURCE_ID,
      content: `当前已有持久化编排计划 ${orchestration.planID}，状态为 ${orchestration.state}，已完成 ${orchestration.completedDelegations}/${orchestration.totalDelegations}。不要重新拆解或创建第二份计划；将本次输入作为对当前目标的补充，继续等待并推进原计划。`,
    }],
  }
}

function createOrchestrationPlan(result: RequirementOrchestrationResult, input: NexumLoopHookInput) {
  if (!input.executionID) throw new Error("复杂需求缺少 executionID")
  return validateNexumOrchestrationPlan({
    schemaVersion: NEXUM_ORCHESTRATION_PLAN_SCHEMA_VERSION,
    planID: `plan:${encodeURIComponent(JSON.stringify([input.sessionID, input.executionID]))}`,
    parentExecution: { sessionID: input.sessionID, executionID: input.executionID },
    strategy: result.delegationStrategy,
    worktreePolicy: "isolated",
    state: "proposed",
    tasks: result.tasks,
    delegations: result.delegations.map((delegation) => ({ ...delegation, state: "queued" })),
  })
}

function isSubagentSettlementContinuation(input: NexumLoopHookInput): boolean {
  const message = input.messages?.at(-1)
  return input.phase === "prompt.received" && message?.role === "user" && message.source === "runtime" && message.sourceID?.startsWith("runtime:subagent-settlement:") === true
}

function originalRequirement(input: NexumLoopHookInput): string | undefined {
  return input.messages?.find((message) => message.role === "user" && message.source !== "runtime")?.content
}

export { formatRequirementOrchestrationPrompt, parseRequirementOrchestrationResponse, parseRequirementOrchestrationResult } from "./schema.ts"
export { requirementOrchestrationManifest } from "./manifest.ts"
export type {
  RequirementDelegation,
  RequirementDelegationStrategy,
  RequirementOrchestrationResult,
  RequirementTask,
  RequirementTaskPriority,
} from "./types.ts"

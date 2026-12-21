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
        const continuation = isSubagentSettlementContinuation(input)
        const text = (continuation ? originalRequirement(input) : input.text)?.trim()
        if (input.phase !== "prompt.received" || !text) return undefined
        const isShortPrompt = Array.from(text).length < REQUIREMENT_ORCHESTRATION_SHORT_PROMPT_THRESHOLD
        const hasComplexitySignal = REQUIREMENT_ORCHESTRATION_COMPLEXITY_SIGNALS.some((signal) => text.includes(signal))
        if (isShortPrompt && !hasComplexitySignal) return undefined
        const result = await analyzeRequirement(context, input, text)
        return createRuntimePatch(result, input, continuation)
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
  const response = await context.services.model.complete({
    purpose: REQUIREMENT_ORCHESTRATION_PURPOSE,
    messages: [
      { role: "system", content: REQUIREMENT_ORCHESTRATION_SYSTEM_PROMPT },
      { role: "user", content: text },
    ],
    ...(input.runID ? { runID: input.runID } : {}),
    ...(input.executionID ? { executionID: input.executionID } : {}),
    ...(input.signal ? { signal: input.signal } : {}),
  })
  return parseRequirementOrchestrationResponse(response.text)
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
function createRuntimePatch(result: RequirementOrchestrationResult, input: NexumLoopHookInput, continuation: boolean) {
  if (!result.shouldDecompose) return undefined
  const orchestrationPlan = continuation
    ? undefined
    : createOrchestrationPlan(result, input)
  return {
    runtimeMessages: [{
      role: "system" as const,
      sourceID: REQUIREMENT_ORCHESTRATION_SOURCE_ID,
      content: formatRequirementOrchestrationPrompt(result, continuation),
    }],
    ...(orchestrationPlan ? { orchestrationPlan } : {}),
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

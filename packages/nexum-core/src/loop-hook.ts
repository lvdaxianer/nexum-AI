/**
 * Coding Loop 生命周期 Hook 的协议中立端口。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-15
 */

import type {
  ModelChunk,
  ModelMessage,
  ModelPrompt,
  ToolRequest,
  ToolResult,
} from "./index.js"
import type { NexumOrchestrationExecutionState, NexumOrchestrationPlan } from "./orchestration-plan.js"

/** Coding Loop 可以暴露给扩展的安全生命周期边界。 */
export type NexumLoopHookPhase =
  | "prompt.received"
  | "prompt.prepared"
  | "before.model"
  | "after.model"
  | "before.tool"
  | "after.tool"
  | "before.compaction"
  | "before.continue"
  | "before.terminal"

/** 当前 Session 关联的持久化编排快照摘要。 */
export interface NexumLoopHookOrchestrationContext {
  readonly active: boolean
  readonly planID: string
  readonly state: NexumOrchestrationExecutionState
  readonly completedDelegations: number
  readonly totalDelegations: number
}

/** Loop Hook 收到的当前生命周期快照。 */
export interface NexumLoopHookInput {
  readonly phase: NexumLoopHookPhase
  readonly sessionID: string
  readonly runID?: string
  readonly executionID?: string
  /** 当前 Loop 是否由 Runtime 续跑，而不是新的用户 Prompt 触发。 */
  readonly continuation?: boolean
  /** 当前阶段的触发原因，例如 compaction、tool-result 或 output-continuation。 */
  readonly reason?: string
  readonly text?: string
  readonly messages?: readonly ModelMessage[]
  readonly modelPrompt?: ModelPrompt
  readonly modelChunk?: ModelChunk
  readonly toolRequest?: ToolRequest
  readonly toolResult?: ToolResult
  readonly signal?: AbortSignal
  readonly orchestration?: NexumLoopHookOrchestrationContext
}

/** Loop Hook 可以返回的非持久化运行时补丁。 */
export interface NexumLoopHookResult {
  readonly runtimeMessages?: readonly ModelMessage[]
  readonly orchestrationPlan?: NexumOrchestrationPlan
  readonly modelPrompt?: ModelPrompt
  readonly toolRequest?: ToolRequest
}

/** Coding Loop 使用的生命周期 Hook 端口。 */
export interface NexumLoopHookPort {
  readonly run: (input: NexumLoopHookInput) => Promise<NexumLoopHookResult | undefined>
}

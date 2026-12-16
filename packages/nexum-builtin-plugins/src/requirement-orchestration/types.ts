/**
 * 需求编排 Plugin 的结构化结果类型。
 */

/**
 * 需求编排结果中的任务优先级。
 */
export type RequirementTaskPriority = "low" | "medium" | "high" | "critical"

/**
 * 需求编排结果中的单个任务。
 */
export interface RequirementTask {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly dependsOn: readonly string[]
  readonly parallelizable: boolean
  readonly inputs: readonly string[]
  readonly outputs: readonly string[]
  readonly acceptanceCriteria: readonly string[]
  readonly priority: RequirementTaskPriority
}

/**
 * 需求编排结果中的 SubAgent 委派策略。
 */
export type RequirementDelegationStrategy = "single" | "parallel-by-domain" | "sequential" | "hybrid"

/**
 * 需求编排结果中的单个 SubAgent 委派定义。
 */
export interface RequirementDelegation {
  readonly id: string
  readonly name: string
  readonly mission: string
  readonly taskIDs: readonly string[]
  readonly scope: readonly string[]
  readonly dependsOn: readonly string[]
  readonly deliverables: readonly string[]
  readonly acceptanceCriteria: readonly string[]
}

/**
 * 需求编排模型返回的稳定结果。
 */
export interface RequirementOrchestrationResult {
  readonly version: "1"
  readonly shouldDecompose: boolean
  readonly complexity: "low" | "medium" | "high"
  readonly summary: string
  readonly goals: readonly string[]
  readonly constraints: readonly string[]
  readonly assumptions: readonly string[]
  readonly deliverables: readonly string[]
  readonly tasks: readonly RequirementTask[]
  readonly risks: readonly string[]
  readonly missingInformation: readonly string[]
  readonly executionPrompt: string
  readonly delegationStrategy: RequirementDelegationStrategy
  readonly delegations: readonly RequirementDelegation[]
}

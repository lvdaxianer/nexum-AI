export const NEXUM_GOAL_CRITERION_SOURCES = ["explicit", "plan", "planner", "system"] as const
export type NexumGoalCriterionSource = (typeof NEXUM_GOAL_CRITERION_SOURCES)[number]

export const NEXUM_GOAL_CRITERION_STATUSES = ["pending", "passed", "failed"] as const
export type NexumGoalCriterionStatus = (typeof NEXUM_GOAL_CRITERION_STATUSES)[number]

export interface NexumGoalCriterion {
  readonly id: string
  readonly text: string
  readonly source: NexumGoalCriterionSource
  readonly status: NexumGoalCriterionStatus
}

export interface NexumGoalVerificationObservation {
  readonly status: "passed" | "incomplete" | "failed"
  readonly summary: string
  readonly evidence: readonly string[]
  readonly recoverable?: boolean
}

export interface NexumGoalObservation {
  readonly fingerprint: string
  readonly cancelled: boolean
  readonly pendingOrchestration: boolean
  readonly activeChildren: number
  readonly verification: NexumGoalVerificationObservation
  readonly unrecoverableFailure?: string
}

export interface NexumGoalSupervisorInput {
  readonly goalRunID: string
  readonly criteria: readonly NexumGoalCriterion[]
  readonly observation: NexumGoalObservation
  readonly previousFingerprint: string
  readonly noProgressCount: number
  readonly maxNoProgressCount?: number
}

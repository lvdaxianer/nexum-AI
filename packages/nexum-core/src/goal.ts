export const NEXUM_GOAL_STATUSES = ["created", "active", "paused", "blocked", "completed", "failed", "cancelled"] as const
export type NexumGoalStatus = (typeof NEXUM_GOAL_STATUSES)[number]

export type NexumGoalVerification = {
  readonly status: "pending" | "passed" | "failed"
  readonly summary: string
  readonly evidence?: readonly string[]
  readonly verifiedAt: string
}

export interface NexumGoal {
  readonly goalID: string
  readonly sessionID: string
  readonly objective: string
  readonly successCriteria: readonly string[]
  readonly status: NexumGoalStatus
  readonly progress?: string
  readonly executionID?: string
  readonly createdAt: string
  readonly updatedAt: string
  readonly startedAt?: string
  readonly completedAt?: string
  readonly verification?: NexumGoalVerification
  readonly failureCode?: string
}

export type NexumGoalCreateInput = {
  readonly sessionID: string
  readonly objective: string
  readonly successCriteria: readonly string[]
}

export interface NexumGoalStore {
  readonly create: (input: NexumGoalCreateInput) => Promise<NexumGoal>
  readonly get: (goalID: string) => Promise<NexumGoal | undefined>
  readonly list: (sessionID: string) => Promise<readonly NexumGoal[]>
  readonly update: (goalID: string, goal: NexumGoal) => Promise<NexumGoal>
  readonly deleteSession: (sessionID: string) => Promise<void>
}

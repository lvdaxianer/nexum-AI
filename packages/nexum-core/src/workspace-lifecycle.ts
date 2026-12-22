export const NEXUM_WORK_ITEM_KINDS = ["todo", "issue"] as const
export type NexumWorkItemKind = (typeof NEXUM_WORK_ITEM_KINDS)[number]

export const NEXUM_WORK_ITEM_STATUSES = ["backlog", "ready", "in_progress", "blocked", "review", "completed", "cancelled"] as const
export type NexumWorkItemStatus = (typeof NEXUM_WORK_ITEM_STATUSES)[number]

export const NEXUM_MISSION_STATUSES = ["pending", "ready", "running", "review", "completed", "failed", "cancelled", "blocked"] as const
export type NexumMissionStatus = (typeof NEXUM_MISSION_STATUSES)[number]

export const NEXUM_EXECUTION_ATTEMPT_STATUSES = ["requested", "provisioning", "running", "completed", "failed", "cancelled", "conflicted", "recovery_waiting"] as const
export type NexumExecutionAttemptStatus = (typeof NEXUM_EXECUTION_ATTEMPT_STATUSES)[number]

export const NEXUM_WORKSPACE_BACKENDS = ["git", "filesystem"] as const
export type NexumWorkspaceBackend = (typeof NEXUM_WORKSPACE_BACKENDS)[number]

export const NEXUM_WORKSPACE_STATUSES = [
  "requested",
  "provisioning",
  "ready",
  "active",
  "task_completed",
  "awaiting_review",
  "integration_pending",
  "integrated",
  "cleanup_pending",
  "cleaned",
  "failed",
  "conflicted",
  "cancelled",
  "orphaned",
] as const
export type NexumWorkspaceStatus = (typeof NEXUM_WORKSPACE_STATUSES)[number]

export const NEXUM_WORKSPACE_CLEANUP_STATUSES = ["active", "blocked", "cleaned", "failed"] as const
export type NexumWorkspaceCleanupStatus = (typeof NEXUM_WORKSPACE_CLEANUP_STATUSES)[number]

export type NexumProviderRef = {
  readonly provider: string
  readonly repository?: string
  readonly externalID: string
  readonly url?: string
}

export type NexumWorkItem = {
  readonly workItemID: string
  readonly requestID?: string
  readonly kind: NexumWorkItemKind
  readonly title: string
  readonly description?: string
  readonly providerRef?: NexumProviderRef
  readonly status: NexumWorkItemStatus
  readonly createdAt: string
  readonly updatedAt: string
}

export type NexumMission = {
  readonly missionID: string
  readonly requestID?: string
  readonly workItemID: string
  readonly objective: string
  readonly status: NexumMissionStatus
  readonly createdAt: string
  readonly updatedAt: string
}

export type NexumExecutionAttempt = {
  readonly attemptID: string
  readonly requestID?: string
  readonly missionID: string
  readonly workspaceID?: string
  readonly sessionID?: string
  readonly status: NexumExecutionAttemptStatus
  readonly createdAt: string
  readonly updatedAt: string
  readonly failureCode?: string
}

export type NexumWorkspace = {
  readonly workspaceID: string
  readonly requestID?: string
  readonly backend: NexumWorkspaceBackend
  readonly path: string
  readonly workItemID: string
  readonly missionID: string
  readonly attemptID: string
  readonly sessionID?: string
  readonly baselineRevision?: string
  readonly branch?: string
  readonly status: NexumWorkspaceStatus
  readonly cleanupStatus: NexumWorkspaceCleanupStatus
  readonly integrationRevision?: string
  readonly failureCode?: string
  readonly createdAt: string
  readonly updatedAt: string
}

export class NexumWorkspaceLifecycleError extends Error {
  constructor(
    readonly code: "workspace_invalid_transition",
    readonly from: NexumWorkspaceStatus,
    readonly to: NexumWorkspaceStatus,
  ) {
    super(`${code}: workspace 状态不能从 ${from} 变更为 ${to}`)
    this.name = "NexumWorkspaceLifecycleError"
  }
}

export function transitionNexumWorkspaceStatus(from: NexumWorkspaceStatus, to: NexumWorkspaceStatus): boolean {
  if (from === to) return true
  if (NEXUM_WORKSPACE_TRANSITIONS[from].includes(to)) return true
  throw new NexumWorkspaceLifecycleError("workspace_invalid_transition", from, to)
}

const NEXUM_WORKSPACE_TRANSITIONS: Record<NexumWorkspaceStatus, readonly NexumWorkspaceStatus[]> = {
  requested: ["provisioning", "failed", "cancelled", "orphaned"],
  provisioning: ["ready", "failed", "cancelled", "orphaned"],
  ready: ["active", "cleanup_pending", "failed", "cancelled", "orphaned"],
  active: ["task_completed", "failed", "cancelled", "orphaned"],
  task_completed: ["awaiting_review", "cleanup_pending", "failed"],
  awaiting_review: ["integration_pending", "cleanup_pending", "failed", "conflicted"],
  integration_pending: ["integrated", "conflicted", "failed"],
  integrated: ["cleanup_pending", "failed"],
  cleanup_pending: ["cleaned", "failed"],
  cleaned: [],
  failed: ["provisioning", "active", "integration_pending", "cleanup_pending", "orphaned"],
  conflicted: ["integration_pending", "cleanup_pending", "failed"],
  cancelled: ["cleanup_pending", "cleaned"],
  orphaned: ["provisioning", "cleanup_pending", "cleaned"],
}

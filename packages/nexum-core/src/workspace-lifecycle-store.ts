import type {
  NexumExecutionAttempt,
  NexumMission,
  NexumWorkItem,
  NexumWorkspace,
} from "./workspace-lifecycle.js"

export type NexumWorkItemCreateInput = {
  readonly kind: NexumWorkItem["kind"]
  readonly title: string
  readonly description?: string
  readonly providerRef?: NexumWorkItem["providerRef"]
  readonly requestID?: string
}

export type NexumMissionCreateInput = {
  readonly workItemID: string
  readonly objective: string
  readonly requestID?: string
}

export type NexumExecutionAttemptCreateInput = {
  readonly missionID: string
  readonly workspaceID?: string
  readonly sessionID?: string
  readonly requestID?: string
}

export type NexumWorkspaceCreateInput = {
  readonly backend: NexumWorkspace["backend"]
  readonly path: string
  readonly workItemID: string
  readonly missionID: string
  readonly attemptID: string
  readonly sessionID?: string
  readonly baselineRevision?: string
  readonly branch?: string
  readonly requestID?: string
}

export type NexumWorkItemUpdateInput = Partial<Pick<NexumWorkItem, "kind" | "title" | "description" | "providerRef" | "status">>
export type NexumMissionUpdateInput = Partial<Pick<NexumMission, "objective" | "status">>
export type NexumExecutionAttemptUpdateInput = Partial<Pick<NexumExecutionAttempt, "workspaceID" | "sessionID" | "status" | "failureCode">>
export type NexumWorkspaceUpdateInput = Partial<
  Pick<NexumWorkspace, "backend" | "path" | "sessionID" | "baselineRevision" | "branch" | "status" | "cleanupStatus" | "integrationRevision" | "failureCode">
>

export type NexumWorkspaceLifecycleStoreErrorCode = "not_found" | "idempotency_conflict"

export class NexumWorkspaceLifecycleStoreError extends Error {
  constructor(
    readonly code: NexumWorkspaceLifecycleStoreErrorCode,
    readonly resource: "workItem" | "mission" | "attempt" | "workspace",
    readonly resourceID: string,
  ) {
    super(`${code}: ${resource} ${resourceID}`)
    this.name = "NexumWorkspaceLifecycleStoreError"
  }
}

export interface NexumWorkItemStore {
  readonly create: (input: NexumWorkItemCreateInput) => Promise<NexumWorkItem>
  readonly get: (workItemID: string) => Promise<NexumWorkItem | undefined>
  readonly getByRequestID: (requestID: string) => Promise<NexumWorkItem | undefined>
  readonly list: () => Promise<readonly NexumWorkItem[]>
  readonly update: (workItemID: string, input: NexumWorkItemUpdateInput) => Promise<NexumWorkItem>
}

export interface NexumMissionStore {
  readonly create: (input: NexumMissionCreateInput) => Promise<NexumMission>
  readonly get: (missionID: string) => Promise<NexumMission | undefined>
  readonly getByRequestID: (requestID: string) => Promise<NexumMission | undefined>
  readonly list: (workItemID?: string) => Promise<readonly NexumMission[]>
  readonly update: (missionID: string, input: NexumMissionUpdateInput) => Promise<NexumMission>
}

export interface NexumExecutionAttemptStore {
  readonly create: (input: NexumExecutionAttemptCreateInput) => Promise<NexumExecutionAttempt>
  readonly get: (attemptID: string) => Promise<NexumExecutionAttempt | undefined>
  readonly getByRequestID: (requestID: string) => Promise<NexumExecutionAttempt | undefined>
  readonly list: (missionID?: string) => Promise<readonly NexumExecutionAttempt[]>
  readonly update: (attemptID: string, input: NexumExecutionAttemptUpdateInput) => Promise<NexumExecutionAttempt>
}

export interface NexumWorkspaceStore {
  readonly create: (input: NexumWorkspaceCreateInput) => Promise<NexumWorkspace>
  readonly get: (workspaceID: string) => Promise<NexumWorkspace | undefined>
  readonly getByRequestID: (requestID: string) => Promise<NexumWorkspace | undefined>
  readonly list: (attemptID?: string) => Promise<readonly NexumWorkspace[]>
  readonly update: (workspaceID: string, input: NexumWorkspaceUpdateInput) => Promise<NexumWorkspace>
}

export type NexumWorkspaceLifecycleSnapshot = {
  readonly workItems: readonly NexumWorkItem[]
  readonly missions: readonly NexumMission[]
  readonly attempts: readonly NexumExecutionAttempt[]
  readonly workspaces: readonly NexumWorkspace[]
}

export type NexumWorkspaceLifecycleStores = {
  readonly workItems: NexumWorkItemStore
  readonly missions: NexumMissionStore
  readonly attempts: NexumExecutionAttemptStore
  readonly workspaces: NexumWorkspaceStore
  readonly snapshot: () => Promise<NexumWorkspaceLifecycleSnapshot>
}

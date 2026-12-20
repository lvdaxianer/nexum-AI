import {
  NexumWorkspaceLifecycleStoreError,
  type NexumWorkspace,
  type NexumWorkspaceLifecycleStores,
  transitionNexumWorkspaceStatus,
} from "@nexum/core"

export type NexumWorkspaceLifecycleEvent = {
  readonly type: string
  readonly sessionID?: string
  readonly data: Record<string, unknown>
}

export type NexumWorkspaceLifecycleServiceOptions = {
  readonly stores: NexumWorkspaceLifecycleStores
  readonly publish?: (event: NexumWorkspaceLifecycleEvent) => Promise<void>
}

export type NexumTodoCreateInput = {
  readonly title: string
  readonly description?: string
  readonly providerRef?: {
    readonly provider: string
    readonly repository?: string
    readonly externalID: string
    readonly url?: string
  }
  readonly sessionID?: string
  readonly requestID?: string
}

export type NexumTodoCreation = Awaited<ReturnType<NexumWorkspaceLifecycleService["createTodo"]>>

export type NexumWorkspaceRequestInput = {
  readonly attemptID: string
  readonly backend: NexumWorkspace["backend"]
  readonly path: string
  readonly sessionID?: string
  readonly baselineRevision?: string
  readonly branch?: string
  readonly requestID?: string
}

export type NexumWorkspaceLifecycleService = {
  readonly createTodo: (input: NexumTodoCreateInput) => Promise<{
    readonly workItem: Awaited<ReturnType<NexumWorkspaceLifecycleStores["workItems"]["create"]>>
    readonly mission: Awaited<ReturnType<NexumWorkspaceLifecycleStores["missions"]["create"]>>
    readonly attempt: Awaited<ReturnType<NexumWorkspaceLifecycleStores["attempts"]["create"]>>
  }>
  readonly requestWorkspace: (input: NexumWorkspaceRequestInput) => Promise<NexumWorkspace>
  readonly provisionWorkspace: (workspaceID: string, input?: Pick<NexumWorkspace, "baselineRevision" | "branch">) => Promise<NexumWorkspace>
  readonly startWorkspace: (workspaceID: string) => Promise<NexumWorkspace>
  readonly completeTask: (workspaceID: string) => Promise<NexumWorkspace>
  readonly requestIntegration: (workspaceID: string) => Promise<NexumWorkspace>
  readonly completeIntegration: (workspaceID: string, integrationRevision?: string) => Promise<NexumWorkspace>
  readonly markIntegrationConflict: (workspaceID: string, failureCode?: string) => Promise<NexumWorkspace>
  readonly requestCleanup: (workspaceID: string) => Promise<NexumWorkspace>
  readonly completeCleanup: (workspaceID: string) => Promise<NexumWorkspace>
}

export function createNexumWorkspaceLifecycleService(options: NexumWorkspaceLifecycleServiceOptions): NexumWorkspaceLifecycleService {
  return {
    async createTodo(input) {
      if (input.requestID) {
        const existingWorkItem = await options.stores.workItems.getByRequestID(input.requestID)
        const existingMission = await options.stores.missions.getByRequestID(`${input.requestID}:mission`)
        const existingAttempt = await options.stores.attempts.getByRequestID(`${input.requestID}:attempt`)
        if (existingWorkItem && existingMission && existingAttempt) return { workItem: existingWorkItem, mission: existingMission, attempt: existingAttempt }
      }
      const workItem = await options.stores.workItems.create({
        kind: "todo",
        title: input.title,
        ...(input.description ? { description: input.description } : {}),
        ...(input.providerRef ? { providerRef: input.providerRef } : {}),
        ...(input.requestID ? { requestID: input.requestID } : {}),
      })
      const mission = await options.stores.missions.create({
        workItemID: workItem.workItemID,
        objective: input.title,
        ...(input.requestID ? { requestID: `${input.requestID}:mission` } : {}),
      })
      const attempt = await options.stores.attempts.create({
        missionID: mission.missionID,
        sessionID: input.sessionID,
        ...(input.requestID ? { requestID: `${input.requestID}:attempt` } : {}),
      })
      await publish(options, "work-item.created", input.sessionID, {
        workItemID: workItem.workItemID,
        kind: workItem.kind,
        status: workItem.status,
        title: workItem.title,
      })
      await publish(options, "mission.created", input.sessionID, {
        workItemID: workItem.workItemID,
        missionID: mission.missionID,
        attemptID: attempt.attemptID,
        status: mission.status,
        objective: mission.objective,
      })
      return { workItem, mission, attempt }
    },
    async requestWorkspace(input) {
      const attempt = await requireAttempt(options.stores, input.attemptID)
      const mission = await requireMission(options.stores, attempt.missionID)
      const workspace = await options.stores.workspaces.create({
        backend: input.backend,
        path: input.path,
        workItemID: mission.workItemID,
        missionID: mission.missionID,
        attemptID: attempt.attemptID,
        ...(input.sessionID ? { sessionID: input.sessionID } : {}),
        ...(input.baselineRevision ? { baselineRevision: input.baselineRevision } : {}),
        ...(input.branch ? { branch: input.branch } : {}),
        ...(input.requestID ? { requestID: input.requestID } : {}),
      })
      await options.stores.attempts.update(attempt.attemptID, { workspaceID: workspace.workspaceID })
      await publishWorkspace(options, "workspace.requested", workspace)
      return workspace
    },
    async provisionWorkspace(workspaceID, input = {}) {
      const provisioning = await transitionWorkspace(options, workspaceID, "provisioning", input, "workspace.provisioning")
      return transitionWorkspace(options, provisioning.workspaceID, "ready", {}, "workspace.ready")
    },
    async startWorkspace(workspaceID) {
      const workspace = await requireWorkspace(options.stores, workspaceID)
      const mission = await requireMission(options.stores, workspace.missionID)
      await options.stores.workItems.update(mission.workItemID, { status: "in_progress" })
      await options.stores.missions.update(mission.missionID, { status: "running" })
      await options.stores.attempts.update(workspace.attemptID, { status: "running" })
      const active = await transitionWorkspace(options, workspaceID, "active", {}, "workspace.started")
      await publish(options, "work-item.status.changed", active.sessionID, {
        workItemID: active.workItemID,
        kind: "todo",
        status: "in_progress",
      })
      await publish(options, "mission.started", active.sessionID, {
        workItemID: active.workItemID,
        missionID: active.missionID,
        attemptID: active.attemptID,
        status: "running",
      })
      return active
    },
    async completeTask(workspaceID) {
      const workspace = await transitionWorkspace(options, workspaceID, "task_completed", {}, "workspace.task.completed")
      const mission = await requireMission(options.stores, workspace.missionID)
      await options.stores.workItems.update(workspace.workItemID, { status: "review" })
      await options.stores.missions.update(mission.missionID, { status: "review" })
      await options.stores.attempts.update(workspace.attemptID, { status: "completed" })
      const review = await transitionWorkspace(options, workspaceID, "awaiting_review", {}, "workspace.review.requested")
      await publish(options, "work-item.status.changed", review.sessionID, {
        workItemID: review.workItemID,
        kind: "todo",
        status: "review",
      })
      return review
    },
    async requestIntegration(workspaceID) {
      return transitionWorkspace(options, workspaceID, "integration_pending", {}, "workspace.integration.requested")
    },
    async completeIntegration(workspaceID, integrationRevision) {
      const workspace = await transitionWorkspace(
        options,
        workspaceID,
        "integrated",
        integrationRevision ? { integrationRevision } : {},
        "workspace.integration.completed",
      )
      await options.stores.workItems.update(workspace.workItemID, { status: "completed" })
      await options.stores.missions.update(workspace.missionID, { status: "completed" })
      await publish(options, "work-item.status.changed", workspace.sessionID, {
        workItemID: workspace.workItemID,
        kind: "todo",
        status: "completed",
      })
      await publish(options, "mission.completed", workspace.sessionID, {
        workItemID: workspace.workItemID,
        missionID: workspace.missionID,
        attemptID: workspace.attemptID,
        status: "completed",
      })
      return workspace
    },
    async markIntegrationConflict(workspaceID, failureCode = "workspace_conflict") {
      const workspace = await transitionWorkspace(options, workspaceID, "conflicted", { failureCode }, "workspace.integration.conflicted")
      await options.stores.attempts.update(workspace.attemptID, { status: "conflicted", failureCode })
      await options.stores.missions.update(workspace.missionID, { status: "blocked" })
      return workspace
    },
    async requestCleanup(workspaceID) {
      return transitionWorkspace(options, workspaceID, "cleanup_pending", {}, "workspace.cleanup.requested")
    },
    async completeCleanup(workspaceID) {
      const workspace = await transitionWorkspace(options, workspaceID, "cleaned", { cleanupStatus: "cleaned" }, "workspace.cleaned")
      return workspace
    },
  }
}

async function transitionWorkspace(
  options: NexumWorkspaceLifecycleServiceOptions,
  workspaceID: string,
  status: NexumWorkspace["status"],
  input: Partial<Pick<NexumWorkspace, "baselineRevision" | "branch" | "integrationRevision" | "failureCode" | "cleanupStatus">>,
  eventType: string,
): Promise<NexumWorkspace> {
  const workspace = await requireWorkspace(options.stores, workspaceID)
  transitionNexumWorkspaceStatus(workspace.status, status)
  const updated = await options.stores.workspaces.update(workspaceID, { ...input, status })
  await publishWorkspace(options, eventType, updated)
  return updated
}

async function publishWorkspace(options: NexumWorkspaceLifecycleServiceOptions, type: string, workspace: NexumWorkspace): Promise<void> {
  await publish(options, type, workspace.sessionID, {
    workItemID: workspace.workItemID,
    missionID: workspace.missionID,
    attemptID: workspace.attemptID,
    workspaceID: workspace.workspaceID,
    sessionID: workspace.sessionID,
    backend: workspace.backend,
    status: workspace.status,
    path: workspace.path,
    branch: workspace.branch,
    baselineRevision: workspace.baselineRevision,
    integrationRevision: workspace.integrationRevision,
    failureCode: workspace.failureCode,
  })
}

async function publish(options: NexumWorkspaceLifecycleServiceOptions, type: string, sessionID: string | undefined, data: Record<string, unknown>): Promise<void> {
  if (!options.publish) return
  await options.publish({ type, ...(sessionID ? { sessionID } : {}), data })
}

async function requireWorkspace(stores: NexumWorkspaceLifecycleStores, workspaceID: string): Promise<NexumWorkspace> {
  const workspace = await stores.workspaces.get(workspaceID)
  if (workspace) return workspace
  throw new NexumWorkspaceLifecycleStoreError("not_found", "workspace", workspaceID)
}

async function requireAttempt(stores: NexumWorkspaceLifecycleStores, attemptID: string) {
  const attempt = await stores.attempts.get(attemptID)
  if (attempt) return attempt
  throw new Error(`attempt_not_found: ${attemptID}`)
}

async function requireMission(stores: NexumWorkspaceLifecycleStores, missionID: string) {
  const mission = await stores.missions.get(missionID)
  if (mission) return mission
  throw new Error(`mission_not_found: ${missionID}`)
}

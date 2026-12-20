import { randomUUID } from "node:crypto"
import { NexumWorkspaceLifecycleStoreError } from "@nexum/core"
import type {
  NexumExecutionAttempt,
  NexumExecutionAttemptCreateInput,
  NexumExecutionAttemptStore,
  NexumExecutionAttemptUpdateInput,
  NexumMission,
  NexumMissionCreateInput,
  NexumMissionStore,
  NexumMissionUpdateInput,
  NexumWorkItem,
  NexumWorkItemCreateInput,
  NexumWorkItemStore,
  NexumWorkItemUpdateInput,
  NexumWorkspace,
  NexumWorkspaceCreateInput,
  NexumWorkspaceLifecycleSnapshot,
  NexumWorkspaceLifecycleStores,
  NexumWorkspaceStore,
  NexumWorkspaceUpdateInput,
} from "@nexum/core"

type LifecycleEntity = { readonly requestID?: string; readonly createdAt: string; readonly updatedAt: string }
type RequestInput = { readonly requestID?: string }

export function createInMemoryWorkspaceLifecycleStores(options: { readonly snapshot?: NexumWorkspaceLifecycleSnapshot } = {}): NexumWorkspaceLifecycleStores {
  const workItems = createEntityStore<NexumWorkItem, NexumWorkItemCreateInput, NexumWorkItemUpdateInput>({
    resource: "workItem",
    initial: options.snapshot?.workItems,
    id: (record) => record.workItemID,
    create: (input, now) => ({
      workItemID: randomUUID(),
      kind: input.kind,
      title: input.title,
      ...(input.description ? { description: input.description } : {}),
      ...(input.providerRef ? { providerRef: input.providerRef } : {}),
      ...(input.requestID ? { requestID: input.requestID } : {}),
      status: "backlog",
      createdAt: now,
      updatedAt: now,
    }),
  })
  const missions = createEntityStore<NexumMission, NexumMissionCreateInput, NexumMissionUpdateInput>({
    resource: "mission",
    initial: options.snapshot?.missions,
    id: (record) => record.missionID,
    create: (input, now) => ({
      missionID: randomUUID(),
      workItemID: input.workItemID,
      objective: input.objective,
      ...(input.requestID ? { requestID: input.requestID } : {}),
      status: "pending",
      createdAt: now,
      updatedAt: now,
    }),
  })
  const attempts = createEntityStore<NexumExecutionAttempt, NexumExecutionAttemptCreateInput, NexumExecutionAttemptUpdateInput>({
    resource: "attempt",
    initial: options.snapshot?.attempts,
    id: (record) => record.attemptID,
    create: (input, now) => ({
      attemptID: randomUUID(),
      missionID: input.missionID,
      ...(input.requestID ? { requestID: input.requestID } : {}),
      ...(input.workspaceID ? { workspaceID: input.workspaceID } : {}),
      ...(input.sessionID ? { sessionID: input.sessionID } : {}),
      status: "requested",
      createdAt: now,
      updatedAt: now,
    }),
  })
  const workspaces = createEntityStore<NexumWorkspace, NexumWorkspaceCreateInput, NexumWorkspaceUpdateInput>({
    resource: "workspace",
    initial: options.snapshot?.workspaces,
    id: (record) => record.workspaceID,
    create: (input, now) => ({
      workspaceID: randomUUID(),
      backend: input.backend,
      path: input.path,
      workItemID: input.workItemID,
      missionID: input.missionID,
      attemptID: input.attemptID,
      ...(input.requestID ? { requestID: input.requestID } : {}),
      ...(input.sessionID ? { sessionID: input.sessionID } : {}),
      ...(input.baselineRevision ? { baselineRevision: input.baselineRevision } : {}),
      ...(input.branch ? { branch: input.branch } : {}),
      status: "requested",
      cleanupStatus: "active",
      createdAt: now,
      updatedAt: now,
    }),
  })

  return {
    workItems,
    missions,
    attempts,
    workspaces,
    async snapshot() {
      return {
        workItems: await workItems.list(),
        missions: await missions.list(),
        attempts: await attempts.list(),
        workspaces: await workspaces.list(),
      }
    },
  }
}

function createEntityStore<T extends LifecycleEntity, C extends RequestInput, U extends object>(options: {
  readonly resource: "workItem" | "mission" | "attempt" | "workspace"
  readonly initial?: readonly T[]
  readonly id: (record: T) => string
  readonly create: (input: C, now: string) => T
}) {
  const records = new Map<string, T>((options.initial ?? []).map((record) => [options.id(record), { ...record }]))
  const requests = new Map<string, string>()
  ;(options.initial ?? []).forEach((record) => {
    if (record.requestID) requests.set(record.requestID, options.id(record))
  })

  return {
    async create(input: C): Promise<T> {
      if (input.requestID) {
        const existingID = requests.get(input.requestID)
        if (existingID) return cloneRecord(requireRecord(existingID))
      }
      const record = options.create(input, new Date().toISOString())
      records.set(options.id(record), record)
      if (input.requestID) requests.set(input.requestID, options.id(record))
      return cloneRecord(record)
    },
    async get(id: string): Promise<T | undefined> {
      const record = records.get(id)
      return record ? cloneRecord(record) : undefined
    },
    async getByRequestID(requestID: string): Promise<T | undefined> {
      const id = requests.get(requestID)
      if (!id) return undefined
      return cloneRecord(records.get(id)!)
    },
    async list(): Promise<readonly T[]> {
      return Array.from(records.values(), cloneRecord)
    },
    async update(id: string, input: U): Promise<T> {
      const current = requireRecord(id)
      const record = { ...current, ...input, updatedAt: new Date().toISOString() } as T
      records.set(id, record)
      return cloneRecord(record)
    },
  }

  function requireRecord(id: string): T {
    const record = records.get(id)
    if (record) return record
    throw new NexumWorkspaceLifecycleStoreError("not_found", options.resource, id)
  }
}

function cloneRecord<T extends LifecycleEntity>(record: T): T {
  return { ...record }
}

export type {
  NexumExecutionAttemptStore,
  NexumMissionStore,
  NexumWorkItemStore,
  NexumWorkspaceStore,
}

export { NexumWorkspaceLifecycleStoreError }

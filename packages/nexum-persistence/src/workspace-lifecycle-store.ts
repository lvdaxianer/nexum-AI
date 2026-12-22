import { randomUUID } from "node:crypto"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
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

export interface FileWorkspaceLifecycleStoresOptions {
  readonly filePath: string
}

export function createFileWorkspaceLifecycleStores(options: FileWorkspaceLifecycleStoresOptions): NexumWorkspaceLifecycleStores {
  let loaded: Promise<NexumWorkspaceLifecycleSnapshot> | undefined
  let operationQueue = Promise.resolve()
  const read = async () => {
    if (!loaded) loaded = readWorkspaceLifecycleFile(options.filePath)
    await operationQueue
    return loaded
  }
  const write = async (snapshot: NexumWorkspaceLifecycleSnapshot) => {
    const operation = operationQueue.then(async () => {
      await persistWorkspaceLifecycleFile(options.filePath, snapshot)
      loaded = Promise.resolve(snapshot)
    })
    operationQueue = operation.then(() => undefined, () => undefined)
    await operation
  }
  return createPersistentWorkspaceLifecycleStores({ read, write })
}

export function createPersistentWorkspaceLifecycleStores(options: {
  readonly read: () => Promise<NexumWorkspaceLifecycleSnapshot>
  readonly write: (snapshot: NexumWorkspaceLifecycleSnapshot) => Promise<void>
}): NexumWorkspaceLifecycleStores {
  let operationQueue = Promise.resolve()
  const run = <T>(operation: (stores: NexumWorkspaceLifecycleStores) => Promise<T>) => {
    const current = operationQueue.then(async () => {
      const stores = createInMemoryWorkspaceLifecycleStores({ snapshot: await options.read() })
      const result = await operation(stores)
      await options.write(await stores.snapshot())
      return result
    })
    operationQueue = current.then(() => undefined, () => undefined)
    return current
  }
  return {
    workItems: {
      create: (input) => run((stores) => stores.workItems.create(input)),
      get: (workItemID) => run((stores) => stores.workItems.get(workItemID)),
      getByRequestID: (requestID) => run((stores) => stores.workItems.getByRequestID(requestID)),
      list: () => run((stores) => stores.workItems.list()),
      update: (workItemID, input) => run((stores) => stores.workItems.update(workItemID, input)),
    },
    missions: {
      create: (input) => run((stores) => stores.missions.create(input)),
      get: (missionID) => run((stores) => stores.missions.get(missionID)),
      getByRequestID: (requestID) => run((stores) => stores.missions.getByRequestID(requestID)),
      list: (workItemID) => run((stores) => stores.missions.list(workItemID)),
      update: (missionID, input) => run((stores) => stores.missions.update(missionID, input)),
    },
    attempts: {
      create: (input) => run((stores) => stores.attempts.create(input)),
      get: (attemptID) => run((stores) => stores.attempts.get(attemptID)),
      getByRequestID: (requestID) => run((stores) => stores.attempts.getByRequestID(requestID)),
      list: (missionID) => run((stores) => stores.attempts.list(missionID)),
      update: (attemptID, input) => run((stores) => stores.attempts.update(attemptID, input)),
    },
    workspaces: {
      create: (input) => run((stores) => stores.workspaces.create(input)),
      get: (workspaceID) => run((stores) => stores.workspaces.get(workspaceID)),
      getByRequestID: (requestID) => run((stores) => stores.workspaces.getByRequestID(requestID)),
      list: (attemptID) => run((stores) => stores.workspaces.list(attemptID)),
      update: (workspaceID, input) => run((stores) => stores.workspaces.update(workspaceID, input)),
    },
    async snapshot() {
      await operationQueue
      return options.read()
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

interface StoredWorkspaceLifecycleFile {
  readonly version: 1
  readonly workItems: readonly NexumWorkItem[]
  readonly missions: readonly NexumMission[]
  readonly attempts: readonly NexumExecutionAttempt[]
  readonly workspaces: readonly NexumWorkspace[]
}

async function readWorkspaceLifecycleFile(filePath: string): Promise<NexumWorkspaceLifecycleSnapshot> {
  const text = await readFile(filePath, "utf8").catch((error: unknown) => isMissingFile(error) ? undefined : Promise.reject(error))
  if (text === undefined) return emptyWorkspaceLifecycleSnapshot()
  const payload = JSON.parse(text) as StoredWorkspaceLifecycleFile
  if (payload.version !== 1 || !Array.isArray(payload.workItems) || !Array.isArray(payload.missions) || !Array.isArray(payload.attempts) || !Array.isArray(payload.workspaces)) {
    throw new Error("Workspace lifecycle 文件格式无效")
  }
  return {
    workItems: payload.workItems,
    missions: payload.missions,
    attempts: payload.attempts,
    workspaces: payload.workspaces,
  }
}

async function persistWorkspaceLifecycleFile(filePath: string, snapshot: NexumWorkspaceLifecycleSnapshot): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify({ version: 1, ...snapshot })}\n`, { encoding: "utf8", mode: 0o600 })
  await rename(temporaryPath, filePath)
}

function emptyWorkspaceLifecycleSnapshot(): NexumWorkspaceLifecycleSnapshot {
  return { workItems: [], missions: [], attempts: [], workspaces: [] }
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT"
}

export type {
  NexumExecutionAttemptStore,
  NexumMissionStore,
  NexumWorkItemStore,
  NexumWorkspaceStore,
}

export { NexumWorkspaceLifecycleStoreError }

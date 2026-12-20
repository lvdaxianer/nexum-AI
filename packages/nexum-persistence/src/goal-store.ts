import { randomUUID } from "node:crypto"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import type { NexumGoal, NexumGoalCreateInput, NexumGoalStore } from "@nexum/core"

export interface FileGoalStoreOptions { readonly filePath: string }

export function createInMemoryGoalStore(): NexumGoalStore {
  const records = new Map<string, NexumGoal>()
  return createGoalStore({
    async read() { return new Map(records) },
    async write(next) { records.clear(); next.forEach((goal, id) => records.set(id, goal)) },
  })
}

export function createFileGoalStore(options: FileGoalStoreOptions): NexumGoalStore {
  let loaded: Promise<Map<string, NexumGoal>> | undefined
  let writeQueue = Promise.resolve()
  const read = async () => {
    if (!loaded) loaded = readGoalFile(options.filePath)
    await writeQueue
    return loaded
  }
  const write = async (next: Map<string, NexumGoal>) => {
    const operation = writeQueue.then(async () => {
      await persistGoalFile(options.filePath, next)
      loaded = Promise.resolve(new Map(next))
    })
    writeQueue = operation.then(() => undefined, () => undefined)
    await operation
  }
  return createGoalStore({ read, write })
}

function createGoalStore(options: {
  readonly read: () => Promise<Map<string, NexumGoal>>
  readonly write: (records: Map<string, NexumGoal>) => Promise<void>
}): NexumGoalStore {
  let operationQueue = Promise.resolve()
  const exclusive = <T>(operation: () => Promise<T>) => {
    const current = operationQueue.then(operation, operation)
    operationQueue = current.then(() => undefined, () => undefined)
    return current
  }
  return {
    async create(input: NexumGoalCreateInput) {
      return exclusive(async () => {
        const records = await options.read()
        if (Array.from(records.values()).some((goal) => goal.sessionID === input.sessionID && !["completed", "failed", "cancelled"].includes(goal.status))) {
          throw new Error("Session 已有未完成 Goal")
        }
        const now = new Date().toISOString()
        const goal: NexumGoal = { goalID: randomUUID(), ...input, status: "created", createdAt: now, updatedAt: now }
        records.set(goal.goalID, goal)
        await options.write(records)
        return goal
      })
    },
    async get(goalID) { return (await options.read()).get(goalID) },
    async list(sessionID) { return Array.from((await options.read()).values()).filter((goal) => goal.sessionID === sessionID) },
    async update(goalID, goal) {
      return exclusive(async () => {
        const records = await options.read()
        if (!records.has(goalID)) throw new Error("Goal 不存在")
        records.set(goalID, goal)
        await options.write(records)
        return goal
      })
    },
    async deleteSession(sessionID) {
      await exclusive(async () => {
        const records = await options.read()
        Array.from(records.entries()).filter(([, goal]) => goal.sessionID === sessionID).forEach(([goalID]) => records.delete(goalID))
        await options.write(records)
      })
    },
  }
}

interface StoredGoalFile { readonly version: 1; readonly goals: readonly NexumGoal[] }

async function readGoalFile(filePath: string): Promise<Map<string, NexumGoal>> {
  const text = await readFile(filePath, "utf8").catch((error: unknown) => isMissingFile(error) ? undefined : Promise.reject(error))
  if (text === undefined) return new Map()
  const payload = JSON.parse(text) as StoredGoalFile
  if (payload.version !== 1 || !Array.isArray(payload.goals)) throw new Error("Goal 文件格式无效")
  return new Map(payload.goals.map((goal) => [goal.goalID, goal]))
}

async function persistGoalFile(filePath: string, records: Map<string, NexumGoal>): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify({ version: 1, goals: Array.from(records.values()) })}\n`, { encoding: "utf8", mode: 0o600 })
  await rename(temporaryPath, filePath)
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT"
}

/** Nexum Coding Loop 执行声明的内存与 JSON 文件存储。 */

import { randomUUID } from "node:crypto"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import type { NexumExecutionRecord, NexumExecutionStore } from "@nexum/core"

export class NexumExecutionStoreError extends Error {
  constructor(
    readonly code: "not_found" | "invalid",
    message: string,
  ) {
    super(message)
    this.name = "NexumExecutionStoreError"
  }
}

export function createInMemoryExecutionStore(): NexumExecutionStore {
  const records = new Map<string, NexumExecutionRecord>()
  return createExecutionStore({
    async read() {
      return new Map(records)
    },
    async write(next) {
      records.clear()
      next.forEach((record, executionID) => records.set(executionID, record))
    },
  })
}

export interface FileExecutionStoreOptions {
  readonly filePath: string
}

export function createFileExecutionStore(options: FileExecutionStoreOptions): NexumExecutionStore {
  let loaded: Promise<Map<string, NexumExecutionRecord>> | undefined
  let writeQueue = Promise.resolve()

  const read = async () => {
    if (!loaded) loaded = readExecutionFile(options.filePath)
    return loaded
  }
  const write = async (next: Map<string, NexumExecutionRecord>) => {
    const operation = writeQueue.then(async () => {
      await persistExecutionFile(options.filePath, next)
      loaded = Promise.resolve(new Map(next))
    })
    writeQueue = operation.then(() => undefined, () => undefined)
    await operation
  }
  return createExecutionStore({ read, write })
}

function createExecutionStore(options: {
  readonly read: () => Promise<Map<string, NexumExecutionRecord>>
  readonly write: (records: Map<string, NexumExecutionRecord>) => Promise<void>
}): NexumExecutionStore {
  let writeQueue = Promise.resolve()
  const runExclusive = <T>(operation: () => Promise<T>): Promise<T> => {
    const current = writeQueue.then(operation, operation)
    writeQueue = current.then(() => undefined, () => undefined)
    return current
  }

  return {
    async list() {
      return Array.from(await options.read(), ([, record]) => ({ ...record })).sort((left, right) =>
        left.updatedAt.localeCompare(right.updatedAt) || left.executionID.localeCompare(right.executionID),
      )
    },
    async get(executionID) {
      const record = (await options.read()).get(executionID)
      return record ? { ...record } : undefined
    },
    async claim(input) {
      return runExclusive(async () => {
        const records = await options.read()
        const current = records.get(input.executionID)
        const timestamp = new Date().toISOString()
        const record: NexumExecutionRecord = current
          ? {
              ...current,
              sessionID: input.sessionID,
              mode: input.mode,
              status: "running",
              attempt: current.attempt + 1,
              maxAttempts: input.maxAttempts,
              recoverable: true,
              updatedAt: timestamp,
              errorCode: undefined,
              ...(input.modelBindings ? { modelBindings: input.modelBindings } : {}),
            }
          : {
              executionID: input.executionID || randomUUID(),
              sessionID: input.sessionID,
              mode: input.mode,
              status: "running",
              attempt: 1,
              maxAttempts: input.maxAttempts,
              recoverable: true,
              createdAt: timestamp,
              updatedAt: timestamp,
              ...(input.taskStartedAt ? { taskStartedAt: input.taskStartedAt } : {}),
              ...(input.modelBindings ? { modelBindings: input.modelBindings } : {}),
            }
        records.set(record.executionID, record)
        await options.write(records)
        return { ...record }
      })
    },
    async settle(executionID, status, errorCode) {
      return runExclusive(async () => {
        const records = await options.read()
        const current = records.get(executionID)
        if (!current) throw new NexumExecutionStoreError("not_found", "执行声明不存在")
        if (isNexumExecutionSettledStatus(current.status)) return { ...current }
        const updatedAt = new Date().toISOString()
        const taskCompletedAt = isNexumExecutionSettledStatus(status) ? updatedAt : undefined
        const taskElapsedMs = taskCompletedAt ? calculateNexumExecutionElapsedMs(current.taskStartedAt, taskCompletedAt) : undefined
        const record: NexumExecutionRecord = {
          ...current,
          status,
          recoverable: status === "recovery_waiting",
          updatedAt,
          ...(taskCompletedAt && taskElapsedMs !== undefined ? { taskCompletedAt, taskElapsedMs } : {}),
          ...(errorCode ? { errorCode } : {}),
        }
        records.set(executionID, record)
        await options.write(records)
        return { ...record }
      })
    },
    async deleteSession(sessionID) {
      await runExclusive(async () => {
        const records = await options.read()
        Array.from(records.entries())
          .filter(([, record]) => record.sessionID === sessionID)
          .forEach(([executionID]) => records.delete(executionID))
        await options.write(records)
      })
    },
  }
}

/**
 * 判断执行声明是否已经完成首次终态结算。
 *
 * @param status - 执行声明状态
 * @returns 是否不可再次结算
 */
export function isNexumExecutionSettledStatus(status: NexumExecutionRecord["status"]): boolean {
  return status === "completed" || status === "failed" || status === "cancelled" || status === "recovery_exhausted"
}

/**
 * 计算执行声明从受理到终态的安全耗时摘要。
 *
 * @param taskStartedAt - 服务端受理时间
 * @param taskCompletedAt - 首次终态结算时间
 * @returns 非负毫秒数；缺少或无效时间时返回 undefined
 */
export function calculateNexumExecutionElapsedMs(taskStartedAt: string | undefined, taskCompletedAt: string): number | undefined {
  if (!taskStartedAt) return undefined
  const startedAt = Date.parse(taskStartedAt)
  const completedAt = Date.parse(taskCompletedAt)
  if (!Number.isFinite(startedAt) || !Number.isFinite(completedAt)) return undefined
  return Math.max(0, completedAt - startedAt)
}

interface StoredExecutionFile {
  readonly version: 1
  readonly executions: readonly NexumExecutionRecord[]
}

async function readExecutionFile(filePath: string): Promise<Map<string, NexumExecutionRecord>> {
  const text = await readFile(filePath, "utf8").catch((error: unknown) => {
    if (isMissingFile(error)) return undefined
    throw error
  })
  if (text === undefined) return new Map()
  const payload = JSON.parse(text) as unknown
  if (!isStoredExecutionFile(payload)) throw new NexumExecutionStoreError("invalid", "执行声明文件格式无效")
  return new Map(
    payload.executions.map((record) => [
      record.executionID,
      { ...record, recoverable: record.recoverable ?? (record.status === "running" || record.status === "recovery_waiting") },
    ]),
  )
}

async function persistExecutionFile(filePath: string, records: Map<string, NexumExecutionRecord>): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`
  const payload: StoredExecutionFile = { version: 1, executions: Array.from(records.values()) }
  await writeFile(temporaryPath, `${JSON.stringify(payload, null, 2)}\n`, { encoding: "utf8", mode: 0o600 })
  await rename(temporaryPath, filePath)
}

function isStoredExecutionFile(value: unknown): value is StoredExecutionFile {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return record.version === 1 && Array.isArray(record.executions)
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT"
}

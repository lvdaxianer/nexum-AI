/** Prompt queue 的内存与 JSON 文件持久化实现。 */

import { randomUUID } from "node:crypto"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import type { NexumPromptQueueItem, NexumPromptQueueStore } from "@nexum/core"

export interface FilePromptQueueStoreOptions {
  readonly filePath: string
}

export function createInMemoryPromptQueueStore(): NexumPromptQueueStore {
  const records = new Map<string, NexumPromptQueueItem>()
  return createPromptQueueStore({
    async read() {
      return new Map(records)
    },
    async write(next) {
      records.clear()
      next.forEach((record, promptID) => records.set(promptID, record))
    },
  })
}

export function createFilePromptQueueStore(options: FilePromptQueueStoreOptions): NexumPromptQueueStore {
  let loaded: Promise<Map<string, NexumPromptQueueItem>> | undefined
  let writeQueue = Promise.resolve()
  const read = async () => {
    if (!loaded) loaded = readPromptQueueFile(options.filePath)
    return loaded
  }
  const write = async (next: Map<string, NexumPromptQueueItem>) => {
    const operation = writeQueue.then(async () => {
      await persistPromptQueueFile(options.filePath, next)
      loaded = Promise.resolve(new Map(next))
    })
    writeQueue = operation.then(() => undefined, () => undefined)
    await operation
  }
  return createPromptQueueStore({ read, write })
}

function createPromptQueueStore(options: {
  readonly read: () => Promise<Map<string, NexumPromptQueueItem>>
  readonly write: (records: Map<string, NexumPromptQueueItem>) => Promise<void>
}): NexumPromptQueueStore {
  let writeQueue = Promise.resolve()
  const runExclusive = <T>(operation: () => Promise<T>): Promise<T> => {
    const current = writeQueue.then(operation, operation)
    writeQueue = current.then(() => undefined, () => undefined)
    return current
  }

  return {
    async list(sessionID) {
      return Array.from(await options.read(), ([, record]) => ({ ...record }))
        .filter((record) => record.sessionID === sessionID)
        .sort(comparePromptQueueItems)
    },
    async get(promptID) {
      const record = (await options.read()).get(promptID)
      return record ? { ...record } : undefined
    },
    async enqueue(input) {
      return runExclusive(async () => {
        const records = await options.read()
        const existing = input.promptID ? records.get(input.promptID) : undefined
        if (existing) return { ...existing }
        const timestamp = new Date().toISOString()
        const promptID = input.promptID || randomUUID()
        const record: NexumPromptQueueItem = {
          ...input,
          promptID,
          status: input.status ?? "queued",
          createdAt: timestamp,
          updatedAt: timestamp,
        }
        records.set(record.promptID, record)
        await options.write(records)
        return { ...record }
      })
    },
    async claimNext(sessionID) {
      return runExclusive(async () => {
        const records = await options.read()
        const next = Array.from(records.values())
          .filter((record) => record.sessionID === sessionID && (record.status === "queued" || record.status === "steered"))
          .sort(comparePromptQueueItems)[0]
        if (!next) return undefined
        const record = { ...next, status: "delivering" as const, updatedAt: new Date().toISOString() }
        records.set(record.promptID, record)
        await options.write(records)
        return { ...record }
      })
    },
    async update(promptID, input) {
      return runExclusive(async () => {
        const records = await options.read()
        const current = records.get(promptID)
        if (!current) throw new Error("Prompt 不存在")
        if (isPromptQueueTerminal(current.status)) return { ...current }
        const record: NexumPromptQueueItem = {
          ...current,
          status: input.status,
          updatedAt: new Date().toISOString(),
          ...(input.errorCode ? { errorCode: input.errorCode } : {}),
        }
        records.set(promptID, record)
        await options.write(records)
        return { ...record }
      })
    },
    async deleteSession(sessionID) {
      await runExclusive(async () => {
        const records = await options.read()
        Array.from(records.entries())
          .filter(([, record]) => record.sessionID === sessionID)
          .forEach(([promptID]) => records.delete(promptID))
        await options.write(records)
      })
    },
  }
}

function comparePromptQueueItems(left: NexumPromptQueueItem, right: NexumPromptQueueItem): number {
  return left.createdAt.localeCompare(right.createdAt) || left.promptID.localeCompare(right.promptID)
}

function isPromptQueueTerminal(status: NexumPromptQueueItem["status"]): boolean {
  return status === "cancelled" || status === "completed" || status === "failed"
}

interface StoredPromptQueueFile {
  readonly version: 1
  readonly prompts: readonly NexumPromptQueueItem[]
}

async function readPromptQueueFile(filePath: string): Promise<Map<string, NexumPromptQueueItem>> {
  const text = await readFile(filePath, "utf8").catch((error: unknown) => {
    if (isMissingFile(error)) return undefined
    throw error
  })
  if (text === undefined) return new Map()
  const payload = JSON.parse(text) as unknown
  if (!isStoredPromptQueueFile(payload)) throw new Error("Prompt queue 文件格式无效")
  return new Map(payload.prompts.map((record) => [record.promptID, record]))
}

async function persistPromptQueueFile(filePath: string, records: Map<string, NexumPromptQueueItem>): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`
  const payload: StoredPromptQueueFile = { version: 1, prompts: Array.from(records.values()) }
  await writeFile(temporaryPath, `${JSON.stringify(payload, null, 2)}\n`, { encoding: "utf8", mode: 0o600 })
  await rename(temporaryPath, filePath)
}

function isStoredPromptQueueFile(value: unknown): value is StoredPromptQueueFile {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return record.version === 1 && Array.isArray(record.prompts)
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT"
}

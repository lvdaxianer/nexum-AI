/** Durable execution journal 的内存与 JSON 文件实现。 */

import { randomUUID } from "node:crypto"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import type {
  NexumExecutionJournalEntry,
  NexumExecutionJournalStore,
} from "@nexum/core"

export interface FileExecutionJournalStoreOptions {
  readonly filePath: string
}

export function createInMemoryExecutionJournalStore(): NexumExecutionJournalStore {
  const records = new Map<string, NexumExecutionJournalEntry>()
  return createExecutionJournalStore({
    async read() { return new Map(records) },
    async write(next) {
      records.clear()
      next.forEach((record, journalID) => records.set(journalID, record))
    },
  })
}

export function createFileExecutionJournalStore(options: FileExecutionJournalStoreOptions): NexumExecutionJournalStore {
  let loaded: Promise<Map<string, NexumExecutionJournalEntry>> | undefined
  let writeQueue = Promise.resolve()
  const read = async () => {
    if (!loaded) loaded = readJournalFile(options.filePath)
    return loaded
  }
  const write = async (next: Map<string, NexumExecutionJournalEntry>) => {
    const operation = writeQueue.then(async () => {
      await persistJournalFile(options.filePath, next)
      loaded = Promise.resolve(new Map(next))
    })
    writeQueue = operation.then(() => undefined, () => undefined)
    await operation
  }
  return createExecutionJournalStore({ read, write })
}

function createExecutionJournalStore(options: {
  readonly read: () => Promise<Map<string, NexumExecutionJournalEntry>>
  readonly write: (records: Map<string, NexumExecutionJournalEntry>) => Promise<void>
}): NexumExecutionJournalStore {
  let writeQueue = Promise.resolve()
  const runExclusive = <T>(operation: () => Promise<T>): Promise<T> => {
    const current = writeQueue.then(operation, operation)
    writeQueue = current.then(() => undefined, () => undefined)
    return current
  }

  return {
    async append(input) {
      return runExclusive(async () => {
        const records = await options.read()
        const existing = input.journalID ? records.get(input.journalID) : undefined
        if (existing) return { ...existing }
        const sequence = Array.from(records.values())
          .filter((record) => record.executionID === input.executionID)
          .reduce((highest, record) => Math.max(highest, record.sequence), 0) + 1
        const entry: NexumExecutionJournalEntry = {
          ...input,
          journalID: input.journalID ?? randomUUID(),
          sequence,
          occurredAt: input.occurredAt ?? new Date().toISOString(),
        }
        records.set(entry.journalID, entry)
        await options.write(records)
        return { ...entry }
      })
    },
    async list(input) {
      return Array.from(await options.read(), ([, record]) => ({ ...record }))
        .filter((record) => input?.sessionID === undefined || record.sessionID === input.sessionID)
        .filter((record) => input?.executionID === undefined || record.executionID === input.executionID)
        .sort(compareJournalEntries)
    },
    async deleteSession(sessionID) {
      await runExclusive(async () => {
        const records = await options.read()
        Array.from(records.entries())
          .filter(([, record]) => record.sessionID === sessionID)
          .forEach(([journalID]) => records.delete(journalID))
        await options.write(records)
      })
    },
  }
}

function compareJournalEntries(left: NexumExecutionJournalEntry, right: NexumExecutionJournalEntry): number {
  return left.executionID.localeCompare(right.executionID) || left.sequence - right.sequence || left.journalID.localeCompare(right.journalID)
}

interface StoredJournalFile {
  readonly version: 1
  readonly entries: readonly NexumExecutionJournalEntry[]
}

async function readJournalFile(filePath: string): Promise<Map<string, NexumExecutionJournalEntry>> {
  const text = await readFile(filePath, "utf8").catch((error: unknown) => {
    if (isMissingFile(error)) return undefined
    throw error
  })
  if (text === undefined) return new Map()
  const payload = JSON.parse(text) as unknown
  if (!isStoredJournalFile(payload)) throw new Error("Execution journal 文件格式无效")
  return new Map(payload.entries.map((entry) => [entry.journalID, entry]))
}

async function persistJournalFile(filePath: string, records: Map<string, NexumExecutionJournalEntry>): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`
  const payload: StoredJournalFile = { version: 1, entries: Array.from(records.values()) }
  await writeFile(temporaryPath, `${JSON.stringify(payload, null, 2)}\n`, { encoding: "utf8", mode: 0o600 })
  await rename(temporaryPath, filePath)
}

function isStoredJournalFile(value: unknown): value is StoredJournalFile {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return record.version === 1 && Array.isArray(record.entries)
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT"
}

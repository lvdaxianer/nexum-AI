import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import type { NexumOrchestrationExecutionRecord, NexumOrchestrationStore } from "@nexum/core"

export interface FileOrchestrationStoreOptions { readonly filePath: string }

export function createInMemoryOrchestrationStore(): NexumOrchestrationStore {
  const records = new Map<string, NexumOrchestrationExecutionRecord>()
  return createOrchestrationStore({ async read() { return new Map(records) }, async write(next) { records.clear(); next.forEach((record, planID) => records.set(planID, record)) } })
}

export function createFileOrchestrationStore(options: FileOrchestrationStoreOptions): NexumOrchestrationStore {
  let loaded: Promise<Map<string, NexumOrchestrationExecutionRecord>> | undefined
  let writeQueue = Promise.resolve()
  const read = async () => loaded ?? (loaded = readOrchestrationFile(options.filePath))
  const write = async (next: Map<string, NexumOrchestrationExecutionRecord>) => {
    const operation = writeQueue.then(async () => {
      await mkdir(dirname(options.filePath), { recursive: true })
      const temporary = `${options.filePath}.tmp`
      await writeFile(temporary, JSON.stringify({ version: 1, records: [...next.values()] }, null, 2), { encoding: "utf8", mode: 0o600 })
      await rename(temporary, options.filePath)
      loaded = Promise.resolve(new Map(next))
    })
    writeQueue = operation.then(() => undefined, () => undefined)
    await operation
  }
  return createOrchestrationStore({ read, write })
}

function createOrchestrationStore(options: {
  readonly read: () => Promise<Map<string, NexumOrchestrationExecutionRecord>>
  readonly write: (records: Map<string, NexumOrchestrationExecutionRecord>) => Promise<void>
}): NexumOrchestrationStore {
  let writeQueue = Promise.resolve()
  const runExclusive = <T>(operation: () => Promise<T>): Promise<T> => {
    const current = writeQueue.then(operation, operation)
    writeQueue = current.then(() => undefined, () => undefined)
    return current
  }
  return {
    async list() { return [...(await options.read()).values()].map(copyRecord) },
    async get(planID) { const record = (await options.read()).get(planID); return record ? copyRecord(record) : undefined },
    claim(input) {
      return runExclusive(async () => {
        const records = await options.read()
        const existing = records.get(input.planID)
        if (existing) return { created: false, conflict: existing.fingerprint !== input.fingerprint, record: copyRecord(existing) }
        const record = { planID: input.planID, fingerprint: input.fingerprint, execution: { ...input.execution, version: input.execution.version ?? 1 } }
        records.set(input.planID, record)
        await options.write(records)
        return { created: true, conflict: false, record: copyRecord(record) }
      })
    },
    update(record) {
      return runExclusive(async () => {
        const records = await options.read()
        const existing = records.get(record.planID)
        if (existing && record.execution.version !== undefined && existing.execution.version !== undefined && record.execution.version <= existing.execution.version) {
          throw new Error("编排快照版本冲突")
        }
        records.set(record.planID, copyRecord(record))
        await options.write(records)
      })
    },
    deleteSession(sessionID) { return runExclusive(async () => { const records = await options.read(); records.forEach((record, planID) => { if (record.execution.parentExecution.sessionID === sessionID) records.delete(planID) }); await options.write(records) }) },
  }
}

function copyRecord(record: NexumOrchestrationExecutionRecord): NexumOrchestrationExecutionRecord {
  return { planID: record.planID, fingerprint: record.fingerprint, execution: JSON.parse(JSON.stringify(record.execution)) as NexumOrchestrationExecutionRecord["execution"] }
}

async function readOrchestrationFile(filePath: string): Promise<Map<string, NexumOrchestrationExecutionRecord>> {
  const text = await readFile(filePath, "utf8").catch((error: unknown) => isMissingFile(error) ? undefined : Promise.reject(error))
  if (text === undefined) return new Map()
  const payload = JSON.parse(text) as { readonly version?: number; readonly records?: readonly NexumOrchestrationExecutionRecord[] }
  if (payload.version !== 1 || !Array.isArray(payload.records)) throw new Error("编排计划文件格式无效")
  return new Map(payload.records.map((record) => [record.planID, normalizeRecord(record)]))
}

function normalizeRecord(record: NexumOrchestrationExecutionRecord): NexumOrchestrationExecutionRecord {
  return {
    ...record,
    execution: { ...record.execution, version: record.execution.version ?? 1 },
  }
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT"
}

import type { NexumOrchestrationExecutionRecord, NexumOrchestrationStore } from "@nexum/core"
import type { Database } from "bun:sqlite"
import { deleteRecord, readRecord, readRecords, writeRecord } from "./records.ts"

const NAMESPACE = "orchestration"

export function createSqliteOrchestrationStore(database: Database): NexumOrchestrationStore {
  return {
    async list() { return readRecords<NexumOrchestrationExecutionRecord>(database, NAMESPACE).map(copyRecord) },
    async get(planID) { const record = readRecord<NexumOrchestrationExecutionRecord>(database, NAMESPACE, planID); return record ? copyRecord(record) : undefined },
    async claim(input) {
      return database.transaction(() => {
        const existing = readRecord<NexumOrchestrationExecutionRecord>(database, NAMESPACE, input.planID)
        if (existing) return { created: false, conflict: existing.fingerprint !== input.fingerprint, record: copyRecord(existing) }
        const record = { planID: input.planID, fingerprint: input.fingerprint, execution: input.execution }
        writeRecord(database, NAMESPACE, input.planID, record)
        return { created: true, conflict: false, record: copyRecord(record) }
      })()
    },
    async update(record) { writeRecord(database, NAMESPACE, record.planID, copyRecord(record)) },
    async deleteSession(sessionID) {
      database.transaction(() => {
        readRecords<NexumOrchestrationExecutionRecord>(database, NAMESPACE)
          .filter((record) => record.execution.parentExecution.sessionID === sessionID)
          .forEach((record) => deleteRecord(database, NAMESPACE, record.planID))
      })()
    },
  }
}

function copyRecord(record: NexumOrchestrationExecutionRecord): NexumOrchestrationExecutionRecord {
  return JSON.parse(JSON.stringify(record)) as NexumOrchestrationExecutionRecord
}

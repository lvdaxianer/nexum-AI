import { randomUUID } from "node:crypto"
import type { NexumExecutionJournalEntry, NexumExecutionJournalStore } from "@nexum/core"
import type { Database } from "bun:sqlite"
import { deleteRecord, readRecords, writeRecord } from "./records.ts"

const NAMESPACE = "execution-journal"

export function createSqliteExecutionJournalStore(database: Database): NexumExecutionJournalStore {
  return {
    append(input) {
      return Promise.resolve(database.transaction(() => {
        const entries = readRecords<NexumExecutionJournalEntry>(database, NAMESPACE)
        const duplicate = input.journalID ? entries.find((entry) => entry.journalID === input.journalID) : undefined
        if (duplicate) return duplicate
        const executionEntries = entries.filter((entry) => entry.sessionID === input.sessionID && entry.executionID === input.executionID)
        const entry: NexumExecutionJournalEntry = {
          journalID: input.journalID ?? randomUUID(),
          sessionID: input.sessionID,
          executionID: input.executionID,
          sequence: Math.max(0, ...executionEntries.map((item) => item.sequence)) + 1,
          type: input.type,
          occurredAt: input.occurredAt ?? new Date().toISOString(),
          ...(input.data ? { data: input.data } : {}),
        }
        writeRecord(database, NAMESPACE, journalKey(entry), entry)
        return entry
      })())
    },
    async list(input) {
      return readRecords<NexumExecutionJournalEntry>(database, NAMESPACE)
        .filter((entry) => !input?.sessionID || entry.sessionID === input.sessionID)
        .filter((entry) => !input?.executionID || entry.executionID === input.executionID)
        .sort((left, right) => left.occurredAt.localeCompare(right.occurredAt) || left.sequence - right.sequence)
    },
    async deleteSession(sessionID) {
      database.transaction(() => {
        readRecords<NexumExecutionJournalEntry>(database, NAMESPACE)
          .filter((entry) => entry.sessionID === sessionID)
          .forEach((entry) => deleteRecord(database, NAMESPACE, journalKey(entry)))
      })()
    },
  }
}

function journalKey(entry: NexumExecutionJournalEntry): string {
  return `${entry.executionID}:${entry.sequence}:${entry.journalID}`
}

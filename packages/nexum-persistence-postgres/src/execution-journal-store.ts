import { randomUUID } from "node:crypto"
import type { NexumExecutionJournalEntry, NexumExecutionJournalStore } from "@nexum/core"
import type { PostgresDatabase, PostgresSql, PostgresTransaction } from "./database.ts"

const NAMESPACE = "execution-journal"

export function createPostgresExecutionJournalStore(database: PostgresDatabase): NexumExecutionJournalStore {
  return {
    async append(input) {
      return database.transaction(async (sql) => {
        const entries = await readEntries(sql, input)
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
        await sql`insert into nexum_record (namespace, record_key, payload, updated_at) values (${NAMESPACE}, ${journalKey(entry)}, ${JSON.stringify(entry)}::jsonb, now())`
        return entry
      })
    },
    async list(input) {
      const entries = await database.query(async (sql) => readEntries(sql, input))
      return entries.sort((left, right) => left.occurredAt.localeCompare(right.occurredAt) || left.sequence - right.sequence)
    },
    async deleteSession(sessionID) {
      await database.query(async (sql) => sql`delete from nexum_record where namespace = ${NAMESPACE} and payload->>'sessionID' = ${sessionID}`)
    },
  }
}

async function readEntries(sql: PostgresSql | PostgresTransaction, input?: { readonly sessionID?: string; readonly executionID?: string }): Promise<NexumExecutionJournalEntry[]> {
  const rows = await sql`select payload from nexum_record where namespace = ${NAMESPACE} order by record_key` as unknown as Array<{ payload: unknown }>
  return rows
    .map((row) => typeof row.payload === "string" ? JSON.parse(row.payload) as NexumExecutionJournalEntry : row.payload as NexumExecutionJournalEntry)
    .filter((entry) => !input?.sessionID || entry.sessionID === input.sessionID)
    .filter((entry) => !input?.executionID || entry.executionID === input.executionID)
}

function journalKey(entry: NexumExecutionJournalEntry): string {
  return `${entry.executionID}:${entry.sequence}:${entry.journalID}`
}

import type { NexumOrchestrationExecutionRecord, NexumOrchestrationStore } from "@nexum/core"
import type { PostgresDatabase } from "./database.ts"

const NAMESPACE = "orchestration"

export function createPostgresOrchestrationStore(database: PostgresDatabase): NexumOrchestrationStore {
  return {
    async list() { return (await database.query(async (sql) => sql`select payload from nexum_record where namespace = ${NAMESPACE} order by record_key`) as unknown as Array<{ payload: unknown }>).map((row) => copyRecord(parsePayload(row.payload))) },
    async get(planID) {
      const [row] = await database.query(async (sql) => sql`select payload from nexum_record where namespace = ${NAMESPACE} and record_key = ${planID}`) as unknown as Array<{ payload: unknown }>
      return row ? copyRecord(parsePayload(row.payload)) : undefined
    },
    async claim(input) {
      return database.transaction(async (sql) => {
        const inserted = await sql`insert into nexum_record (namespace, record_key, payload, updated_at) values (${NAMESPACE}, ${input.planID}, ${JSON.stringify({ planID: input.planID, fingerprint: input.fingerprint, execution: input.execution })}::jsonb, now()) on conflict (namespace, record_key) do nothing returning record_key`
        const [row] = await sql`select payload from nexum_record where namespace = ${NAMESPACE} and record_key = ${input.planID}` as unknown as Array<{ payload: unknown }>
        if (!row) throw new Error("编排计划写入后无法读取")
        const record = copyRecord(parsePayload(row.payload))
        return { created: inserted.length > 0, conflict: record.fingerprint !== input.fingerprint, record }
      })
    },
    async update(record) {
      await database.query(async (sql) => sql`insert into nexum_record (namespace, record_key, payload, updated_at) values (${NAMESPACE}, ${record.planID}, ${JSON.stringify(record)}::jsonb, now()) on conflict (namespace, record_key) do update set payload = excluded.payload, updated_at = excluded.updated_at`)
    },
    async deleteSession(sessionID) {
      await database.query(async (sql) => sql`delete from nexum_record where namespace = ${NAMESPACE} and payload->'execution'->'parentExecution'->>'sessionID' = ${sessionID}`)
    },
  }
}

function parsePayload<T>(value: unknown): T {
  return typeof value === "string" ? JSON.parse(value) as T : value as T
}

function copyRecord(record: NexumOrchestrationExecutionRecord): NexumOrchestrationExecutionRecord {
  return JSON.parse(JSON.stringify(record)) as NexumOrchestrationExecutionRecord
}

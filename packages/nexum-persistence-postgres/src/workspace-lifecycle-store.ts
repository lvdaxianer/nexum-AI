import { createPersistentWorkspaceLifecycleStores } from "@nexum/persistence"
import type { NexumWorkspaceLifecycleSnapshot } from "@nexum/core"
import type { PostgresDatabase, PostgresTransaction } from "./database.ts"

const WORKSPACE_LIFECYCLE_NAMESPACES = ["workspace-work-item", "workspace-mission", "workspace-attempt", "workspace-workspace"] as const

export function createPostgresWorkspaceLifecycleStores(database: PostgresDatabase) {
  return createPersistentWorkspaceLifecycleStores({
    async read() {
      const [workItems, missions, attempts, workspaces] = await Promise.all([
        readRecords<NexumWorkspaceLifecycleSnapshot["workItems"][number]>(database, WORKSPACE_LIFECYCLE_NAMESPACES[0]),
        readRecords<NexumWorkspaceLifecycleSnapshot["missions"][number]>(database, WORKSPACE_LIFECYCLE_NAMESPACES[1]),
        readRecords<NexumWorkspaceLifecycleSnapshot["attempts"][number]>(database, WORKSPACE_LIFECYCLE_NAMESPACES[2]),
        readRecords<NexumWorkspaceLifecycleSnapshot["workspaces"][number]>(database, WORKSPACE_LIFECYCLE_NAMESPACES[3]),
      ])
      return { workItems, missions, attempts, workspaces }
    },
    async write(snapshot) {
      await database.transaction(async (sql) => {
        await Promise.all(WORKSPACE_LIFECYCLE_NAMESPACES.map((namespace) => sql`delete from nexum_record where namespace = ${namespace}`))
        await writeRecords(sql, WORKSPACE_LIFECYCLE_NAMESPACES[0], snapshot.workItems, (record) => record.workItemID)
        await writeRecords(sql, WORKSPACE_LIFECYCLE_NAMESPACES[1], snapshot.missions, (record) => record.missionID)
        await writeRecords(sql, WORKSPACE_LIFECYCLE_NAMESPACES[2], snapshot.attempts, (record) => record.attemptID)
        await writeRecords(sql, WORKSPACE_LIFECYCLE_NAMESPACES[3], snapshot.workspaces, (record) => record.workspaceID)
      })
    },
  })
}

async function readRecords<T>(database: PostgresDatabase, namespace: string): Promise<T[]> {
  const rows = await database.query((sql) => sql`select payload from nexum_record where namespace = ${namespace} order by record_key`)
  return (rows as unknown as Array<{ readonly payload: unknown }>).map((row) => parsePayload<T>(row.payload))
}

async function writeRecords<T>(sql: PostgresTransaction, namespace: string, records: readonly T[], key: (record: T) => string): Promise<void> {
  await records.reduce(
    (previous, record) => previous.then(() => writeRecord(sql, namespace, key(record), record)),
    Promise.resolve(),
  )
}

async function writeRecord(sql: PostgresTransaction, namespace: string, key: string, value: unknown): Promise<void> {
  const payload = JSON.stringify(value)
  await sql`insert into nexum_record (namespace, record_key, payload, updated_at) values (${namespace}, ${key}, ${payload}::jsonb, now()) on conflict (namespace, record_key) do update set payload = excluded.payload, updated_at = excluded.updated_at`
}

function parsePayload<T>(value: unknown): T {
  return typeof value === "string" ? JSON.parse(value) as T : value as T
}

import { NexumSessionError } from "@nexum/core"
import type { PostgresDatabase } from "./database.ts"

const SESSION_DELETE_LOCK_TIMEOUT_MS = 5_000

/** 在一个 PostgreSQL 事务中删除 Session 及其全部持久化子资源。 */
export async function atomicDeletePostgresSession(database: PostgresDatabase, sessionID: string): Promise<void> {
  await database.transaction(async (sql) => {
    await sql`select set_config('lock_timeout', ${`${SESSION_DELETE_LOCK_TIMEOUT_MS}ms`}, true)`
    const sessionRows = await sql<{ readonly id: string; readonly status: string | null }[]>`
      with recursive session_tree(id) as (
        select id from nexum_session where id = ${sessionID}
        union
        select subagent.child_session_id
        from nexum_subagent subagent
        join session_tree parent on parent.id = subagent.parent_session_id
      )
      select
        session.id,
        case
          when jsonb_typeof(session.payload) = 'string' then (session.payload #>> '{}')::jsonb->>'status'
          else session.payload->>'status'
        end as status
      from nexum_session session
      join session_tree tree on tree.id = session.id
      for update
    `
    const sessionIDs = sessionRows.map((row) => row.id)
    if (sessionIDs.length === 0) return

    const terminalSessionIDs = sessionRows
      .filter((row) => row.status === "completed" || row.status === "failed" || row.status === "cancelled")
      .map((row) => row.id)
    if (terminalSessionIDs.length > 0) {
      await sql`
        delete from nexum_execution
        where session_id = any(${sql.array(terminalSessionIDs)}) and status = 'running'
      `
    }

    const runningRows = await sql<{ readonly session_id: string }[]>`
      select session_id
      from nexum_execution
      where session_id = any(${sql.array(sessionIDs)}) and status = 'running'
      for update
    `
    const runningSessionID = runningRows.at(0)?.session_id
    if (runningSessionID !== undefined) throw new NexumSessionError("session_busy", "Session 树中存在活动执行", runningSessionID)

    await sql`delete from nexum_session where id = any(${sql.array(sessionIDs)})`
    await sql`
      delete from nexum_record
      where payload->>'sessionID' = any(${sql.array(sessionIDs)})
        or payload->>'namespace' = any(${sql.array(sessionIDs)})
        or (namespace in ('orchestration', 'execution-journal') and (payload->'execution'->'parentExecution'->>'sessionID' = any(${sql.array(sessionIDs)}) or payload->>'sessionID' = any(${sql.array(sessionIDs)})))
        or (namespace = 'memory' and record_key like any(${sql.array(sessionIDs.map((id) => `${id}:%`))}))
    `
  })
}

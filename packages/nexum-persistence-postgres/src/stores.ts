import {
  redactNexumSensitiveText,
  type MessageStore,
  type ModelMessage,
  type NexumExecutionRecord,
  type NexumExecutionStore,
  type NexumInteractionRecord,
  type NexumInteractionStore,
  type NexumSubagentEntry,
  type NexumSubagentStore,
  type SessionRecord,
  type SessionStore,
} from "@nexum/core"
import type { PostgresDatabase, PostgresTransaction } from "./database.ts"
import { NexumPostgresPersistenceError } from "./errors.ts"
import {
  calculateNexumExecutionElapsedMs,
  isNexumExecutionSettledStatus,
} from "@nexum/persistence/internal/execution-store"

interface PayloadRow {
  readonly payload: unknown
}

interface ExecutionRow extends PayloadRow {
  readonly attempt: number
}

const MAX_RECORD_ROWS = 10_000

/** 创建使用 PostgreSQL JSONB payload 保存 Session 元数据的 Store。 */
export function createPostgresSessionStore(database: PostgresDatabase): SessionStore {
  return {
    get: async (sessionID) => {
      const session = await getPayload<SessionRecord>(database, "nexum_session", "id", sessionID)
      return session ? normalizeSession(session) : undefined
    },
    list: () => listSessions(database),
    save: (session) => saveSession(database, session),
    delete: (sessionID) => database.query((sql) => sql`delete from nexum_session where id = ${sessionID}`).then(() => undefined),
  }
}

/** 创建使用 PostgreSQL JSONB 快照保存 canonical Message 历史的 Store。 */
export function createPostgresMessageStore(database: PostgresDatabase): MessageStore {
  return {
    load: async (sessionID) => (await getPayload<ModelMessage[]>(database, "nexum_message_history", "session_id", sessionID)) ?? [],
    save: (sessionID, messages) => saveMessage(database, sessionID, messages),
    append: (sessionID, message) => appendMessage(database, sessionID, message),
    delete: (sessionID) => database.query((sql) => sql`delete from nexum_message_history where session_id = ${sessionID}`).then(() => undefined),
  }
}

/** 创建启动时标记 recovery_required 的 PostgreSQL Interaction Store。 */
export async function createPostgresInteractionStore(database: PostgresDatabase): Promise<NexumInteractionStore> {
  await database.query((sql) => sql`update nexum_interaction set status = 'recovery_required', updated_at = now(), payload = jsonb_set(jsonb_set(case when jsonb_typeof(payload) = 'object' then payload else '{}'::jsonb end, '{status}', to_jsonb('recovery_required'::text)), '{updatedAt}', to_jsonb(now()::text)) where status = 'pending'`)
  return {
    list: () => listPayloads<NexumInteractionRecord>(database, "nexum_interaction", "updated_at desc, request_id"),
    get: (requestID) => getPayload<NexumInteractionRecord>(database, "nexum_interaction", "request_id", requestID),
    save: (record) => saveInteraction(database, record),
    delete: (requestID) => database.query((sql) => sql`delete from nexum_interaction where request_id = ${requestID}`).then(() => undefined),
    deleteSession: (sessionID) => database.query((sql) => sql`delete from nexum_interaction where session_id = ${sessionID}`).then(() => undefined),
  }
}

/** 创建支持原子 claim/settle 的 PostgreSQL Execution Store。 */
export function createPostgresExecutionStore(database: PostgresDatabase): NexumExecutionStore {
  return {
    list: () => listPayloads<NexumExecutionRecord>(database, "nexum_execution", "updated_at asc, execution_id"),
    get: (executionID) => getPayload<NexumExecutionRecord>(database, "nexum_execution", "execution_id", executionID),
    claim: (input) => claimExecution(database, input),
    settle: (executionID, status, errorCode) => settleExecution(database, executionID, status, errorCode),
    deleteSession: (sessionID) => database.query((sql) => sql`delete from nexum_execution where session_id = ${sessionID}`).then(() => undefined),
  }
}

/** 创建使用 PostgreSQL JSONB payload 保存子代理目录的 Store。 */
export function createPostgresSubagentStore(database: PostgresDatabase): NexumSubagentStore {
  return {
    list: (parentSessionID) => listPayloads<NexumSubagentEntry>(database, "nexum_subagent", "updated_at desc, child_session_id", `parent_session_id = '${escapeLiteral(parentSessionID)}'`),
    listChildSessionIDs: () => listChildSessionIDs(database),
    get: (childSessionID) => getPayload<NexumSubagentEntry>(database, "nexum_subagent", "child_session_id", childSessionID),
    getByIdempotency: async (parentSessionID, idempotencyKey) => {
      const [row] = await database.query((sql) => sql`select payload from nexum_subagent where parent_session_id = ${parentSessionID} and idempotency_key = ${idempotencyKey}`) as unknown as PayloadRow[]
      return row ? parsePayload<NexumSubagentEntry>(row.payload) : undefined
    },
    save: (entry) => saveSubagent(database, entry),
    update: (childSessionID, entry) => updateSubagent(database, childSessionID, entry),
    delete: (childSessionID) => database.query((sql) => sql`delete from nexum_subagent where child_session_id = ${childSessionID}`).then(() => undefined),
  }
}

/** 查询全部 child Session ID，供顶级 Session 列表按持久化关系分层。 */
async function listChildSessionIDs(database: PostgresDatabase): Promise<readonly string[]> {
  const rows = await database.query((sql) => sql<{ readonly child_session_id: string }[]>`select child_session_id from nexum_subagent order by child_session_id limit ${MAX_RECORD_ROWS + 1}`)
  if (rows.length > MAX_RECORD_ROWS) throw new NexumPostgresPersistenceError("record_limit", "PostgreSQL subagent record limit exceeded")
  return rows.map((row) => row.child_session_id)
}

/** 查询单个 JSONB payload，并在没有记录时返回 undefined。 */
async function getPayload<T>(database: PostgresDatabase, table: string, keyColumn: string, key: string): Promise<T | undefined> {
  const [row] = await database.query((sql) => sql.unsafe(`select payload from ${table} where ${keyColumn} = $1`, [key])) as unknown as PayloadRow[]
  return row ? parsePayload<T>(row.payload) : undefined
}

/** 查询有界的 JSONB payload 列表。 */
async function listPayloads<T>(database: PostgresDatabase, table: string, orderBy: string, where?: string): Promise<readonly T[]> {
  const rows = await database.query((sql) => sql.unsafe(`select payload from ${table}${where ? ` where ${where}` : ""} order by ${orderBy} limit ${MAX_RECORD_ROWS + 1}`))
  if (rows.length > MAX_RECORD_ROWS) throw new NexumPostgresPersistenceError("record_limit", "PostgreSQL record limit exceeded")
  return (rows as unknown as PayloadRow[]).map((row) => parsePayload<T>(row.payload))
}

/** 保存子代理目录并同步数据库索引列，避免列表查询扫描全部 JSONB。 */
async function saveSubagent(database: PostgresDatabase, entry: NexumSubagentEntry): Promise<void> {
  const payload = serializeJson(entry)
  await database.query((sql) => sql`insert into nexum_subagent (child_session_id, parent_session_id, idempotency_key, status, payload, updated_at) values (${entry.childSessionID}, ${entry.parentSessionID}, ${entry.idempotencyKey ?? null}, ${entry.status}, ${payload}::jsonb, ${entry.updatedAt}) on conflict (child_session_id) do update set parent_session_id = excluded.parent_session_id, idempotency_key = excluded.idempotency_key, status = excluded.status, payload = excluded.payload, updated_at = excluded.updated_at`)
}

/** 更新已存在的子代理目录，缺失项由调用方按统一领域错误处理。 */
async function updateSubagent(database: PostgresDatabase, childSessionID: string, entry: NexumSubagentEntry): Promise<void> {
  const [row] = await database.query((sql) => sql`select child_session_id from nexum_subagent where child_session_id = ${childSessionID}`) as unknown as Array<{ child_session_id: string }>
  if (!row) throw new Error("子代理目录项不存在")
  await saveSubagent(database, entry)
}

/** 限制列表过滤条件只包含已验证的 Session 标识，表名和排序列仍由代码常量提供。 */
function escapeLiteral(value: string): string {
  return value.replaceAll("'", "''")
}

/** 读取 Session 列表并补齐旧记录缺失的 mode。 */
async function listSessions(database: PostgresDatabase): Promise<readonly SessionRecord[]> {
  const rows = await database.query((sql) => sql`select payload from nexum_session order by updated_at desc, id limit ${MAX_RECORD_ROWS + 1}`)
  if (rows.length > MAX_RECORD_ROWS) throw new NexumPostgresPersistenceError("record_limit", "PostgreSQL Session record limit exceeded")
  return (rows as unknown as PayloadRow[]).map((row) => normalizeSession(parsePayload<SessionRecord>(row.payload)))
}

/** 保存 Session，并以数据库唯一键保证重复写入幂等。 */
async function saveSession(database: PostgresDatabase, session: SessionRecord): Promise<void> {
  const payload = serializeJson(normalizeSession(session))
  await database.query((sql) => sql`insert into nexum_session (id, payload, updated_at) values (${session.sessionID}, ${payload}::jsonb, ${session.updatedAt}) on conflict (id) do update set payload = excluded.payload, updated_at = excluded.updated_at`)
}

/** 保存 MessageStore 的完整 canonical history 快照并递增 revision。 */
async function saveMessage(database: PostgresDatabase, sessionID: string, messages: readonly ModelMessage[]): Promise<void> {
  const payload = serializeJson(messages)
  await database.query((sql) => sql`insert into nexum_message_history (session_id, revision, payload, updated_at) values (${sessionID}, 1, ${payload}::jsonb, now()) on conflict (session_id) do update set revision = nexum_message_history.revision + 1, payload = excluded.payload, updated_at = excluded.updated_at`)
}

async function appendMessage(database: PostgresDatabase, sessionID: string, message: ModelMessage): Promise<boolean> {
  return database.transaction(async (sql) => {
    const [row] = await sql<{ payload: unknown }[]>`select payload from nexum_message_history where session_id = ${sessionID} for update`
    const current = row ? parsePayload<ModelMessage[]>(row.payload) : []
    if (hasMessageSource(current, message)) return false
    const next = [...current, message]
    const payload = serializeJson(next)
    await sql`insert into nexum_message_history (session_id, revision, payload, updated_at) values (${sessionID}, 1, ${payload}::jsonb, now()) on conflict (session_id) do update set revision = nexum_message_history.revision + 1, payload = excluded.payload, updated_at = excluded.updated_at`
    return true
  })
}

function hasMessageSource(messages: readonly ModelMessage[], message: ModelMessage): boolean {
  const sourceID = "sourceID" in message ? message.sourceID : undefined
  if (!sourceID) return false
  return messages.some((current) => "sourceID" in current && current.sourceID === sourceID)
}

/** 保存经过脱敏的 Interaction 记录。 */
async function saveInteraction(database: PostgresDatabase, record: NexumInteractionRecord): Promise<void> {
  const normalized = redactInteractionRecord(record)
  const payload = serializeJson(normalized)
  await database.query((sql) => sql`insert into nexum_interaction (request_id, session_id, status, payload, updated_at) values (${normalized.requestID}, ${normalized.sessionID}, ${normalized.status}, ${payload}::jsonb, ${normalized.updatedAt}) on conflict (request_id) do update set session_id = excluded.session_id, status = excluded.status, payload = excluded.payload, updated_at = excluded.updated_at`)
}

/** 在行锁保护下 claim Execution，确保并发调用得到连续 attempt。 */
async function claimExecution(database: PostgresDatabase, input: Parameters<NexumExecutionStore["claim"]>[0]): Promise<NexumExecutionRecord> {
  return database.transaction(async (sql) => {
    const timestamp = new Date().toISOString()
    const initial: NexumExecutionRecord = {
      executionID: input.executionID,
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
    const initialPayload = serializeJson(initial)
    const [row] = await sql<ExecutionRow[]>`insert into nexum_execution (execution_id, session_id, status, attempt, payload, updated_at) values (${input.executionID}, ${input.sessionID}, 'running', 1, ${initialPayload}::jsonb, ${timestamp}) on conflict (execution_id) do update set session_id = excluded.session_id, status = excluded.status, attempt = nexum_execution.attempt + 1, updated_at = excluded.updated_at returning payload, attempt`
    if (!row) throw new NexumPostgresPersistenceError("query_failed", "PostgreSQL execution claim returned no record")
    const current = parsePayload<NexumExecutionRecord>(row.payload)
    const record: NexumExecutionRecord = {
      ...current,
      sessionID: input.sessionID,
      mode: input.mode,
      status: "running",
      attempt: row.attempt,
      maxAttempts: input.maxAttempts,
      recoverable: true,
      updatedAt: timestamp,
      errorCode: undefined,
      ...(input.modelBindings ? { modelBindings: input.modelBindings } : {}),
    }
    await upsertExecution(sql, record)
    return record
  })
}

/** 在行锁保护下 settle Execution，并返回新的声明状态。 */
async function settleExecution(
  database: PostgresDatabase,
  executionID: string,
  status: Extract<NexumExecutionRecord["status"], "completed" | "failed" | "cancelled" | "recovery_waiting" | "recovery_exhausted">,
  errorCode?: NexumExecutionRecord["errorCode"],
): Promise<NexumExecutionRecord> {
  return database.transaction(async (sql) => {
    const [row] = await sql<PayloadRow[]>`select payload from nexum_execution where execution_id = ${executionID} for update`
    if (!row) throw new NexumPostgresPersistenceError("not_found", "Execution record not found")
    const current = parsePayload<NexumExecutionRecord>(row.payload)
    if (isNexumExecutionSettledStatus(current.status)) return current
    const updatedAt = new Date().toISOString()
    const taskCompletedAt = isNexumExecutionSettledStatus(status) ? updatedAt : undefined
    const taskElapsedMs = taskCompletedAt ? calculateNexumExecutionElapsedMs(current.taskStartedAt, taskCompletedAt) : undefined
    const record = {
      ...current,
      status,
      recoverable: status === "recovery_waiting",
      updatedAt,
      ...(taskCompletedAt && taskElapsedMs !== undefined ? { taskCompletedAt, taskElapsedMs } : {}),
      ...(errorCode ? { errorCode } : { errorCode: undefined }),
    }
    await upsertExecution(sql, record)
    return record
  })
}

/** 在当前事务内写入 Execution 的结构化索引和 JSONB 快照。 */
async function upsertExecution(sql: PostgresTransaction, record: NexumExecutionRecord): Promise<void> {
  const payload = serializeJson(record)
  await sql`insert into nexum_execution (execution_id, session_id, status, attempt, payload, updated_at) values (${record.executionID}, ${record.sessionID}, ${record.status}, ${record.attempt}, ${payload}::jsonb, ${record.updatedAt}) on conflict (execution_id) do update set session_id = excluded.session_id, status = excluded.status, attempt = excluded.attempt, payload = excluded.payload, updated_at = excluded.updated_at`
}

/** 将 Session 兼容字段归一化为当前 Runtime 读取形态。 */
function normalizeSession(session: SessionRecord): SessionRecord {
  return session.mode === "plan" ? session : { ...session, mode: "build" }
}

/** 对 Interaction 的展示字段执行与 SQLite 相同的敏感信息脱敏。 */
function redactInteractionRecord(record: NexumInteractionRecord): NexumInteractionRecord {
  if (record.kind === "permission") return { ...record, resource: redactNexumSensitiveText(record.resource), ...(record.reason === undefined ? {} : { reason: redactNexumSensitiveText(record.reason) }) }
  return { ...record, questions: record.questions.map((item) => ({ ...item, options: item.options.map((option) => ({ ...option, label: redactNexumSensitiveText(option.label), description: redactNexumSensitiveText(option.description) })) })) }
}

/** 将 JSON 值序列化为参数化 SQL 可接受的文本。 */
function serializeJson(value: unknown): string {
  const serialized = JSON.stringify(value)
  if (serialized === undefined) throw new NexumPostgresPersistenceError("invalid_payload", "PostgreSQL payload cannot be serialized")
  return serialized
}

/** 将 PostgreSQL.js 返回的 JSONB 对象或文本统一转换为目标类型。 */
function parsePayload<T>(value: unknown): T {
  return typeof value === "string" ? JSON.parse(value) as T : value as T
}

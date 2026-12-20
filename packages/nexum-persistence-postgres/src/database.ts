import postgres, { type Sql, type TransactionSql } from "postgres"
import { NexumSessionError } from "@nexum/core"
import { NexumPostgresPersistenceError } from "./errors.ts"

export type PostgresSql = Sql
export type PostgresTransaction = TransactionSql

const DEFAULT_MAX_CONNECTIONS = 10
const DEFAULT_CONNECT_TIMEOUT_MS = 10_000
const DEFAULT_QUERY_TIMEOUT_MS = 30_000
const DEFAULT_TRANSACTION_TIMEOUT_MS = 30_000
const DEFAULT_CLOSE_TIMEOUT_MS = 5_000
const MIN_TIMEOUT_SECONDS = 1

/** PostgreSQL 连接池和操作边界配置。 */
export interface PostgresDatabaseOptions {
  readonly databaseUrl?: string
  readonly maxConnections?: number
  readonly connectTimeoutMs?: number
  readonly queryTimeoutMs?: number
  readonly transactionTimeoutMs?: number
  readonly closeTimeoutMs?: number
}

/** PostgreSQL 数据库封装，统一管理查询、事务和关闭生命周期。 */
export interface PostgresDatabase {
  readonly query: <T>(operation: (sql: PostgresSql) => Promise<T>) => Promise<T>
  readonly transaction: <T>(operation: (sql: PostgresTransaction) => Promise<T>) => Promise<T>
  readonly close: () => Promise<void>
}

/**
 * 创建并检查 PostgreSQL 连接池。
 *
 * @param options - 连接池、超时和数据库连接串配置
 * @returns 已完成连接检查的 PostgreSQL 数据库封装
 * @throws NexumPostgresPersistenceError - 配置无效或数据库不可用时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-05
 */
export async function createPostgresDatabase(options: PostgresDatabaseOptions): Promise<PostgresDatabase> {
  const databaseUrl = requireDatabaseUrl(options.databaseUrl)
  const values = resolveOptions(options)
  const sql = createSqlClient(databaseUrl, values)
  await verifyConnection(sql, values)
  return composeDatabase(sql, values)
}

/** 创建隐藏通知输出且使用有界连接数的 Postgres.js 客户端。 */
function createSqlClient(databaseUrl: string, values: ResolvedOptions): PostgresSql {
  return postgres(databaseUrl, {
    max: values.maxConnections,
    connect_timeout: toSeconds(values.connectTimeoutMs),
    connection: { statement_timeout: values.queryTimeoutMs },
    onnotice: () => undefined,
  })
}

/** 校验数据库连接，并在启动失败时释放已创建的客户端。 */
async function verifyConnection(sql: PostgresSql, values: ResolvedOptions): Promise<void> {
  try {
    await withTimeout(() => sql`select 1`, values.connectTimeoutMs, "connection_failed")
  } catch (error) {
    const failure = mapPostgresError("connection_failed", "PostgreSQL connection failed", error)
    await Promise.allSettled([closeSql(sql, values.closeTimeoutMs)])
    throw failure
  }
}

/** 把驱动客户端组合成带关闭状态保护的数据库操作边界。 */
function composeDatabase(sql: PostgresSql, values: ResolvedOptions): PostgresDatabase {
  const state = { closed: false }
  return {
    query: <T>(operation: (client: PostgresSql) => Promise<T>) => runQuery(sql, values, state, operation),
    transaction: <T>(operation: (client: PostgresTransaction) => Promise<T>) => runTransaction(sql, values, state, operation),
    close: () => closeDatabase(sql, values, state),
  }
}

/** 执行一个有查询超时和稳定错误映射的查询。 */
async function runQuery<T>(
  sql: PostgresSql,
  values: ResolvedOptions,
  state: DatabaseState,
  operation: (client: PostgresSql) => Promise<T>,
): Promise<T> {
  ensureOpen(state)
  return withTimeout(() => operation(sql), values.queryTimeoutMs, "query_timeout").catch((error) => {
    throw mapPostgresError("query_failed", "PostgreSQL query failed", error)
  })
}

/** 执行一个有事务超时和稳定错误映射的事务。 */
async function runTransaction<T>(
  sql: PostgresSql,
  values: ResolvedOptions,
  state: DatabaseState,
  operation: (client: PostgresTransaction) => Promise<T>,
): Promise<T> {
  ensureOpen(state)
  const result = await withTimeout(() => sql.begin(operation), values.transactionTimeoutMs, "transaction_timeout").catch((error) => {
    if (error instanceof NexumSessionError) throw error
    throw mapPostgresError("transaction_failed", "PostgreSQL transaction failed", error)
  })
  return result as T
}

/** 关闭连接池并拒绝后续数据库操作。 */
async function closeDatabase(sql: PostgresSql, values: ResolvedOptions, state: DatabaseState): Promise<void> {
  if (state.closed) return
  state.closed = true
  await closeSql(sql, values.closeTimeoutMs)
}

/** 在关闭状态下拒绝新的数据库操作。 */
function ensureOpen(state: DatabaseState): void {
  if (state.closed) throw new NexumPostgresPersistenceError("closed", "PostgreSQL persistence is closed")
}

/** 读取并校验必填的 PostgreSQL 连接串。 */
function requireDatabaseUrl(databaseUrl: string | undefined): string {
  const normalized = databaseUrl?.trim()
  if (!normalized) throw new NexumPostgresPersistenceError("invalid_config", "PostgreSQL databaseUrl is required")
  return normalized
}

/** 解析连接池配置并补齐安全默认值。 */
function resolveOptions(options: PostgresDatabaseOptions): ResolvedOptions {
  return {
    maxConnections: positiveInteger(options.maxConnections, DEFAULT_MAX_CONNECTIONS),
    connectTimeoutMs: positiveInteger(options.connectTimeoutMs, DEFAULT_CONNECT_TIMEOUT_MS),
    queryTimeoutMs: positiveInteger(options.queryTimeoutMs, DEFAULT_QUERY_TIMEOUT_MS),
    transactionTimeoutMs: positiveInteger(options.transactionTimeoutMs, DEFAULT_TRANSACTION_TIMEOUT_MS),
    closeTimeoutMs: positiveInteger(options.closeTimeoutMs, DEFAULT_CLOSE_TIMEOUT_MS),
  }
}

/** 约束数值配置为正整数，避免无界或立即超时的连接池。 */
function positiveInteger(value: number | undefined, fallback: number): number {
  if (value === undefined) return fallback
  if (!Number.isInteger(value) || value <= 0) {
    throw new NexumPostgresPersistenceError("invalid_config", "PostgreSQL timeout and pool options must be positive integers")
  }
  return value
}

/** 把毫秒超时转换为 Postgres.js 使用的秒数。 */
function toSeconds(timeoutMs: number): number {
  return Math.max(MIN_TIMEOUT_SECONDS, Math.ceil(timeoutMs / 1000))
}

/** 关闭 Postgres.js 客户端，并将驱动错误转换为稳定错误。 */
async function closeSql(sql: PostgresSql, timeoutMs: number): Promise<void> {
  await sql.end({ timeout: toSeconds(timeoutMs) }).catch((error) => {
    throw mapPostgresError("close_failed", "PostgreSQL persistence close failed", error)
  })
}

/** 对连接、查询和事务操作增加应用层超时边界。 */
async function withTimeout<T>(
  operation: () => Promise<T>,
  timeoutMs: number,
  code: "connection_failed" | "query_timeout" | "transaction_timeout",
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new NexumPostgresPersistenceError(code, `PostgreSQL operation timed out after ${timeoutMs}ms`)), timeoutMs)
  })
  try {
    return await Promise.race([operation(), timeout])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** 将驱动异常转换为不暴露连接信息的稳定持久化错误。 */
function mapPostgresError(
  code: NexumPostgresPersistenceError["code"],
  message: string,
  error: unknown,
): NexumPostgresPersistenceError {
  if (error instanceof NexumPostgresPersistenceError) return error
  return new NexumPostgresPersistenceError(code, message, { cause: error })
}

interface ResolvedOptions {
  readonly maxConnections: number
  readonly connectTimeoutMs: number
  readonly queryTimeoutMs: number
  readonly transactionTimeoutMs: number
  readonly closeTimeoutMs: number
}

interface DatabaseState {
  closed: boolean
}

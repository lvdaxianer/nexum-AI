/** Nexum 通知中心的 PostgreSQL 存储实现。 */

import { randomUUID } from "node:crypto"
import {
  NEXUM_NOTIFICATION_CATEGORIES,
  NEXUM_NOTIFICATION_DEFAULT_LIMIT,
  NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT,
  NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
  NEXUM_NOTIFICATION_MAX_LIMIT,
  NEXUM_NOTIFICATION_SEVERITIES,
  NexumNotificationStoreError,
} from "@nexum/core"
import type {
  NexumNotification,
  NexumNotificationCategory,
  NexumNotificationCreateInput,
  NexumNotificationFilter,
  NexumNotificationPreference,
  NexumNotificationPreferenceUpdate,
  NexumNotificationSeverity,
  NexumNotificationStore,
  NexumNotificationStorePage,
  NexumNotificationStoreQuery,
} from "@nexum/core"
import type { PostgresDatabase, PostgresSql } from "./database.ts"
import { NexumPostgresPersistenceError } from "./errors.ts"

/**
 * 创建使用 PostgreSQL 表与部分唯一索引的通知 Store。
 *
 * 语义与 `packages/nexum-persistence/src/notification-store.ts` 的 memory/file 实现一致。
 * `NexumNotificationStoreError` 只在数据库调用之外抛出，避免被查询边界包装成持久化错误。
 */
export function createPostgresNotificationStore(database: PostgresDatabase): NexumNotificationStore {
  return {
    async list(query: NexumNotificationStoreQuery): Promise<NexumNotificationStorePage> {
      const limit = resolveLimit(query.limit)
      const page = await database.query(async (sql) => {
        const conditions = notificationConditions(sql, query.recipientID, query.filter)
        const [count] = await sql<{ count: number }[]>`
          select count(*)::int as count from nexum_notification where ${conditions}
        `
        const cursor = query.cursor === undefined ? undefined : await selectCursor(sql, conditions, query.cursor)
        if (query.cursor !== undefined && cursor === undefined) return undefined
        const rows = await sql<NotificationRow[]>`
          select notification_id, recipient_id, category, severity, title, body, session_id, source_type, source_id, dedupe_key, created_at, updated_at, read_at
          from nexum_notification
          where ${conditions}${cursor === undefined ? sql`` : sql` and (created_at, notification_id) < (${cursor.created_at}, ${cursor.notification_id})`}
          order by created_at desc, notification_id desc
          limit ${limit + 1}
        `
        return { total: count?.count ?? 0, rows }
      })
      if (page === undefined) throw new NexumNotificationStoreError("invalid_cursor")
      const items = page.rows.slice(0, limit).map(toNotification)
      const lastItem = items.at(-1)
      return {
        items,
        total: page.total,
        ...(lastItem && page.rows.length > limit ? { nextCursor: lastItem.notificationID } : {}),
      }
    },
    async get(notificationID) {
      const [row] = await database.query((sql) => sql<NotificationRow[]>`
        select notification_id, recipient_id, category, severity, title, body, session_id, source_type, source_id, dedupe_key, created_at, updated_at, read_at
        from nexum_notification
        where notification_id = ${notificationID}
      `)
      return row ? toNotification(row) : undefined
    },
    async create(input: NexumNotificationCreateInput) {
      const recipientID = input.recipientID ?? NEXUM_NOTIFICATION_DEFAULT_RECIPIENT
      const dedupeKey = hasDedupeKey(input.dedupeKey) ? input.dedupeKey : undefined
      const existing = dedupeKey === undefined ? undefined : await findByDedupeKey(database, recipientID, dedupeKey)
      if (existing) return existing
      const now = new Date().toISOString()
      const [row] = await database.query((sql) => sql<NotificationRow[]>`
        insert into nexum_notification (notification_id, recipient_id, category, severity, title, body, session_id, source_type, source_id, dedupe_key, created_at, updated_at)
        values (${randomUUID()}, ${recipientID}, ${input.category}, ${input.severity}, ${input.title}, ${input.body}, ${input.sessionID ?? null}, ${input.sourceType ?? null}, ${input.sourceID ?? null}, ${dedupeKey ?? null}, ${now}, ${now})
        on conflict (recipient_id, dedupe_key) where dedupe_key is not null do nothing
        returning notification_id, recipient_id, category, severity, title, body, session_id, source_type, source_id, dedupe_key, created_at, updated_at, read_at
      `)
      if (row) return toNotification(row)
      const conflict = dedupeKey === undefined ? undefined : await findByDedupeKey(database, recipientID, dedupeKey)
      if (conflict) return conflict
      throw new NexumPostgresPersistenceError("not_found", "通知去重冲突后未找到既有记录")
    },
    async update(notification) {
      const [row] = await database.query((sql) => sql<NotificationRow[]>`
        insert into nexum_notification (notification_id, recipient_id, category, severity, title, body, session_id, source_type, source_id, dedupe_key, created_at, updated_at, read_at)
        values (${notification.notificationID}, ${notification.recipientID}, ${notification.category}, ${notification.severity}, ${notification.title}, ${notification.body}, ${notification.sessionID ?? null}, ${notification.sourceType ?? null}, ${notification.sourceID ?? null}, ${dedupeKeyColumn(notification.dedupeKey)}, ${notification.createdAt}, ${notification.updatedAt}, ${notification.readAt ?? null})
        on conflict (notification_id) do update set
          recipient_id = excluded.recipient_id,
          category = excluded.category,
          severity = excluded.severity,
          title = excluded.title,
          body = excluded.body,
          session_id = excluded.session_id,
          source_type = excluded.source_type,
          source_id = excluded.source_id,
          dedupe_key = excluded.dedupe_key,
          created_at = excluded.created_at,
          updated_at = excluded.updated_at,
          read_at = excluded.read_at
        returning notification_id, recipient_id, category, severity, title, body, session_id, source_type, source_id, dedupe_key, created_at, updated_at, read_at
      `)
      if (!row) throw new NexumPostgresPersistenceError("not_found", "通知写入未返回记录")
      return toNotification(row)
    },
    async delete(notificationID) {
      const rows = await database.query((sql) => sql<{ notification_id: string }[]>`
        delete from nexum_notification where notification_id = ${notificationID} returning notification_id
      `)
      return rows.length > 0
    },
    async unreadCount(recipientID) {
      const [row] = await database.query((sql) => sql<{ count: number }[]>`
        select count(*)::int as count from nexum_notification where recipient_id = ${recipientID} and read_at is null
      `)
      return row?.count ?? 0
    },
    async markAllRead(recipientID, options) {
      const rows = await database.query((sql) => sql<{ notification_id: string }[]>`
        update nexum_notification
        set read_at = ${options.readAt}, updated_at = ${options.readAt}
        where read_at is null and ${notificationConditions(sql, recipientID, options.filter)}
        returning notification_id
      `)
      return rows.length
    },
    async getPreference(recipientID) {
      return readPreference(database, recipientID)
    },
    async updatePreference(recipientID, update: NexumNotificationPreferenceUpdate) {
      const current = await readPreference(database, recipientID)
      const preference: NexumNotificationPreference = {
        recipientID,
        mutedCategories: uniqueCategories(update.mutedCategories ?? current.mutedCategories),
        mutedSeverities: uniqueSeverities(update.mutedSeverities ?? current.mutedSeverities),
        realtimeEnabled: update.realtimeEnabled ?? current.realtimeEnabled,
        updatedAt: new Date().toISOString(),
      }
      const [row] = await database.query((sql) => sql<PreferenceRow[]>`
        insert into nexum_notification_preference (recipient_id, muted_categories, muted_severities, realtime_enabled, updated_at)
        values (${recipientID}, ${sql.json(preference.mutedCategories)}, ${sql.json(preference.mutedSeverities)}, ${preference.realtimeEnabled}, ${preference.updatedAt})
        on conflict (recipient_id) do update set
          muted_categories = excluded.muted_categories,
          muted_severities = excluded.muted_severities,
          realtime_enabled = excluded.realtime_enabled,
          updated_at = excluded.updated_at
        returning recipient_id, muted_categories, muted_severities, realtime_enabled, updated_at
      `)
      if (!row) throw new NexumPostgresPersistenceError("not_found", "通知偏好写入未返回记录")
      return toPreference(row)
    },
    async deleteBySession(sessionID) {
      await database.query((sql) => sql`delete from nexum_notification where session_id = ${sessionID}`)
    },
  }
}

interface NotificationRow {
  readonly notification_id: string
  readonly recipient_id: string
  readonly category: NexumNotificationCategory
  readonly severity: NexumNotificationSeverity
  readonly title: string
  readonly body: string
  readonly session_id: string | null
  readonly source_type: string | null
  readonly source_id: string | null
  readonly dedupe_key: string | null
  readonly created_at: string
  readonly updated_at: string
  readonly read_at: string | null
}

interface PreferenceRow {
  readonly recipient_id: string
  readonly muted_categories: unknown
  readonly muted_severities: unknown
  readonly realtime_enabled: boolean
  readonly updated_at: string
}

/** 组装 recipient 与 filter 的 where 片段，list 与 markAllRead 共用同一套匹配语义。 */
function notificationConditions(sql: PostgresSql, recipientID: string, filter: NexumNotificationFilter | undefined) {
  const conditions = [sql`recipient_id = ${recipientID}`]
  if (filter?.status === "unread") conditions.push(sql`read_at is null`)
  if (filter?.status === "read") conditions.push(sql`read_at is not null`)
  if (filter?.category !== undefined) conditions.push(sql`category = ${filter.category}`)
  if (filter?.severity !== undefined) conditions.push(sql`severity = ${filter.severity}`)
  if (filter?.sessionID !== undefined) conditions.push(sql`session_id = ${filter.sessionID}`)
  return conditions.reduce((left, right) => sql`${left} and ${right}`)
}

/** 定位游标记录在匹配集合中的排序位置；游标必须属于同一 recipient 且满足 filter。 */
async function selectCursor(sql: PostgresSql, conditions: ReturnType<typeof notificationConditions>, cursor: string) {
  const [row] = await sql<{ created_at: string; notification_id: string }[]>`
    select created_at, notification_id from nexum_notification where ${conditions} and notification_id = ${cursor}
  `
  return row
}

async function findByDedupeKey(
  database: PostgresDatabase,
  recipientID: string,
  dedupeKey: string,
): Promise<NexumNotification | undefined> {
  const [row] = await database.query((sql) => sql<NotificationRow[]>`
    select notification_id, recipient_id, category, severity, title, body, session_id, source_type, source_id, dedupe_key, created_at, updated_at, read_at
    from nexum_notification
    where recipient_id = ${recipientID} and dedupe_key = ${dedupeKey}
  `)
  return row ? toNotification(row) : undefined
}

async function readPreference(database: PostgresDatabase, recipientID: string): Promise<NexumNotificationPreference> {
  const [row] = await database.query((sql) => sql<PreferenceRow[]>`
    select recipient_id, muted_categories, muted_severities, realtime_enabled, updated_at
    from nexum_notification_preference
    where recipient_id = ${recipientID}
  `)
  return row ? toPreference(row) : defaultPreference(recipientID)
}

function toNotification(row: NotificationRow): NexumNotification {
  return {
    notificationID: row.notification_id,
    recipientID: row.recipient_id,
    category: row.category,
    severity: row.severity,
    title: row.title,
    body: row.body,
    ...(row.session_id !== null ? { sessionID: row.session_id } : {}),
    ...(row.source_type !== null ? { sourceType: row.source_type } : {}),
    ...(row.source_id !== null ? { sourceID: row.source_id } : {}),
    ...(row.dedupe_key !== null ? { dedupeKey: row.dedupe_key } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.read_at !== null ? { readAt: row.read_at } : {}),
  }
}

function toPreference(row: PreferenceRow): NexumNotificationPreference {
  return {
    recipientID: row.recipient_id,
    mutedCategories: readCategories(row.muted_categories),
    mutedSeverities: readSeverities(row.muted_severities),
    realtimeEnabled: row.realtime_enabled,
    updatedAt: row.updated_at,
  }
}

/** JSONB 列由驱动解析为数组；TEXT 变体仍需自行解析，统一在此收敛为强类型数组。 */
function readCategories(value: unknown): readonly NexumNotificationCategory[] {
  const parsed: unknown = typeof value === "string" ? JSON.parse(value) : value
  if (!Array.isArray(parsed)) return []
  return uniqueCategories(parsed)
}

function readSeverities(value: unknown): readonly NexumNotificationSeverity[] {
  const parsed: unknown = typeof value === "string" ? JSON.parse(value) : value
  if (!Array.isArray(parsed)) return []
  return uniqueSeverities(parsed)
}

function defaultPreference(recipientID: string): NexumNotificationPreference {
  return {
    recipientID,
    mutedCategories: [],
    mutedSeverities: [],
    realtimeEnabled: true,
    updatedAt: NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT,
  }
}

function uniqueCategories(values: readonly unknown[]): readonly NexumNotificationCategory[] {
  return Array.from(new Set(values)).filter((value): value is NexumNotificationCategory =>
    typeof value === "string" && NEXUM_NOTIFICATION_CATEGORIES.some((category) => category === value),
  )
}

function uniqueSeverities(values: readonly unknown[]): readonly NexumNotificationSeverity[] {
  return Array.from(new Set(values)).filter((value): value is NexumNotificationSeverity =>
    typeof value === "string" && NEXUM_NOTIFICATION_SEVERITIES.some((severity) => severity === value),
  )
}

function resolveLimit(limit: number | undefined): number {
  if (limit === undefined) return NEXUM_NOTIFICATION_DEFAULT_LIMIT
  if (!Number.isInteger(limit) || limit <= 0) throw new NexumNotificationStoreError("invalid_input", "通知分页 limit 必须是正整数")
  return Math.min(limit, NEXUM_NOTIFICATION_MAX_LIMIT)
}

function hasDedupeKey(dedupeKey: string | undefined): dedupeKey is string {
  return dedupeKey !== undefined && dedupeKey !== ""
}

/**
 * 空字符串 dedupeKey 在 memory/file 实现中不参与去重。
 * 部分唯一索引 `WHERE dedupe_key IS NOT NULL` 会把它当成真实 key，因此落库时归一为 NULL。
 */
function dedupeKeyColumn(dedupeKey: string | undefined): string | null {
  return hasDedupeKey(dedupeKey) ? dedupeKey : null
}

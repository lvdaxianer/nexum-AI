/** Nexum 通知中心的 SQLite 专用表存储实现。 */

import { randomUUID } from "node:crypto"
import type { Database } from "bun:sqlite"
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
  NexumNotificationPreference,
  NexumNotificationPreferenceUpdate,
  NexumNotificationSeverity,
  NexumNotificationStore,
  NexumNotificationStorePage,
  NexumNotificationStoreQuery,
} from "@nexum/core"

interface NotificationRow {
  readonly notification_id: string
  readonly recipient_id: string
  readonly category: string
  readonly severity: string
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
  readonly muted_categories: string
  readonly muted_severities: string
  readonly realtime_enabled: number
  readonly updated_at: string
}

type FilterParams = {
  $recipientID: string
  $status: string | null
  $category: string | null
  $severity: string | null
  $sessionID: string | null
}

interface Cursor {
  readonly notificationID: string
  readonly createdAt: string
}

const NOTIFICATION_COLUMNS = `notification_id, recipient_id, category, severity, title, body,
  session_id, source_type, source_id, dedupe_key, created_at, updated_at, read_at`

const FILTER_PREDICATE = `recipient_id = $recipientID
  AND ($status IS NULL OR ($status = 'unread' AND read_at IS NULL) OR ($status = 'read' AND read_at IS NOT NULL))
  AND ($category IS NULL OR category = $category)
  AND ($severity IS NULL OR severity = $severity)
  AND ($sessionID IS NULL OR session_id = $sessionID)`

const ORDER_BY = "ORDER BY created_at DESC, notification_id DESC"

const PREFERENCE_COLUMNS = "recipient_id, muted_categories, muted_severities, realtime_enabled, updated_at"

/** 创建基于 `nexum_notification` / `nexum_notification_preference` 专用表的通知 Store。 */
export function createSqliteNotificationStore(database: Database): NexumNotificationStore {
  return {
    async list(query: NexumNotificationStoreQuery): Promise<NexumNotificationStorePage> {
      const limit = resolveLimit(query.limit)
      const params = filterParams(query)
      const total = countNotifications(database, params)
      const cursor = query.cursor === undefined ? undefined : resolveCursor(database, params, query.cursor)
      const rows = readPageRows(database, params, limit + 1, cursor)
      const items = rows.slice(0, limit).map(toNotification)
      const lastItem = items.at(-1)
      return {
        items,
        total,
        ...(rows.length > limit && lastItem ? { nextCursor: lastItem.notificationID } : {}),
      }
    },
    async get(notificationID) {
      const row = database
        .query(`SELECT ${NOTIFICATION_COLUMNS} FROM nexum_notification WHERE notification_id = $notificationID`)
        .get({ $notificationID: notificationID }) as NotificationRow | null
      return row === null ? undefined : toNotification(row)
    },
    async create(input: NexumNotificationCreateInput) {
      return database.transaction(() => {
        const recipientID = input.recipientID ?? NEXUM_NOTIFICATION_DEFAULT_RECIPIENT
        const dedupeKey = normalizeDedupeKey(input.dedupeKey)
        if (dedupeKey !== undefined) {
          const existing = database
            .query(`SELECT ${NOTIFICATION_COLUMNS} FROM nexum_notification WHERE recipient_id = $recipientID AND dedupe_key = $dedupeKey`)
            .get({ $recipientID: recipientID, $dedupeKey: dedupeKey }) as NotificationRow | null
          if (existing !== null) return toNotification(existing)
        }
        const now = new Date().toISOString()
        const notification: NexumNotification = {
          notificationID: randomUUID(),
          recipientID,
          category: input.category,
          severity: input.severity,
          title: input.title,
          body: input.body,
          ...(input.sessionID !== undefined ? { sessionID: input.sessionID } : {}),
          ...(input.sourceType !== undefined ? { sourceType: input.sourceType } : {}),
          ...(input.sourceID !== undefined ? { sourceID: input.sourceID } : {}),
          ...(dedupeKey !== undefined ? { dedupeKey } : {}),
          createdAt: now,
          updatedAt: now,
        }
        writeNotification(database, notification)
        return notification
      })()
    },
    async update(notification) {
      writeNotification(database, notification)
      return notification
    },
    async delete(notificationID) {
      const changes = database
        .query("DELETE FROM nexum_notification WHERE notification_id = $notificationID")
        .run({ $notificationID: notificationID }).changes
      return changes > 0
    },
    async unreadCount(recipientID) {
      const row = database
        .query("SELECT COUNT(*) AS unread_count FROM nexum_notification WHERE recipient_id = $recipientID AND read_at IS NULL")
        .get({ $recipientID: recipientID }) as { readonly unread_count: number }
      return row.unread_count
    },
    async markAllRead(recipientID, options) {
      const filter = options.filter
      const changes = database
        .query(`UPDATE nexum_notification
          SET read_at = $readAt, updated_at = $readAt
          WHERE recipient_id = $recipientID
            AND read_at IS NULL
            AND ($status IS NULL OR $status = 'unread')
            AND ($category IS NULL OR category = $category)
            AND ($severity IS NULL OR severity = $severity)
            AND ($sessionID IS NULL OR session_id = $sessionID)`)
        .run({
          $readAt: options.readAt,
          $recipientID: recipientID,
          $status: filter?.status ?? null,
          $category: filter?.category ?? null,
          $severity: filter?.severity ?? null,
          $sessionID: filter?.sessionID ?? null,
        }).changes
      return changes
    },
    async getPreference(recipientID) {
      return readPreference(database, recipientID) ?? defaultPreference(recipientID)
    },
    async updatePreference(recipientID, update: NexumNotificationPreferenceUpdate) {
      return database.transaction(() => {
        const current = readPreference(database, recipientID) ?? defaultPreference(recipientID)
        const preference: NexumNotificationPreference = {
          recipientID,
          mutedCategories: uniqueCategories(update.mutedCategories ?? current.mutedCategories),
          mutedSeverities: uniqueSeverities(update.mutedSeverities ?? current.mutedSeverities),
          realtimeEnabled: update.realtimeEnabled ?? current.realtimeEnabled,
          updatedAt: new Date().toISOString(),
        }
        database
          .query(`INSERT INTO nexum_notification_preference (${PREFERENCE_COLUMNS})
            VALUES ($recipientID, $mutedCategories, $mutedSeverities, $realtimeEnabled, $updatedAt)
            ON CONFLICT(recipient_id) DO UPDATE SET
              muted_categories = excluded.muted_categories,
              muted_severities = excluded.muted_severities,
              realtime_enabled = excluded.realtime_enabled,
              updated_at = excluded.updated_at`)
          .run({
            $recipientID: recipientID,
            $mutedCategories: JSON.stringify(preference.mutedCategories),
            $mutedSeverities: JSON.stringify(preference.mutedSeverities),
            $realtimeEnabled: preference.realtimeEnabled ? 1 : 0,
            $updatedAt: preference.updatedAt,
          })
        return preference
      })()
    },
    async deleteBySession(sessionID) {
      database.query("DELETE FROM nexum_notification WHERE session_id = $sessionID").run({ $sessionID: sessionID })
    },
  }
}

function resolveLimit(limit: number | undefined): number {
  if (limit === undefined) return NEXUM_NOTIFICATION_DEFAULT_LIMIT
  if (!Number.isInteger(limit) || limit <= 0) throw new NexumNotificationStoreError("invalid_input", "通知分页 limit 必须是正整数")
  return Math.min(limit, NEXUM_NOTIFICATION_MAX_LIMIT)
}

function filterParams(query: NexumNotificationStoreQuery): FilterParams {
  const filter = query.filter
  return {
    $recipientID: query.recipientID,
    $status: filter?.status ?? null,
    $category: filter?.category ?? null,
    $severity: filter?.severity ?? null,
    $sessionID: filter?.sessionID ?? null,
  }
}

function countNotifications(database: Database, params: FilterParams): number {
  const row = database
    .query(`SELECT COUNT(*) AS matched_count FROM nexum_notification WHERE ${FILTER_PREDICATE}`)
    .get(params) as { readonly matched_count: number }
  return row.matched_count
}

/** 游标必须指向当前 recipient 与 filter 匹配的记录，否则抛 invalid_cursor。 */
function resolveCursor(database: Database, params: FilterParams, cursor: string): Cursor {
  const row = database
    .query(`SELECT notification_id, created_at FROM nexum_notification WHERE ${FILTER_PREDICATE} AND notification_id = $cursor`)
    .get({ ...params, $cursor: cursor }) as { readonly notification_id: string; readonly created_at: string } | null
  if (row === null) throw new NexumNotificationStoreError("invalid_cursor")
  return { notificationID: row.notification_id, createdAt: row.created_at }
}

function readPageRows(database: Database, params: FilterParams, limit: number, cursor: Cursor | undefined): NotificationRow[] {
  if (cursor === undefined) {
    return database
      .query(`SELECT ${NOTIFICATION_COLUMNS} FROM nexum_notification WHERE ${FILTER_PREDICATE} ${ORDER_BY} LIMIT $limit`)
      .all({ ...params, $limit: limit }) as NotificationRow[]
  }
  return database
    .query(`SELECT ${NOTIFICATION_COLUMNS} FROM nexum_notification
      WHERE ${FILTER_PREDICATE}
        AND (created_at < $cursorCreatedAt OR (created_at = $cursorCreatedAt AND notification_id < $cursorID))
      ${ORDER_BY} LIMIT $limit`)
    .all({ ...params, $limit: limit, $cursorCreatedAt: cursor.createdAt, $cursorID: cursor.notificationID }) as NotificationRow[]
}

function writeNotification(database: Database, notification: NexumNotification): void {
  database
    .query(`INSERT INTO nexum_notification (${NOTIFICATION_COLUMNS})
      VALUES ($notificationID, $recipientID, $category, $severity, $title, $body, $sessionID, $sourceType, $sourceID, $dedupeKey, $createdAt, $updatedAt, $readAt)
      ON CONFLICT(notification_id) DO UPDATE SET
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
        read_at = excluded.read_at`)
    .run({
      $notificationID: notification.notificationID,
      $recipientID: notification.recipientID,
      $category: notification.category,
      $severity: notification.severity,
      $title: notification.title,
      $body: notification.body,
      $sessionID: notification.sessionID ?? null,
      $sourceType: notification.sourceType ?? null,
      $sourceID: notification.sourceID ?? null,
      $dedupeKey: normalizeDedupeKey(notification.dedupeKey) ?? null,
      $createdAt: notification.createdAt,
      $updatedAt: notification.updatedAt,
      $readAt: notification.readAt ?? null,
    })
}

function toNotification(row: NotificationRow): NexumNotification {
  return {
    notificationID: row.notification_id,
    recipientID: row.recipient_id,
    category: row.category as NexumNotificationCategory,
    severity: row.severity as NexumNotificationSeverity,
    title: row.title,
    body: row.body,
    ...(row.session_id === null ? {} : { sessionID: row.session_id }),
    ...(row.source_type === null ? {} : { sourceType: row.source_type }),
    ...(row.source_id === null ? {} : { sourceID: row.source_id }),
    ...(row.dedupe_key === null ? {} : { dedupeKey: row.dedupe_key }),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.read_at === null ? {} : { readAt: row.read_at }),
  }
}

/** 空字符串 dedupeKey 视同未提供，避免与唯一部分索引冲突。 */
function normalizeDedupeKey(dedupeKey: string | undefined): string | undefined {
  if (dedupeKey === undefined || dedupeKey === "") return undefined
  return dedupeKey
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

function readPreference(database: Database, recipientID: string): NexumNotificationPreference | undefined {
  const row = database
    .query(`SELECT ${PREFERENCE_COLUMNS} FROM nexum_notification_preference WHERE recipient_id = $recipientID`)
    .get({ $recipientID: recipientID }) as PreferenceRow | null
  if (row === null) return undefined
  return {
    recipientID: row.recipient_id,
    mutedCategories: parseCategories(row.muted_categories),
    mutedSeverities: parseSeverities(row.muted_severities),
    realtimeEnabled: row.realtime_enabled !== 0,
    updatedAt: row.updated_at,
  }
}

function parseCategories(value: string): readonly NexumNotificationCategory[] {
  return uniqueCategories(JSON.parse(value) as readonly NexumNotificationCategory[])
}

function parseSeverities(value: string): readonly NexumNotificationSeverity[] {
  return uniqueSeverities(JSON.parse(value) as readonly NexumNotificationSeverity[])
}

function uniqueCategories(values: readonly NexumNotificationCategory[]): readonly NexumNotificationCategory[] {
  return Array.from(new Set(values)).filter((value) => NEXUM_NOTIFICATION_CATEGORIES.includes(value))
}

function uniqueSeverities(values: readonly NexumNotificationSeverity[]): readonly NexumNotificationSeverity[] {
  return Array.from(new Set(values)).filter((value) => NEXUM_NOTIFICATION_SEVERITIES.includes(value))
}

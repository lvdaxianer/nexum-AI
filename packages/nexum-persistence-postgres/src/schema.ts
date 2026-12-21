/** PostgreSQL 适配器为专用表预留的迁移契约。 */

export const NEXUM_POSTGRES_SESSION_SKILL_BINDING_SCHEMA = {
  table: "nexum_session_skill_binding",
  columns: {
    sessionID: "session_id",
    skillID: "skill_id",
    skillDigest: "skill_digest",
    status: "status",
    updatedAt: "updated_at",
  },
  primaryKey: ["session_id", "skill_id"],
} as const

/** version 4 migration 建立的通知表契约，时间列统一使用 TEXT 承载 ISO 字符串。 */
export const NEXUM_POSTGRES_NOTIFICATION_SCHEMA = {
  table: "nexum_notification",
  columns: {
    notificationID: "notification_id",
    recipientID: "recipient_id",
    category: "category",
    severity: "severity",
    title: "title",
    body: "body",
    sessionID: "session_id",
    sourceType: "source_type",
    sourceID: "source_id",
    dedupeKey: "dedupe_key",
    createdAt: "created_at",
    updatedAt: "updated_at",
    readAt: "read_at",
  },
  primaryKey: ["notification_id"],
  preferenceTable: "nexum_notification_preference",
  preferenceColumns: {
    recipientID: "recipient_id",
    mutedCategories: "muted_categories",
    mutedSeverities: "muted_severities",
    realtimeEnabled: "realtime_enabled",
    updatedAt: "updated_at",
  },
  preferencePrimaryKey: ["recipient_id"],
  dedupeIndex: {
    name: "nexum_notification_recipient_dedupe",
    columns: ["recipient_id", "dedupe_key"],
    predicate: "dedupe_key IS NOT NULL",
  },
  queryIndexes: [
    "nexum_notification_recipient_created",
    "nexum_notification_recipient_status",
    "nexum_notification_session_id",
  ],
} as const

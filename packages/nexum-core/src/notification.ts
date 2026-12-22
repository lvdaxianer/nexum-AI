export const NEXUM_NOTIFICATION_CATEGORIES = ["session", "subagent", "workspace", "plugin", "system"] as const
export type NexumNotificationCategory = (typeof NEXUM_NOTIFICATION_CATEGORIES)[number]

export const NEXUM_NOTIFICATION_SEVERITIES = ["info", "success", "warning", "error"] as const
export type NexumNotificationSeverity = (typeof NEXUM_NOTIFICATION_SEVERITIES)[number]

export const NEXUM_NOTIFICATION_STATUSES = ["unread", "read"] as const
export type NexumNotificationStatus = (typeof NEXUM_NOTIFICATION_STATUSES)[number]

export const NEXUM_NOTIFICATION_DEFAULT_RECIPIENT = "local"
export const NEXUM_NOTIFICATION_DEFAULT_LIMIT = 20
export const NEXUM_NOTIFICATION_MAX_LIMIT = 100
export const NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT = "1970-01-01T00:00:00.000Z"

export interface NexumNotification {
  readonly notificationID: string
  readonly recipientID: string
  readonly category: NexumNotificationCategory
  readonly severity: NexumNotificationSeverity
  readonly title: string
  readonly body: string
  readonly sessionID?: string
  readonly sourceType?: string
  readonly sourceID?: string
  readonly dedupeKey?: string
  readonly createdAt: string
  readonly updatedAt: string
  readonly readAt?: string
}

export interface NexumNotificationCreateInput {
  readonly recipientID?: string
  readonly category: NexumNotificationCategory
  readonly severity: NexumNotificationSeverity
  readonly title: string
  readonly body: string
  readonly sessionID?: string
  readonly sourceType?: string
  readonly sourceID?: string
  readonly dedupeKey?: string
}

export interface NexumNotificationFilter {
  readonly status?: NexumNotificationStatus
  readonly category?: NexumNotificationCategory
  readonly severity?: NexumNotificationSeverity
  readonly sessionID?: string
}

export interface NexumNotificationStoreQuery {
  readonly recipientID: string
  readonly filter?: NexumNotificationFilter
  /** 上一页最后一条的 notificationID */
  readonly cursor?: string
  readonly limit?: number
}

export interface NexumNotificationStorePage {
  readonly items: readonly NexumNotification[]
  readonly nextCursor?: string
  /** 满足 filter 的记录总数，不受 cursor/limit 影响 */
  readonly total: number
}

export interface NexumNotificationPage {
  readonly items: readonly NexumNotification[]
  readonly nextCursor?: string
  readonly unreadCount: number
  readonly total: number
}

export interface NexumNotificationPreference {
  readonly recipientID: string
  readonly mutedCategories: readonly NexumNotificationCategory[]
  readonly mutedSeverities: readonly NexumNotificationSeverity[]
  readonly realtimeEnabled: boolean
  readonly updatedAt: string
}

export interface NexumNotificationPreferenceUpdate {
  readonly mutedCategories?: readonly NexumNotificationCategory[]
  readonly mutedSeverities?: readonly NexumNotificationSeverity[]
  readonly realtimeEnabled?: boolean
}

export interface NexumNotificationCreateResult {
  readonly notification?: NexumNotification
  readonly suppressed: boolean
}

export type NexumNotificationEventType =
  | "notification.created"
  | "notification.updated"
  | "notification.deleted"
  | "notification.read_all"

export interface NexumNotificationEvent {
  readonly type: NexumNotificationEventType
  readonly recipientID: string
  readonly notificationID?: string
  readonly notification?: NexumNotification
  /** 仅 notification.read_all 使用，表示本次被标记已读的条数 */
  readonly updated?: number
  readonly occurredAt: string
}

export type NexumNotificationStoreErrorCode = "invalid_cursor" | "invalid_input"

const NEXUM_NOTIFICATION_STORE_ERROR_MESSAGES: Record<NexumNotificationStoreErrorCode, string> = {
  invalid_cursor: "通知分页游标无效",
  invalid_input: "通知存储输入无效",
}

/** 通知存储错误：invalid_cursor 由服务层转换为 400，invalid_input 表示存储入参非法 */
export class NexumNotificationStoreError extends Error {
  constructor(
    readonly code: NexumNotificationStoreErrorCode,
    message = NEXUM_NOTIFICATION_STORE_ERROR_MESSAGES[code],
  ) {
    super(message)
    this.name = "NexumNotificationStoreError"
  }
}

/**
 * 通知持久化端口：纯存储，不做偏好过滤、不做 recipientID 鉴权。
 *
 * - `list` 按 `createdAt DESC, notificationID DESC` 排序；`cursor` 指向的记录不存在时抛 `NexumNotificationStoreError("invalid_cursor")`。
 * - `create` 在相同 `recipientID + dedupeKey` 已存在时幂等返回既有记录，不新建。
 * - `markAllRead` 只更新 unread 且匹配 recipientID/filter 的记录，返回更新条数。
 * - `getPreference` 在偏好不存在时返回空屏蔽列表、`realtimeEnabled = true`、`updatedAt = NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT`。
 */
export interface NexumNotificationStore {
  readonly list: (query: NexumNotificationStoreQuery) => Promise<NexumNotificationStorePage>
  readonly get: (notificationID: string) => Promise<NexumNotification | undefined>
  readonly create: (input: NexumNotificationCreateInput) => Promise<NexumNotification>
  readonly update: (notification: NexumNotification) => Promise<NexumNotification>
  readonly delete: (notificationID: string) => Promise<boolean>
  readonly unreadCount: (recipientID: string) => Promise<number>
  readonly markAllRead: (
    recipientID: string,
    options: { readonly readAt: string; readonly filter?: NexumNotificationFilter },
  ) => Promise<number>
  readonly getPreference: (recipientID: string) => Promise<NexumNotificationPreference>
  readonly updatePreference: (recipientID: string, update: NexumNotificationPreferenceUpdate) => Promise<NexumNotificationPreference>
  readonly deleteBySession?: (sessionID: string) => Promise<void>
}

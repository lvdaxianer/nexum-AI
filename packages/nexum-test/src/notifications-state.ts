import type {
  NexumNotification,
  NexumNotificationCategory,
  NexumNotificationEventData,
  NexumNotificationListQuery,
  NexumNotificationPage,
  NexumNotificationSeverity,
  NexumNotificationStatus,
} from "@nexum/client"

/**
 * 通知中心前端纯函数状态层。
 *
 * 覆盖筛选与标签、列表 query 构造、列表排序/合并/去重/删除、未读计数、
 * 已读未读与删除的乐观更新，以及可回滚的 reducer。
 * 本模块不使用 JSX、DOM 或任何框架 API，可被 `bun test` 直接执行。
 */

/** 列表的状态筛选；`all` 表示不限制已读状态。 */
export type NotificationStatusFilter = "all" | "unread" | "read"

/** 通知中心当前的筛选条件；`category` / `severity` 省略表示不过滤。 */
export type NotificationCenterFilter = {
  readonly status: NotificationStatusFilter
  readonly category?: NexumNotificationCategory
  readonly severity?: NexumNotificationSeverity
}

export const DEFAULT_NOTIFICATION_FILTER = { status: "all" } as const

export const NOTIFICATION_CATEGORY_LABELS: Record<NexumNotificationCategory, string> = {
  session: "会话",
  subagent: "子代理",
  workspace: "工作区",
  plugin: "插件",
  system: "系统",
}

export const NOTIFICATION_SEVERITY_LABELS: Record<NexumNotificationSeverity, string> = {
  info: "信息",
  success: "成功",
  warning: "警告",
  error: "错误",
}

export const NOTIFICATION_STATUS_LABELS: Record<NexumNotificationStatus, string> = {
  unread: "未读",
  read: "已读",
}

/** 标签映射未命中时回退到原始取值，避免未知枚举导致面板渲染空文案。 */
export function notificationCategoryLabel(category: NexumNotificationCategory): string {
  return NOTIFICATION_CATEGORY_LABELS[category] ?? category
}

export function notificationSeverityLabel(severity: NexumNotificationSeverity): string {
  return NOTIFICATION_SEVERITY_LABELS[severity] ?? severity
}

export function notificationStatusLabel(status: NexumNotificationStatus): string {
  return NOTIFICATION_STATUS_LABELS[status] ?? status
}

/** 只在取值已定义时写入字段，保证 query 不携带 `undefined` 语义的键。 */
export function buildNotificationListQuery(
  filter: NotificationCenterFilter,
  cursor?: string,
): NexumNotificationListQuery {
  return {
    ...(filter.status === "all" ? {} : { status: filter.status }),
    ...(filter.category === undefined ? {} : { category: filter.category }),
    ...(filter.severity === undefined ? {} : { severity: filter.severity }),
    ...(cursor === undefined ? {} : { cursor }),
  }
}

export function isNotificationCenterFilterEmpty(filter: NotificationCenterFilter): boolean {
  return filter.status === "all" && filter.category === undefined && filter.severity === undefined
}

/** 服务端批量已读与事件应用使用的过滤条件（不含已读状态）。 */
export type NotificationMatchFilter = {
  readonly category?: NexumNotificationCategory
  readonly severity?: NexumNotificationSeverity
  readonly sessionID?: string
}

export function matchesNotificationFilter(notification: NexumNotification, filter: NotificationMatchFilter): boolean {
  if (filter.category !== undefined && notification.category !== filter.category) return false
  if (filter.severity !== undefined && notification.severity !== filter.severity) return false
  if (filter.sessionID !== undefined && notification.sessionID !== filter.sessionID) return false
  return true
}

/** 判断一条通知是否满足通知中心当前的筛选条件（含已读状态）。 */
export function matchesNotificationCenterFilter(
  notification: NexumNotification,
  filter: NotificationCenterFilter,
): boolean {
  if (filter.status === "unread" && notification.readAt !== undefined) return false
  if (filter.status === "read" && notification.readAt === undefined) return false
  return matchesNotificationFilter(notification, filter)
}

/** 按 `createdAt DESC, notificationID DESC` 排序，返回新数组且不修改入参。 */
export function sortNotifications(items: readonly NexumNotification[]): readonly NexumNotification[] {
  return [...items].sort(compareNotifications)
}

function compareNotifications(left: NexumNotification, right: NexumNotification): number {
  if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? 1 : -1
  if (left.notificationID === right.notificationID) return 0
  return left.notificationID < right.notificationID ? 1 : -1
}

export type NotificationPageMerge = {
  readonly items: readonly NexumNotification[]
  readonly nextCursor?: string
  readonly total: number
  readonly unreadCount: number
}

/**
 * 合并一页服务端结果：首页直接替换，`append` 时按 `notificationID` 去重后排序。
 * `total` / `unreadCount` 以服务端返回值为主，`nextCursor` 缺省即表示没有下一页。
 */
export function mergeNotificationPage(
  current: readonly NexumNotification[],
  page: NexumNotificationPage,
  append = false,
): NotificationPageMerge {
  const merged = append ? dedupeNotifications([...current, ...page.items]) : page.items
  return {
    items: sortNotifications(merged),
    ...(page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor }),
    total: page.total,
    unreadCount: page.unreadCount,
  }
}

/** 同一 `notificationID` 以后出现的记录为准，避免实时事件与分页结果重复插入。 */
function dedupeNotifications(items: readonly NexumNotification[]): readonly NexumNotification[] {
  const byID = new Map(items.map((item) => [item.notificationID, item] as const))
  return [...byID.values()]
}

export function upsertNotification(
  items: readonly NexumNotification[],
  notification: NexumNotification,
): readonly NexumNotification[] {
  const exists = items.some((item) => item.notificationID === notification.notificationID)
  if (!exists) return sortNotifications([...items, notification])
  return sortNotifications(
    items.map((item) => (item.notificationID === notification.notificationID ? notification : item)),
  )
}

export function removeNotification(
  items: readonly NexumNotification[],
  notificationID: string,
): readonly NexumNotification[] {
  return items.filter((item) => item.notificationID !== notificationID)
}

/** 未读判定统一以 `readAt === undefined` 为准。 */
export function countUnread(items: readonly NexumNotification[]): number {
  return items.filter((item) => item.readAt === undefined).length
}

/** 标记单条已读；`notificationID` 不存在时原样返回。 */
export function applyMarkRead(
  items: readonly NexumNotification[],
  notificationID: string,
  readAt: string,
  updatedAt: string,
): readonly NexumNotification[] {
  if (!items.some((item) => item.notificationID === notificationID)) return items
  return items.map((item) => (item.notificationID === notificationID ? { ...item, readAt, updatedAt } : item))
}

/** 标记单条未读；`notificationID` 不存在时原样返回。 */
export function applyMarkUnread(
  items: readonly NexumNotification[],
  notificationID: string,
  updatedAt: string,
): readonly NexumNotification[] {
  if (!items.some((item) => item.notificationID === notificationID)) return items
  return items.map((item) => (item.notificationID === notificationID ? withoutReadAt(item, updatedAt) : item))
}

/** 未读态必须真正移除 `readAt` 字段，否则 `countUnread` 与序列化结果都会保留旧值。 */
function withoutReadAt(notification: NexumNotification, updatedAt: string): NexumNotification {
  const { readAt: _readAt, ...rest } = notification
  return { ...rest, updatedAt }
}

/** 把匹配过滤条件的未读通知标记为已读，已读记录与不匹配记录保持原引用。 */
export function applyMarkAllRead(
  items: readonly NexumNotification[],
  updatedAt: string,
  filter: NotificationMatchFilter = {},
): readonly NexumNotification[] {
  return items.map((item) =>
    item.readAt !== undefined || !matchesNotificationFilter(item, filter)
      ? item
      : { ...item, readAt: updatedAt, updatedAt },
  )
}

/** SSE 事件名；协议包未向 Client 暴露对应类型，这里按 2.6 的事件契约声明。 */
export type NotificationEventType =
  | "notification.created"
  | "notification.updated"
  | "notification.deleted"
  | "notification.read_all"

export type NotificationCenterState = {
  readonly filter: NotificationCenterFilter
  readonly items: readonly NexumNotification[]
  readonly nextCursor?: string
  readonly total: number
  readonly unreadCount: number
  readonly loading: boolean
  readonly loadingMore: boolean
  readonly error?: string
  readonly announcement?: string
}

export function createNotificationCenterState(
  filter: NotificationCenterFilter = DEFAULT_NOTIFICATION_FILTER,
): NotificationCenterState {
  return { filter, items: [], total: 0, unreadCount: 0, loading: false, loadingMore: false }
}

/**
 * 把一条实时事件合并进当前状态。
 *
 * 事件只是增量提示：列表按 `notificationID` upsert，`total` 只在确实新增/移除了
 * 满足当前筛选条件的记录时调整，避免重复推送导致计数漂移。
 */
export function applyNotificationEventData(
  state: NotificationCenterState,
  eventType: NotificationEventType,
  data: NexumNotificationEventData,
): NotificationCenterState {
  switch (eventType) {
    case "notification.created":
    case "notification.updated": {
      if (!data.notification) return { ...state, unreadCount: data.unreadCount }
      return applyNotificationUpsert(state, data.notification, data.unreadCount)
    }
    case "notification.deleted": {
      if (!data.notificationID) return { ...state, unreadCount: data.unreadCount }
      return applyNotificationRemoval(state, data.notificationID, data.unreadCount)
    }
    case "notification.read_all":
      return applyReadAll(state, data.updated ?? 0, data.unreadCount, data.occurredAt)
  }
  return state
}

/** 列表按 `notificationID` upsert，并维护 `total` 与 `unreadCount`。 */
function applyNotificationUpsert(
  state: NotificationCenterState,
  notification: NexumNotification,
  unreadCount?: number,
): NotificationCenterState {
  const exists = state.items.some((item) => item.notificationID === notification.notificationID)
  const counted = !exists && matchesNotificationCenterFilter(notification, state.filter)
  return updateItems(
    state,
    upsertNotification(state.items, notification),
    unreadCount,
    counted ? state.total + 1 : state.total,
  )
}

/** 移除一条通知，并回收它占用的 `total`。 */
function applyNotificationRemoval(
  state: NotificationCenterState,
  notificationID: string,
  unreadCount?: number,
): NotificationCenterState {
  const existing = state.items.find((item) => item.notificationID === notificationID)
  const counted = existing !== undefined && matchesNotificationCenterFilter(existing, state.filter)
  return updateItems(
    state,
    removeNotification(state.items, notificationID),
    unreadCount,
    counted ? Math.max(0, state.total - 1) : state.total,
  )
}

/**
 * 全部已读：`updated === 0` 表示服务端没有任何记录变化，此时保持列表不动。
 * 已加载列表里可能包含服务端未更新的记录，这里按客户端可见范围保守置为已读。
 */
function applyReadAll(
  state: NotificationCenterState,
  updated: number,
  unreadCount: number,
  readAt: string,
): NotificationCenterState {
  if (updated === 0) return { ...state, unreadCount }
  return { ...state, items: applyMarkAllRead(state.items, readAt), unreadCount }
}

/** 服务端未提供 `unreadCount` 时，用列表内未读数的变化量推算全局未读数。 */
function updateItems(
  state: NotificationCenterState,
  items: readonly NexumNotification[],
  unreadCount?: number,
  total?: number,
): NotificationCenterState {
  return {
    ...state,
    items,
    unreadCount: unreadCount ?? Math.max(0, state.unreadCount - (countUnread(state.items) - countUnread(items))),
    total: total ?? state.total,
  }
}

/** `read_all` 缺少时间戳时，用列表中最新的 `updatedAt` 作为已读标记时间。 */
function latestTimestamp(items: readonly NexumNotification[]): string {
  return items.reduce((latest, item) => (item.updatedAt > latest ? item.updatedAt : latest), "")
}

export type NotificationCenterAction =
  | { readonly type: "filter_changed"; readonly filter: NotificationCenterFilter }
  | { readonly type: "refresh_started" }
  | { readonly type: "load_started"; readonly more?: boolean }
  | { readonly type: "page_loaded"; readonly page: NexumNotificationPage; readonly append?: boolean }
  | { readonly type: "load_failed"; readonly message: string }
  | { readonly type: "notification_created"; readonly notification: NexumNotification; readonly unreadCount?: number }
  | { readonly type: "notification_updated"; readonly notification: NexumNotification; readonly unreadCount?: number }
  | { readonly type: "notification_deleted"; readonly notificationID: string; readonly unreadCount?: number }
  | { readonly type: "read_all"; readonly updated: number; readonly unreadCount: number; readonly readAt?: string }
  | { readonly type: "optimistic_read"; readonly notificationID: string; readonly readAt: string; readonly updatedAt: string }
  | { readonly type: "optimistic_unread"; readonly notificationID: string; readonly updatedAt: string }
  | { readonly type: "optimistic_delete"; readonly notificationID: string }
  | { readonly type: "commit_notification"; readonly notification: NexumNotification; readonly unreadCount?: number }
  | { readonly type: "rollback"; readonly snapshot: NotificationCenterState }
  | { readonly type: "announce"; readonly message: string }
  | { readonly type: "clear_error" }

/** 通知中心 reducer：纯函数，不修改入参状态。 */
export function reduceNotificationCenter(
  state: NotificationCenterState,
  action: NotificationCenterAction,
): NotificationCenterState {
  switch (action.type) {
    case "filter_changed":
      return {
        ...state,
        filter: action.filter,
        items: [],
        nextCursor: undefined,
        total: 0,
        loading: false,
        loadingMore: false,
        error: undefined,
      }
    case "refresh_started":
      // 保留既有列表用于刷新期间的展示，只切换加载标记。
      return { ...state, loading: true, loadingMore: false, error: undefined }
    case "load_started": {
      const more = action.more === true
      return { ...state, loading: !more, loadingMore: more, error: undefined }
    }
    case "page_loaded": {
      const merged = mergeNotificationPage(state.items, action.page, action.append === true)
      return {
        ...state,
        items: merged.items,
        nextCursor: merged.nextCursor,
        total: merged.total,
        unreadCount: merged.unreadCount,
        loading: false,
        loadingMore: false,
        error: undefined,
      }
    }
    case "load_failed":
      return { ...state, loading: false, loadingMore: false, error: action.message }
    case "notification_created":
    case "notification_updated":
    case "commit_notification":
      return applyNotificationUpsert(state, action.notification, action.unreadCount)
    case "notification_deleted":
      return applyNotificationRemoval(state, action.notificationID, action.unreadCount)
    case "read_all":
      return applyReadAll(state, action.updated, action.unreadCount, action.readAt ?? latestTimestamp(state.items))
    case "optimistic_read":
      return updateItems(state, applyMarkRead(state.items, action.notificationID, action.readAt, action.updatedAt))
    case "optimistic_unread":
      return updateItems(state, applyMarkUnread(state.items, action.notificationID, action.updatedAt))
    case "optimistic_delete":
      return applyNotificationRemoval(state, action.notificationID)
    case "rollback":
      return action.snapshot
    case "announce":
      return { ...state, announcement: action.message }
    case "clear_error":
      return { ...state, error: undefined }
  }
  return state
}

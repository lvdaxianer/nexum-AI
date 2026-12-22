import { describe, expect, test } from "bun:test"
import type {
  NexumNotification,
  NexumNotificationCategory,
  NexumNotificationSeverity,
  NexumNotificationStatus,
} from "@nexum/client"
import {
  DEFAULT_NOTIFICATION_FILTER,
  NOTIFICATION_CATEGORY_LABELS,
  NOTIFICATION_SEVERITY_LABELS,
  NOTIFICATION_STATUS_LABELS,
  applyMarkAllRead,
  applyMarkRead,
  applyMarkUnread,
  applyNotificationEventData,
  buildNotificationListQuery,
  countUnread,
  createNotificationCenterState,
  isNotificationCenterFilterEmpty,
  matchesNotificationCenterFilter,
  mergeNotificationPage,
  notificationCategoryLabel,
  notificationSeverityLabel,
  notificationStatusLabel,
  reduceNotificationCenter,
  removeNotification,
  sortNotifications,
  upsertNotification,
} from "../src/notifications-state.ts"
import type { NotificationCenterState } from "../src/notifications-state.ts"

const CATEGORIES: NexumNotificationCategory[] = ["session", "subagent", "workspace", "plugin", "system"]
const SEVERITIES: NexumNotificationSeverity[] = ["info", "success", "warning", "error"]
const STATUSES: NexumNotificationStatus[] = ["unread", "read"]

const READ_AT = "2026-12-21T05:00:00.000Z"
const STAMP = "2026-12-21T06:00:00.000Z"
const OCCURRED_AT = "2026-12-21T07:00:00.000Z"

function notification(overrides: Partial<NexumNotification> & { notificationID: string }): NexumNotification {
  return {
    recipientID: "local",
    category: "session",
    severity: "info",
    title: "会话完成",
    body: "会话已经结束",
    createdAt: "2026-12-21T00:00:00.000Z",
    updatedAt: "2026-12-21T00:00:00.000Z",
    ...overrides,
  }
}

/** 固定 createdAt 的三条记录，排序结果恒为 n1 → n2 → n3。 */
const n1 = notification({ notificationID: "n1", createdAt: "2026-12-21T03:00:00.000Z", sessionID: "sess-a" })
const n2 = notification({
  notificationID: "n2",
  category: "plugin",
  severity: "warning",
  createdAt: "2026-12-21T02:00:00.000Z",
  sessionID: "sess-a",
})
const n3 = notification({
  notificationID: "n3",
  severity: "error",
  createdAt: "2026-12-21T01:00:00.000Z",
  readAt: "2026-12-20T00:00:00.000Z",
  sessionID: "sess-b",
})

function ids(items: readonly NexumNotification[]): string[] {
  return items.map((item) => item.notificationID)
}

function loadedState(
  items: readonly NexumNotification[],
  overrides: Partial<NotificationCenterState> = {},
): NotificationCenterState {
  return {
    ...createNotificationCenterState(),
    items,
    total: items.length,
    unreadCount: countUnread(items),
    ...overrides,
  }
}

describe("通知中心标签与筛选", () => {
  test("分类/级别/状态标签覆盖全部枚举", () => {
    expect(CATEGORIES.map(notificationCategoryLabel)).toEqual(["会话", "子代理", "工作区", "插件", "系统"])
    expect(SEVERITIES.map(notificationSeverityLabel)).toEqual(["信息", "成功", "警告", "错误"])
    expect(STATUSES.map(notificationStatusLabel)).toEqual(["未读", "已读"])
    expect(Object.keys(NOTIFICATION_CATEGORY_LABELS)).toHaveLength(CATEGORIES.length)
    expect(Object.keys(NOTIFICATION_SEVERITY_LABELS)).toHaveLength(SEVERITIES.length)
    expect(Object.keys(NOTIFICATION_STATUS_LABELS)).toHaveLength(STATUSES.length)
  })

  test("未知枚举值安全回退到原始取值", () => {
    expect(notificationCategoryLabel("unknown" as NexumNotificationCategory)).toBe("unknown")
    expect(notificationSeverityLabel("critical" as NexumNotificationSeverity)).toBe("critical")
    expect(notificationStatusLabel("archived" as NexumNotificationStatus)).toBe("archived")
  })

  test("query 构造省略 all 与 undefined 字段并透传 cursor", () => {
    expect(buildNotificationListQuery(DEFAULT_NOTIFICATION_FILTER)).toEqual({})
    expect(Object.keys(buildNotificationListQuery({ status: "all", category: undefined, severity: undefined }))).toEqual(
      [],
    )
    expect(buildNotificationListQuery({ status: "unread" })).toEqual({ status: "unread" })
    expect(buildNotificationListQuery({ status: "read", category: "plugin", severity: "error" }, "cursor-2")).toEqual({
      status: "read",
      category: "plugin",
      severity: "error",
      cursor: "cursor-2",
    })
    expect(buildNotificationListQuery({ status: "all" }, "cursor-3")).toEqual({ cursor: "cursor-3" })
  })

  test("筛选为空判定只看 all 与分类/级别", () => {
    expect(isNotificationCenterFilterEmpty(DEFAULT_NOTIFICATION_FILTER)).toBe(true)
    expect(isNotificationCenterFilterEmpty({ status: "all" })).toBe(true)
    expect(isNotificationCenterFilterEmpty({ status: "unread" })).toBe(false)
    expect(isNotificationCenterFilterEmpty({ status: "read" })).toBe(false)
    expect(isNotificationCenterFilterEmpty({ status: "all", category: "system" })).toBe(false)
    expect(isNotificationCenterFilterEmpty({ status: "all", severity: "warning" })).toBe(false)
  })

  test("按当前筛选条件判断单条通知是否可见", () => {
    expect(matchesNotificationCenterFilter(n3, { status: "all" })).toBe(true)
    expect(matchesNotificationCenterFilter(n3, { status: "read" })).toBe(true)
    expect(matchesNotificationCenterFilter(n3, { status: "unread" })).toBe(false)
    expect(matchesNotificationCenterFilter(n1, { status: "unread", category: "session" })).toBe(true)
    expect(matchesNotificationCenterFilter(n1, { status: "unread", category: "plugin" })).toBe(false)
    expect(matchesNotificationCenterFilter(n2, { status: "all", severity: "warning" })).toBe(true)
  })
})

describe("通知列表排序与合并", () => {
  test("按 createdAt DESC、notificationID DESC 排序且不修改入参", () => {
    const sameTime = notification({ notificationID: "n9", createdAt: "2026-12-21T03:00:00.000Z" })
    const input = [n3, n1, sameTime, n2]

    expect(ids(sortNotifications(input))).toEqual(["n9", "n1", "n2", "n3"])
    expect(ids(input)).toEqual(["n3", "n1", "n9", "n2"])
    expect(sortNotifications(input)).not.toBe(input)
  })

  test("首页结果替换既有列表并维护 nextCursor/total/unreadCount", () => {
    const merged = mergeNotificationPage([n3], {
      items: [n2, n1],
      nextCursor: "cursor-2",
      total: 7,
      unreadCount: 4,
    })

    expect(ids(merged.items)).toEqual(["n1", "n2"])
    expect(merged.nextCursor).toBe("cursor-2")
    expect(merged.total).toBe(7)
    expect(merged.unreadCount).toBe(4)
  })

  test("append 按 notificationID 去重合并后重排", () => {
    const merged = mergeNotificationPage(
      [n1, n2],
      { items: [{ ...n2, title: "已更新" }, n3], total: 5, unreadCount: 3 },
      true,
    )

    expect(ids(merged.items)).toEqual(["n1", "n2", "n3"])
    expect(merged.items[1]?.title).toBe("已更新")
    expect(merged.items).toHaveLength(3)
    expect(merged.total).toBe(5)
    expect(merged.unreadCount).toBe(3)
    expect(merged.nextCursor).toBeUndefined()
    expect("nextCursor" in merged).toBe(false)
  })

  test("upsert 命中时替换并重排，未命中时插入", () => {
    const replaced = upsertNotification([n1, n2], { ...n3, createdAt: "2026-12-21T04:00:00.000Z" })
    expect(ids(replaced)).toEqual(["n3", "n1", "n2"])

    const updated = upsertNotification([n1, n2], { ...n2, readAt: READ_AT, updatedAt: READ_AT })
    expect(updated).toHaveLength(2)
    expect(updated[1]?.readAt).toBe(READ_AT)
    expect(countUnread(updated)).toBe(1)
  })

  test("remove 按 notificationID 移除", () => {
    const removed = removeNotification([n1, n2, n3], "n2")
    expect(ids(removed)).toEqual(["n1", "n3"])
    expect(removeNotification([n1], "missing")).toHaveLength(1)
  })

  test("countUnread 以 readAt === undefined 判定", () => {
    expect(countUnread([n1, n2, n3])).toBe(2)
    expect(countUnread([n3])).toBe(0)
    expect(countUnread([])).toBe(0)
  })
})

describe("通知已读未读与批量已读", () => {
  test("markRead 返回新数组，未命中时原样返回", () => {
    const items = [n1, n2]
    const marked = applyMarkRead(items, "n1", READ_AT, READ_AT)

    expect(marked).not.toBe(items)
    expect(marked[0]?.readAt).toBe(READ_AT)
    expect(marked[0]?.updatedAt).toBe(READ_AT)
    expect(marked[1]).toBe(items[1])
    expect(countUnread(items)).toBe(2)
    expect(applyMarkRead(items, "missing", READ_AT, READ_AT)).toBe(items)
  })

  test("markUnread 移除 readAt 字段并刷新 updatedAt", () => {
    const items = [{ ...n1, readAt: READ_AT }, n2]
    const unmarked = applyMarkUnread(items, "n1", STAMP)

    expect(unmarked).not.toBe(items)
    expect("readAt" in unmarked[0]!).toBe(false)
    expect(unmarked[0]?.updatedAt).toBe(STAMP)
    expect(countUnread(unmarked)).toBe(2)
    expect(applyMarkUnread(items, "missing", STAMP)).toBe(items)
  })

  test("markAllRead 只处理匹配过滤条件的未读记录", () => {
    const items = [n1, n2, n3]

    const byCategory = applyMarkAllRead(items, STAMP, { category: "session" })
    expect(byCategory[0]?.readAt).toBe(STAMP)
    expect(byCategory[1]).toBe(items[1])
    expect(byCategory[2]).toBe(items[2])

    const bySeverity = applyMarkAllRead(items, STAMP, { severity: "warning" })
    expect(countUnread(bySeverity)).toBe(1)
    expect(bySeverity[1]?.readAt).toBe(STAMP)

    const bySession = applyMarkAllRead(items, STAMP, { sessionID: "sess-b" })
    expect(bySession[0]).toBe(items[0])
    expect(bySession[1]).toBe(items[1])
    expect(bySession[2]?.readAt).toBe("2026-12-20T00:00:00.000Z")

    expect(countUnread(applyMarkAllRead(items, STAMP))).toBe(0)
  })
})

describe("通知实时事件应用", () => {
  const base = loadedState([n1, n2], { total: 2, unreadCount: 2 })

  test("created 事件 upsert 且重复推送不重复插入", () => {
    const created = notification({ notificationID: "n0", createdAt: "2026-12-21T04:00:00.000Z" })
    const afterCreate = applyNotificationEventData(base, "notification.created", {
      notification: created,
      unreadCount: 3,
      occurredAt: OCCURRED_AT,
    })

    expect(ids(afterCreate.items)).toEqual(["n0", "n1", "n2"])
    expect(afterCreate.unreadCount).toBe(3)
    expect(afterCreate.total).toBe(3)

    const repeated = applyNotificationEventData(afterCreate, "notification.created", {
      notification: created,
      unreadCount: 3,
      occurredAt: OCCURRED_AT,
    })
    expect(ids(repeated.items)).toEqual(["n0", "n1", "n2"])
    expect(repeated.total).toBe(3)
  })

  test("updated 事件替换既有记录并采用服务端未读数", () => {
    const updated = applyNotificationEventData(base, "notification.updated", {
      notification: { ...n1, readAt: READ_AT, updatedAt: READ_AT },
      unreadCount: 1,
      occurredAt: OCCURRED_AT,
    })

    expect(updated.items).toHaveLength(2)
    expect(updated.items[0]?.readAt).toBe(READ_AT)
    expect(updated.unreadCount).toBe(1)
    expect(updated.total).toBe(2)
  })

  test("deleted 事件移除记录并回收 total", () => {
    const deleted = applyNotificationEventData(base, "notification.deleted", {
      notificationID: "n2",
      unreadCount: 1,
      occurredAt: OCCURRED_AT,
    })

    expect(ids(deleted.items)).toEqual(["n1"])
    expect(deleted.total).toBe(1)
    expect(deleted.unreadCount).toBe(1)
  })

  test("read_all 事件把未读置为已读，updated 为 0 时保持列表不动", () => {
    const readAll = applyNotificationEventData(base, "notification.read_all", {
      updated: 2,
      unreadCount: 0,
      occurredAt: OCCURRED_AT,
    })
    expect(countUnread(readAll.items)).toBe(0)
    expect(readAll.items.every((item) => item.readAt === OCCURRED_AT)).toBe(true)
    expect(readAll.unreadCount).toBe(0)

    const untouched = applyNotificationEventData(base, "notification.read_all", {
      updated: 0,
      unreadCount: 2,
      occurredAt: OCCURRED_AT,
    })
    expect(untouched.items).toBe(base.items)
    expect(untouched.unreadCount).toBe(2)
  })

  test("事件缺少通知主体时只更新未读数", () => {
    const missingNotification = applyNotificationEventData(base, "notification.created", {
      unreadCount: 5,
      occurredAt: OCCURRED_AT,
    })
    expect(missingNotification.items).toBe(base.items)
    expect(missingNotification.unreadCount).toBe(5)

    const missingID = applyNotificationEventData(base, "notification.deleted", {
      unreadCount: 0,
      occurredAt: OCCURRED_AT,
    })
    expect(missingID.items).toBe(base.items)
    expect(missingID.unreadCount).toBe(0)
  })
})

describe("通知中心 reducer", () => {
  test("初始状态为一次性加载与空列表", () => {
    expect(createNotificationCenterState()).toEqual({
      filter: DEFAULT_NOTIFICATION_FILTER,
      items: [],
      total: 0,
      unreadCount: 0,
      loading: false,
      loadingMore: false,
    })
    expect(createNotificationCenterState({ status: "unread", category: "plugin" }).filter).toEqual({
      status: "unread",
      category: "plugin",
    })
  })

  test("load_started 区分首次加载与加载更多，page_loaded 维护分页字段", () => {
    const initial = createNotificationCenterState()
    const loading = reduceNotificationCenter(initial, { type: "load_started" })
    expect(loading.loading).toBe(true)
    expect(loading.loadingMore).toBe(false)

    const loaded = reduceNotificationCenter(loading, {
      type: "page_loaded",
      page: { items: [n2, n1], nextCursor: "cursor-2", total: 4, unreadCount: 2 },
    })
    expect(ids(loaded.items)).toEqual(["n1", "n2"])
    expect(loaded.nextCursor).toBe("cursor-2")
    expect(loaded.total).toBe(4)
    expect(loaded.unreadCount).toBe(2)
    expect(loaded.loading).toBe(false)
    expect(loaded.loadingMore).toBe(false)

    const loadingMore = reduceNotificationCenter(loaded, { type: "load_started", more: true })
    expect(loadingMore.loading).toBe(false)
    expect(loadingMore.loadingMore).toBe(true)
    expect(loadingMore.items).toBe(loaded.items)

    const appended = reduceNotificationCenter(loadingMore, {
      type: "page_loaded",
      append: true,
      page: { items: [{ ...n1, title: "已更新" }, n3], total: 4, unreadCount: 2 },
    })
    expect(ids(appended.items)).toEqual(["n1", "n2", "n3"])
    expect(appended.items[0]?.title).toBe("已更新")
    expect(appended.nextCursor).toBeUndefined()
    expect(appended.loadingMore).toBe(false)
  })

  test("load_failed 清除 loading 标记并记录错误，clear_error 只清错误", () => {
    const loadingMore = reduceNotificationCenter(loadedState([n1], { loadingMore: true }), {
      type: "load_failed",
      message: "通知加载失败",
    })
    expect(loadingMore.loading).toBe(false)
    expect(loadingMore.loadingMore).toBe(false)
    expect(loadingMore.error).toBe("通知加载失败")

    const cleared = reduceNotificationCenter(loadingMore, { type: "clear_error" })
    expect(cleared.error).toBeUndefined()
    expect(cleared.items).toBe(loadingMore.items)
  })

  test("refresh_started 保留列表用于刷新", () => {
    const state = loadedState([n1, n2], { nextCursor: "cursor-2", error: "上一次失败" })
    const refreshing = reduceNotificationCenter(state, { type: "refresh_started" })

    expect(refreshing.loading).toBe(true)
    expect(refreshing.loadingMore).toBe(false)
    expect(refreshing.items).toBe(state.items)
    expect(refreshing.nextCursor).toBe("cursor-2")
    expect(refreshing.error).toBeUndefined()
  })

  test("filter_changed 重置列表、cursor、total 与 error，保留全局未读数", () => {
    const state = loadedState([n1, n2], { nextCursor: "cursor-2", total: 9, unreadCount: 6, error: "失败" })
    const changed = reduceNotificationCenter(state, {
      type: "filter_changed",
      filter: { status: "unread", category: "session" },
    })

    expect(changed.filter).toEqual({ status: "unread", category: "session" })
    expect(changed.items).toEqual([])
    expect(changed.nextCursor).toBeUndefined()
    expect(changed.total).toBe(0)
    expect(changed.error).toBeUndefined()
    expect(changed.loading).toBe(false)
    expect(changed.loadingMore).toBe(false)
    expect(changed.unreadCount).toBe(6)
  })

  test("notification_created 与 notification_updated 合并进列表", () => {
    const state = loadedState([n1], { total: 1, unreadCount: 1 })
    const created = notification({ notificationID: "n0", createdAt: "2026-12-21T04:00:00.000Z" })

    const withCreated = reduceNotificationCenter(state, { type: "notification_created", notification: created })
    expect(ids(withCreated.items)).toEqual(["n0", "n1"])
    expect(withCreated.total).toBe(2)
    expect(withCreated.unreadCount).toBe(2)

    const withUpdate = reduceNotificationCenter(withCreated, {
      type: "notification_updated",
      notification: { ...created, readAt: READ_AT, updatedAt: READ_AT },
      unreadCount: 1,
    })
    expect(withUpdate.items).toHaveLength(2)
    expect(withUpdate.items[0]?.readAt).toBe(READ_AT)
    expect(withUpdate.unreadCount).toBe(1)
    expect(withUpdate.total).toBe(2)
  })

  test("notification_deleted 移除记录并调整未读数与 total", () => {
    const state = loadedState([n1, n2], { total: 2, unreadCount: 2 })
    const deleted = reduceNotificationCenter(state, { type: "notification_deleted", notificationID: "n1" })

    expect(ids(deleted.items)).toEqual(["n2"])
    expect(deleted.total).toBe(1)
    expect(deleted.unreadCount).toBe(1)

    const confirmed = reduceNotificationCenter(state, {
      type: "notification_deleted",
      notificationID: "n1",
      unreadCount: 4,
    })
    expect(confirmed.unreadCount).toBe(4)
  })

  test("read_all 把未读置为已读并使用服务端未读数", () => {
    const state = loadedState([n1, n2, n3], { total: 3, unreadCount: 2 })
    const readAll = reduceNotificationCenter(state, { type: "read_all", updated: 2, unreadCount: 0 })

    expect(countUnread(readAll.items)).toBe(0)
    expect(readAll.unreadCount).toBe(0)
    expect(readAll.items.every((item) => item.readAt !== undefined)).toBe(true)

    const stamped = reduceNotificationCenter(state, {
      type: "read_all",
      updated: 2,
      unreadCount: 0,
      readAt: STAMP,
    })
    expect(stamped.items[0]?.readAt).toBe(STAMP)

    const noop = reduceNotificationCenter(state, { type: "read_all", updated: 0, unreadCount: 2 })
    expect(noop.items).toBe(state.items)
  })

  test("乐观已读后 commit 回填服务端结果", () => {
    const state = loadedState([n1, n2], { total: 2, unreadCount: 2 })
    const optimistic = reduceNotificationCenter(state, {
      type: "optimistic_read",
      notificationID: "n1",
      readAt: READ_AT,
      updatedAt: READ_AT,
    })
    expect(optimistic.items[0]?.readAt).toBe(READ_AT)
    expect(optimistic.unreadCount).toBe(1)
    expect(countUnread(state.items)).toBe(2)

    const committed = reduceNotificationCenter(optimistic, {
      type: "commit_notification",
      notification: { ...n1, readAt: STAMP, updatedAt: STAMP },
    })
    expect(committed.items[0]?.readAt).toBe(STAMP)
    expect(committed.unreadCount).toBe(1)
    expect(committed.total).toBe(2)
  })

  test("乐观未读与乐观删除按列表未读数差值调整计数", () => {
    const state = loadedState([n1, n2, n3], { total: 3, unreadCount: 2 })

    const unread = reduceNotificationCenter(state, {
      type: "optimistic_unread",
      notificationID: "n3",
      updatedAt: STAMP,
    })
    expect(unread.items[2]?.readAt).toBeUndefined()
    expect(unread.unreadCount).toBe(3)

    const deleted = reduceNotificationCenter(state, { type: "optimistic_delete", notificationID: "n1" })
    expect(ids(deleted.items)).toEqual(["n2", "n3"])
    expect(deleted.unreadCount).toBe(1)
    expect(deleted.total).toBe(2)

    const missing = reduceNotificationCenter(state, { type: "optimistic_delete", notificationID: "missing" })
    expect(missing.total).toBe(3)
    expect(missing.unreadCount).toBe(2)
  })

  test("rollback 回到操作前快照", () => {
    const snapshot = loadedState([n1, n2], { total: 2, unreadCount: 2 })
    const optimistic = reduceNotificationCenter(snapshot, {
      type: "optimistic_read",
      notificationID: "n1",
      readAt: READ_AT,
      updatedAt: READ_AT,
    })
    expect(optimistic.unreadCount).toBe(1)

    const restored = reduceNotificationCenter(optimistic, { type: "rollback", snapshot })
    expect(restored).toBe(snapshot)
    expect(countUnread(restored.items)).toBe(2)
    expect(restored.unreadCount).toBe(2)
  })

  test("announce 设置 aria-live 公告文本且不动列表", () => {
    const state = loadedState([n1], { total: 1, unreadCount: 1 })
    const announced = reduceNotificationCenter(state, { type: "announce", message: "已标记为已读" })

    expect(announced.announcement).toBe("已标记为已读")
    expect(announced.items).toBe(state.items)
    expect(announced.unreadCount).toBe(1)
  })

  test("reducer 与列表函数不修改入参", () => {
    const items = Object.freeze([Object.freeze({ ...n1 }), Object.freeze({ ...n2 })]) as readonly NexumNotification[]
    const state = Object.freeze(loadedState(items, { total: 2, unreadCount: 2 }))

    const next = reduceNotificationCenter(state, {
      type: "optimistic_read",
      notificationID: "n1",
      readAt: READ_AT,
      updatedAt: READ_AT,
    })
    expect(next).not.toBe(state)
    expect(state.items).toBe(items)
    expect(countUnread(state.items)).toBe(2)
    expect(next.items[0]?.readAt).toBe(READ_AT)
  })
})

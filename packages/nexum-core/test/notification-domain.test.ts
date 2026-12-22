import { expect, test } from "bun:test"
import {
  NEXUM_NOTIFICATION_CATEGORIES,
  NEXUM_NOTIFICATION_DEFAULT_LIMIT,
  NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT,
  NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
  NEXUM_NOTIFICATION_MAX_LIMIT,
  NEXUM_NOTIFICATION_SEVERITIES,
  NEXUM_NOTIFICATION_STATUSES,
  NexumNotificationStoreError,
} from "../src/index.ts"
import type {
  NexumNotification,
  NexumNotificationCategory,
  NexumNotificationCreateInput,
  NexumNotificationCreateResult,
  NexumNotificationEvent,
  NexumNotificationEventType,
  NexumNotificationFilter,
  NexumNotificationPage,
  NexumNotificationPreference,
  NexumNotificationPreferenceUpdate,
  NexumNotificationSeverity,
  NexumNotificationStatus,
  NexumNotificationStore,
  NexumNotificationStorePage,
  NexumNotificationStoreQuery,
} from "../src/index.ts"

const STORE_METHODS: readonly (keyof NexumNotificationStore)[] = [
  "list",
  "get",
  "create",
  "update",
  "delete",
  "unreadCount",
  "markAllRead",
  "getPreference",
  "updatePreference",
]

const NOTIFICATION: NexumNotification = {
  notificationID: "notification-1",
  recipientID: NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
  category: "session",
  severity: "success",
  title: "Session 运行完成",
  body: "Session session-1 运行完成",
  sessionID: "session-1",
  sourceType: "runtime-event",
  sourceID: "event-1",
  dedupeKey: "session.completed:event-1",
  createdAt: "2026-12-21T08:00:00.000Z",
  updatedAt: "2026-12-21T08:00:00.000Z",
}

const CREATE_INPUT: NexumNotificationCreateInput = {
  category: "session",
  severity: "warning",
  title: "等待权限确认",
  body: "Session session-2 等待权限确认",
  sessionID: "session-2",
  sourceType: "runtime-event",
  sourceID: "event-2",
  dedupeKey: "permission.requested:event-2",
}

test("通知常量固定分类、级别、状态与默认值", () => {
  expect(NEXUM_NOTIFICATION_CATEGORIES).toEqual(["session", "subagent", "workspace", "plugin", "system"])
  expect(NEXUM_NOTIFICATION_CATEGORIES).toHaveLength(5)
  expect(NEXUM_NOTIFICATION_SEVERITIES).toEqual(["info", "success", "warning", "error"])
  expect(NEXUM_NOTIFICATION_SEVERITIES).toHaveLength(4)
  expect(NEXUM_NOTIFICATION_STATUSES).toEqual(["unread", "read"])
  expect(NEXUM_NOTIFICATION_STATUSES).toHaveLength(2)
  expect(NEXUM_NOTIFICATION_DEFAULT_RECIPIENT).toBe("local")
  expect(NEXUM_NOTIFICATION_DEFAULT_LIMIT).toBe(20)
  expect(NEXUM_NOTIFICATION_MAX_LIMIT).toBe(100)
  expect(NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT).toBe("1970-01-01T00:00:00.000Z")
})

test("通知记录、创建输入、筛选、分页、偏好与事件按契约可赋值", () => {
  const category: NexumNotificationCategory = NOTIFICATION.category
  const severity: NexumNotificationSeverity = NOTIFICATION.severity
  const status: NexumNotificationStatus = "unread"

  expect(category).toBe("session")
  expect(severity).toBe("success")
  expect(NOTIFICATION.readAt).toBeUndefined()
  expect(CREATE_INPUT.recipientID).toBeUndefined()
  expect(CREATE_INPUT.dedupeKey).toBe("permission.requested:event-2")

  const filter: NexumNotificationFilter = { status, category, severity, sessionID: "session-1" }
  const query: NexumNotificationStoreQuery = {
    recipientID: NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
    filter,
    cursor: "notification-1",
    limit: NEXUM_NOTIFICATION_DEFAULT_LIMIT,
  }
  expect(query.filter).toEqual(filter)
  expect(query.limit).toBe(20)

  const storePage: NexumNotificationStorePage = { items: [NOTIFICATION], nextCursor: "notification-1", total: 3 }
  const page: NexumNotificationPage = { items: [NOTIFICATION], unreadCount: 2, total: 3 }
  expect(storePage.total).toBe(3)
  expect(storePage.nextCursor).toBe("notification-1")
  expect(page.unreadCount).toBe(2)
  expect(page.nextCursor).toBeUndefined()

  const preference: NexumNotificationPreference = {
    recipientID: NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
    mutedCategories: ["plugin"],
    mutedSeverities: [],
    realtimeEnabled: true,
    updatedAt: NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT,
  }
  const preferenceUpdate: NexumNotificationPreferenceUpdate = { mutedSeverities: ["info"], realtimeEnabled: false }
  expect(preference.mutedCategories).toEqual(["plugin"])
  expect(preferenceUpdate.realtimeEnabled).toBe(false)

  const created: NexumNotificationCreateResult = { notification: NOTIFICATION, suppressed: false }
  const suppressed: NexumNotificationCreateResult = { suppressed: true }
  expect(created.notification?.notificationID).toBe("notification-1")
  expect(suppressed.notification).toBeUndefined()
  expect(suppressed.suppressed).toBe(true)

  const createdEventType: NexumNotificationEventType = "notification.created"
  const createdEvent: NexumNotificationEvent = {
    type: createdEventType,
    recipientID: NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
    notificationID: NOTIFICATION.notificationID,
    notification: NOTIFICATION,
    occurredAt: "2026-12-21T08:00:01.000Z",
  }
  const readAllEvent: NexumNotificationEvent = {
    type: "notification.read_all",
    recipientID: NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
    updated: 2,
    occurredAt: "2026-12-21T08:00:02.000Z",
  }
  expect(createdEvent.type).toBe("notification.created")
  expect(createdEvent.notification?.title).toBe("Session 运行完成")
  expect(readAllEvent.updated).toBe(2)
  expect(readAllEvent.notification).toBeUndefined()
})

test("NexumNotificationStoreError 保留稳定错误码、名称与消息", () => {
  const cursorError = new NexumNotificationStoreError("invalid_cursor", "游标指向的通知不存在")
  expect(cursorError).toBeInstanceOf(Error)
  expect(cursorError).toBeInstanceOf(NexumNotificationStoreError)
  expect(cursorError.name).toBe("NexumNotificationStoreError")
  expect(cursorError.code).toBe("invalid_cursor")
  expect(cursorError.message).toBe("游标指向的通知不存在")

  const inputError = new NexumNotificationStoreError("invalid_input")
  expect(inputError).toBeInstanceOf(Error)
  expect(inputError.name).toBe("NexumNotificationStoreError")
  expect(inputError.code).toBe("invalid_input")
  expect(inputError.message.length).toBeGreaterThan(0)
})

test("NexumNotificationStore 可被本地内存实现满足，并暴露全部约定方法", async () => {
  const store = createMinimalStore()
  const storeWithSessionCleanup: NexumNotificationStore = {
    ...createMinimalStore(),
    deleteBySession: async () => {},
  }

  expect(STORE_METHODS.filter((name) => typeof store[name] !== "function")).toEqual([])
  expect("deleteBySession" in store).toBe(false)
  expect(typeof storeWithSessionCleanup.deleteBySession).toBe("function")

  await expect(store.list({ recipientID: NEXUM_NOTIFICATION_DEFAULT_RECIPIENT })).resolves.toEqual({ items: [], total: 0 })
  expect(await store.get("missing")).toBeUndefined()
  expect(await store.unreadCount(NEXUM_NOTIFICATION_DEFAULT_RECIPIENT)).toBe(0)
  expect(await store.delete("missing")).toBe(false)
  expect(await store.markAllRead(NEXUM_NOTIFICATION_DEFAULT_RECIPIENT, { readAt: "2026-12-21T08:00:00.000Z" })).toBe(0)

  const created = await store.create(CREATE_INPUT)
  expect(created.recipientID).toBe("local")
  expect(created.category).toBe("session")
  expect(created.dedupeKey).toBe("permission.requested:event-2")

  const read = await store.update({ ...created, readAt: "2026-12-21T08:05:00.000Z", updatedAt: "2026-12-21T08:05:00.000Z" })
  expect(read.readAt).toBe("2026-12-21T08:05:00.000Z")
  expect(await store.get(created.notificationID)).toEqual(read)
  expect(await store.delete(created.notificationID)).toBe(true)
  expect(await store.get(created.notificationID)).toBeUndefined()

  const defaults: NexumNotificationPreference = await store.getPreference(NEXUM_NOTIFICATION_DEFAULT_RECIPIENT)
  expect(defaults.mutedCategories).toEqual([])
  expect(defaults.mutedSeverities).toEqual([])
  expect(defaults.realtimeEnabled).toBe(true)
  expect(defaults.updatedAt).toBe(NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT)

  const updated = await store.updatePreference(NEXUM_NOTIFICATION_DEFAULT_RECIPIENT, {
    mutedCategories: ["plugin"],
    realtimeEnabled: false,
  })
  expect(updated.mutedCategories).toEqual(["plugin"])
  expect(updated.realtimeEnabled).toBe(false)
})

/** 测试内最小实现：只用于证明接口可实现并校验方法签名，不实现分页与去重语义（由 C04-C06 负责） */
function createMinimalStore(): NexumNotificationStore {
  const items = new Map<string, NexumNotification>()
  return {
    list: async () => ({ items: [], total: 0 }),
    get: async (notificationID) => items.get(notificationID),
    create: async (input) => {
      const notification: NexumNotification = {
        notificationID: `notification-${items.size + 1}`,
        recipientID: input.recipientID ?? NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
        category: input.category,
        severity: input.severity,
        title: input.title,
        body: input.body,
        sessionID: input.sessionID,
        sourceType: input.sourceType,
        sourceID: input.sourceID,
        dedupeKey: input.dedupeKey,
        createdAt: "2026-12-21T08:00:00.000Z",
        updatedAt: "2026-12-21T08:00:00.000Z",
      }
      items.set(notification.notificationID, notification)
      return notification
    },
    update: async (notification) => {
      items.set(notification.notificationID, notification)
      return notification
    },
    delete: async (notificationID) => items.delete(notificationID),
    unreadCount: async (recipientID) =>
      Array.from(items.values()).filter((item) => item.recipientID === recipientID && item.readAt === undefined).length,
    markAllRead: async () => 0,
    getPreference: async (recipientID) => ({
      recipientID,
      mutedCategories: [],
      mutedSeverities: [],
      realtimeEnabled: true,
      updatedAt: NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT,
    }),
    updatePreference: async (recipientID, update) => ({
      recipientID,
      mutedCategories: update.mutedCategories ?? [],
      mutedSeverities: update.mutedSeverities ?? [],
      realtimeEnabled: update.realtimeEnabled ?? true,
      updatedAt: "2026-12-21T08:00:00.000Z",
    }),
  }
}

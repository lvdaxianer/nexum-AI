import { expect, test } from "bun:test"
import {
  NEXUM_ERROR_CODES,
  NEXUM_EVENT_TYPES,
  NEXUM_NOTIFICATION_CATEGORIES,
  NEXUM_NOTIFICATION_DEFAULT_LIMIT,
  NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
  NEXUM_NOTIFICATION_EVENT_TYPES,
  NEXUM_NOTIFICATION_FORBIDDEN,
  NEXUM_NOTIFICATION_MAX_LIMIT,
  NEXUM_NOTIFICATION_NOT_FOUND,
  NEXUM_NOTIFICATION_PREFERENCE_INVALID,
  NEXUM_NOTIFICATION_RECIPIENT_HEADER,
  NEXUM_NOTIFICATION_SEVERITIES,
  NEXUM_NOTIFICATION_STATUSES,
} from "../src/index.ts"
import type {
  NexumErrorCode,
  NexumNotification,
  NexumNotificationCategory,
  NexumNotificationCreateInput,
  NexumNotificationCreateResult,
  NexumNotificationDeleteResponse,
  NexumNotificationEventData,
  NexumNotificationEventType,
  NexumNotificationListQuery,
  NexumNotificationMarkAllInput,
  NexumNotificationMarkAllResponse,
  NexumNotificationPage,
  NexumNotificationPreference,
  NexumNotificationPreferenceUpdate,
  NexumNotificationSeverity,
  NexumNotificationStatus,
  NexumNotificationUnreadCount,
} from "../src/index.ts"

/** C03 之前 NEXUM_ERROR_CODES 的既有 28 项，顺序必须保持不变。 */
const PRE_EXISTING_ERROR_CODES: NexumErrorCode[] = [
  "NEXUM_MULTIMODAL_UNSUPPORTED",
  "NEXUM_ATTACHMENT_INTERPRETATION_FAILED",
  "NEXUM_RUN_TIMEOUT",
  "NEXUM_RUN_CANCELLED",
  "NEXUM_SESSION_DISCONNECTED",
  "NEXUM_TRANSPORT_ERROR",
  "NEXUM_INVALID_LOCALE",
  "NEXUM_IDEMPOTENCY_CONFLICT",
  "NEXUM_IDEMPOTENCY_IN_PROGRESS",
  "NEXUM_EVENT_CURSOR_EXPIRED",
  "NEXUM_EVENT_GAP",
  "NEXUM_INTERACTION_RECOVERY_REQUIRED",
  "NEXUM_INTERACTION_EXPIRED",
  "NEXUM_MODEL_SNAPSHOT_UNAVAILABLE",
  "NEXUM_MODEL_CONFIGURATION_INVALID",
  "NEXUM_SESSION_MODEL_UPDATE_CONFLICT",
  "NEXUM_SUBAGENT_NOT_FOUND",
  "NEXUM_SUBAGENT_PARENT_MISMATCH",
  "NEXUM_SUBAGENT_BUSY",
  "NEXUM_SUBAGENT_NOT_CONTINUABLE",
  "NEXUM_SUBAGENT_RECOVERY_EXHAUSTED",
  "NEXUM_SUBAGENT_RESULT_PENDING",
  "NEXUM_SUBAGENT_NO_RESPONSE",
  "NEXUM_SUBAGENT_INVALID_TRANSITION",
  "NEXUM_WORKSPACE_INVALID_TRANSITION",
  "NEXUM_WORKSPACE_CONFLICT",
  "NEXUM_WORKSPACE_DIRTY",
  "NEXUM_WORKSPACE_NOT_FOUND",
]

const NOTIFICATION_ERROR_CODES: NexumErrorCode[] = [
  "NEXUM_NOTIFICATION_NOT_FOUND",
  "NEXUM_NOTIFICATION_FORBIDDEN",
  "NEXUM_NOTIFICATION_PREFERENCE_INVALID",
]

const ATTACHMENT_RESOURCE_ERROR_CODES: NexumErrorCode[] = [
  "NEXUM_ATTACHMENT_RESOURCE_INVALID",
  "NEXUM_ATTACHMENT_RESOURCE_NOT_FOUND",
  "NEXUM_ATTACHMENT_RESOURCE_NOT_READY",
  "NEXUM_ATTACHMENT_RESOURCE_CONFLICT",
  "NEXUM_ATTACHMENT_RESOURCE_TOO_LARGE",
  "NEXUM_ATTACHMENT_RESOURCE_CHECKSUM_MISMATCH",
  "NEXUM_ATTACHMENT_RESOURCE_PARSE_FAILED",
]

test("publishes notification error codes and appends them to NEXUM_ERROR_CODES", () => {
  expect(NEXUM_NOTIFICATION_NOT_FOUND).toBe("NEXUM_NOTIFICATION_NOT_FOUND")
  expect(NEXUM_NOTIFICATION_FORBIDDEN).toBe("NEXUM_NOTIFICATION_FORBIDDEN")
  expect(NEXUM_NOTIFICATION_PREFERENCE_INVALID).toBe("NEXUM_NOTIFICATION_PREFERENCE_INVALID")

  const codes: readonly NexumErrorCode[] = [
    NEXUM_NOTIFICATION_NOT_FOUND,
    NEXUM_NOTIFICATION_FORBIDDEN,
    NEXUM_NOTIFICATION_PREFERENCE_INVALID,
  ]
  expect(codes).toEqual(NOTIFICATION_ERROR_CODES)

  expect(NEXUM_ERROR_CODES).toHaveLength(PRE_EXISTING_ERROR_CODES.length + NOTIFICATION_ERROR_CODES.length + ATTACHMENT_RESOURCE_ERROR_CODES.length)
  expect(NEXUM_ERROR_CODES.slice(0, PRE_EXISTING_ERROR_CODES.length)).toEqual(PRE_EXISTING_ERROR_CODES)
  expect(NEXUM_ERROR_CODES.slice(PRE_EXISTING_ERROR_CODES.length, PRE_EXISTING_ERROR_CODES.length + NOTIFICATION_ERROR_CODES.length)).toEqual(NOTIFICATION_ERROR_CODES)
  expect(NEXUM_ERROR_CODES.slice(PRE_EXISTING_ERROR_CODES.length + NOTIFICATION_ERROR_CODES.length)).toEqual(ATTACHMENT_RESOURCE_ERROR_CODES)
  expect([...NEXUM_ERROR_CODES]).toEqual([...PRE_EXISTING_ERROR_CODES, ...NOTIFICATION_ERROR_CODES, ...ATTACHMENT_RESOURCE_ERROR_CODES])
  expect(new Set(NEXUM_ERROR_CODES).size).toBe(NEXUM_ERROR_CODES.length)
})

test("publishes notification constants with exact defaults", () => {
  expect(NEXUM_NOTIFICATION_CATEGORIES).toEqual(["session", "subagent", "workspace", "plugin", "system"])
  expect(NEXUM_NOTIFICATION_SEVERITIES).toEqual(["info", "success", "warning", "error"])
  expect(NEXUM_NOTIFICATION_STATUSES).toEqual(["unread", "read"])
  expect(NEXUM_NOTIFICATION_DEFAULT_RECIPIENT).toBe("local")
  expect(NEXUM_NOTIFICATION_RECIPIENT_HEADER).toBe("x-nexum-recipient")
  expect(NEXUM_NOTIFICATION_DEFAULT_LIMIT).toBe(20)
  expect(NEXUM_NOTIFICATION_MAX_LIMIT).toBe(100)
  expect(NEXUM_NOTIFICATION_MAX_LIMIT).toBeGreaterThan(NEXUM_NOTIFICATION_DEFAULT_LIMIT)
})

test("publishes four notification event types without touching runtime event types", () => {
  expect(NEXUM_NOTIFICATION_EVENT_TYPES).toEqual([
    "notification.created",
    "notification.updated",
    "notification.deleted",
    "notification.read_all",
  ])
  expect(NEXUM_NOTIFICATION_EVENT_TYPES).toHaveLength(4)
  expect(new Set(NEXUM_NOTIFICATION_EVENT_TYPES).size).toBe(4)

  const eventTypes: readonly NexumNotificationEventType[] = NEXUM_NOTIFICATION_EVENT_TYPES
  expect(eventTypes).toEqual([...NEXUM_NOTIFICATION_EVENT_TYPES])

  expect(NEXUM_EVENT_TYPES.filter((type) => type.startsWith("notification."))).toEqual([])
  expect(NEXUM_EVENT_TYPES.some((type) => (NEXUM_NOTIFICATION_EVENT_TYPES as readonly string[]).includes(type))).toBe(false)
})

test("accepts notification payload literals", () => {
  const category: NexumNotificationCategory = "session"
  const severity: NexumNotificationSeverity = "warning"
  const status: NexumNotificationStatus = "unread"
  const createdAt = "2026-12-21T08:00:00.000Z"

  const notification: NexumNotification = {
    notificationID: "notification-1",
    recipientID: NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
    category,
    severity,
    title: "会话失败",
    body: "session-1 运行失败",
    sessionID: "session-1",
    sourceType: "runtime-event",
    sourceID: "event-1",
    dedupeKey: "session.failed:event-1",
    createdAt,
    updatedAt: createdAt,
  }

  expect(notification.notificationID).toBe("notification-1")
  expect(notification.recipientID).toBe("local")
  expect(notification.category).toBe("session")
  expect(notification.severity).toBe("warning")
  expect(notification.readAt).toBeUndefined()
  expect(status).toBe("unread")

  const readNotification: NexumNotification = {
    ...notification,
    readAt: "2026-12-21T09:00:00.000Z",
    updatedAt: "2026-12-21T09:00:00.000Z",
  }
  expect(readNotification.readAt).toBe("2026-12-21T09:00:00.000Z")

  const createInput: NexumNotificationCreateInput = {
    recipientID: NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
    category,
    severity,
    title: "会话失败",
    body: "session-1 运行失败",
    sessionID: "session-1",
    sourceType: "runtime-event",
    sourceID: "event-1",
    dedupeKey: "session.failed:event-1",
  }
  expect(createInput.category).toBe(category)

  const created: NexumNotificationCreateResult = { notification: readNotification, suppressed: false }
  const suppressed: NexumNotificationCreateResult = { notification: null, suppressed: true }
  expect(created.notification?.notificationID).toBe("notification-1")
  expect(suppressed.notification).toBeNull()
  expect(suppressed.suppressed).toBe(true)

  const deleteResponse: NexumNotificationDeleteResponse = { notificationID: notification.notificationID, deleted: true }
  expect(deleteResponse.deleted).toBe(true)
})

test("accepts notification query, preference and mark-all literals", () => {
  const query: NexumNotificationListQuery = {
    status: "unread",
    category: "workspace",
    severity: "error",
    sessionID: "session-1",
    cursor: "notification-1",
    limit: NEXUM_NOTIFICATION_DEFAULT_LIMIT,
  }
  expect(query.limit).toBe(20)

  const page: NexumNotificationPage = {
    items: [
      {
        notificationID: "notification-2",
        recipientID: NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
        category: "workspace",
        severity: "error",
        title: "工作区清理失败",
        body: "workspace-1 清理失败",
        createdAt: "2026-12-21T08:00:00.000Z",
        updatedAt: "2026-12-21T08:00:00.000Z",
      },
    ],
    nextCursor: "notification-2",
    unreadCount: 1,
    total: 5,
  }
  expect(page.items).toHaveLength(1)
  expect(page.nextCursor).toBe("notification-2")
  expect(page.total).toBe(5)

  const unread: NexumNotificationUnreadCount = { unreadCount: page.unreadCount }
  expect(unread.unreadCount).toBe(1)

  const preference: NexumNotificationPreference = {
    recipientID: NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
    mutedCategories: ["plugin"],
    mutedSeverities: ["info"],
    realtimeEnabled: true,
    updatedAt: "1970-01-01T00:00:00.000Z",
  }
  expect(preference.mutedCategories).toEqual(["plugin"])
  expect(preference.realtimeEnabled).toBe(true)

  const preferenceUpdate: NexumNotificationPreferenceUpdate = {
    mutedCategories: ["plugin"],
    mutedSeverities: ["info"],
    realtimeEnabled: false,
  }
  expect(preferenceUpdate.realtimeEnabled).toBe(false)

  const markAllInput: NexumNotificationMarkAllInput = { category: "plugin", severity: "info", sessionID: "session-1" }
  expect(markAllInput.sessionID).toBe("session-1")

  const markAllResponse: NexumNotificationMarkAllResponse = { updated: 3, unreadCount: 0 }
  expect(markAllResponse).toEqual({ updated: 3, unreadCount: 0 })
})

test("accepts all four notification SSE event payload shapes", () => {
  const occurredAt = "2026-12-21T08:00:00.000Z"
  const notification: NexumNotification = {
    notificationID: "notification-1",
    recipientID: NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
    category: "subagent",
    severity: "success",
    title: "子代理完成",
    body: "session-1 的子代理已完成",
    createdAt: occurredAt,
    updatedAt: occurredAt,
  }

  const ready: NexumNotificationEventData = {
    recipientID: NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
    unreadCount: 4,
    occurredAt,
  }
  const created: NexumNotificationEventData = { notification, unreadCount: 4, occurredAt }
  const deleted: NexumNotificationEventData = { notificationID: notification.notificationID, unreadCount: 3, occurredAt }
  const readAll: NexumNotificationEventData = { updated: 3, unreadCount: 0, occurredAt }

  expect(ready.recipientID).toBe("local")
  expect(created.notification?.notificationID).toBe("notification-1")
  expect(deleted.notificationID).toBe("notification-1")
  expect(readAll.updated).toBe(3)
  expect([ready, created, deleted, readAll].map((data) => data.unreadCount)).toEqual([4, 4, 3, 0])
})

import { expect, test } from "bun:test"
import { Nexum, NexumClientError } from "../src/index.ts"
import type {
  NexumNotification,
  NexumNotificationListQuery,
  NexumNotificationPage,
  NexumNotificationPreference,
} from "../src/index.ts"

const notification: NexumNotification = {
  notificationID: "notification/001 语音 提案",
  recipientID: "local",
  category: "session",
  severity: "error",
  title: "Session 运行失败",
  body: "Session session_001 运行失败",
  sessionID: "session/001 会话",
  sourceType: "runtime-event",
  sourceID: "event_001",
  dedupeKey: "session.failed:event_001",
  createdAt: "2026-12-21T00:00:00.000Z",
  updatedAt: "2026-12-21T00:00:00.000Z",
}

const page: NexumNotificationPage = {
  items: [notification],
  nextCursor: "notification:0001/下一 页",
  unreadCount: 3,
  total: 7,
}

const preference: NexumNotificationPreference = {
  recipientID: "local",
  mutedCategories: ["plugin"],
  mutedSeverities: ["info"],
  realtimeEnabled: true,
  updatedAt: "2026-12-21T00:00:00.000Z",
}

function makeClient(data: unknown) {
  const requests: Request[] = []
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async (input, init) => {
      const request = new Request(typeof input === "string" ? input : input.toString(), init)
      requests.push(request)
      return Response.json({
        data,
        meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace-1" },
      })
    },
  })
  return { client, requests }
}

function makeFailingClient(status: number, payload: unknown) {
  return Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => Response.json(payload as Record<string, unknown>, { status }),
  })
}

test("lists notifications without a query and returns the response envelope", async () => {
  const { client, requests } = makeClient(page)

  const response = await client.notifications.list()

  expect(requests[0]?.url).toBe("http://nexum.test/api/nexum/notifications")
  expect(requests[0]?.method).toBe("GET")
  expect(requests[0]?.headers.get("accept")).toBe("application/json")
  expect(requests[0]?.headers.get("content-type")).toBe("application/json")
  expect(await requests[0]?.text()).toBe("")
  expect(response.data).toEqual(page)
  expect(response.meta).toEqual({ protocolVersion: "nexum.runtime.v1", traceId: "trace-1" })
})

test("encodes only the defined notification list query parameters", async () => {
  const { client, requests } = makeClient(page)
  const query: NexumNotificationListQuery = {
    status: "unread",
    category: "session",
    severity: "error",
    sessionID: "session/001 会话",
    cursor: "notification:0001/下一 页",
    limit: 50,
  }

  await client.notifications.list(query)

  const url = new URL(requests[0]?.url ?? "")
  expect(url.pathname).toBe("/api/nexum/notifications")
  expect(url.searchParams.get("status")).toBe("unread")
  expect(url.searchParams.get("category")).toBe("session")
  expect(url.searchParams.get("severity")).toBe("error")
  expect(url.searchParams.get("sessionID")).toBe("session/001 会话")
  expect(url.searchParams.get("cursor")).toBe("notification:0001/下一 页")
  expect(url.searchParams.get("limit")).toBe("50")
  expect(requests[0]?.url).toContain(
    "?status=unread&category=session&severity=error&sessionID=session%2F001+%E4%BC%9A%E8%AF%9D&cursor=notification%3A0001%2F%E4%B8%8B%E4%B8%80+%E9%A1%B5&limit=50",
  )
})

test("omits notification list query parameters that are not provided", async () => {
  const { client, requests } = makeClient(page)

  await client.notifications.list({ limit: 20 })

  expect(requests[0]?.url).toBe("http://nexum.test/api/nexum/notifications?limit=20")
})

test("reads the notification unread count", async () => {
  const { client, requests } = makeClient({ unreadCount: 3 })

  const response = await client.notifications.unreadCount()

  expect(requests[0]?.url).toBe("http://nexum.test/api/nexum/notifications/unread-count")
  expect(requests[0]?.method).toBe("GET")
  expect(response.data).toEqual({ unreadCount: 3 })
  expect(response.meta.traceId).toBe("trace-1")
})

test("reads the notification preference", async () => {
  const { client, requests } = makeClient(preference)

  const response = await client.notifications.preferences()

  expect(requests[0]?.url).toBe("http://nexum.test/api/nexum/notifications/preferences")
  expect(requests[0]?.method).toBe("GET")
  expect(await requests[0]?.text()).toBe("")
  expect(response.data).toEqual(preference)
})

test("updates the notification preference with a JSON body", async () => {
  const { client, requests } = makeClient(preference)

  const response = await client.notifications.updatePreferences({
    mutedCategories: ["plugin"],
    realtimeEnabled: false,
  })

  expect(requests[0]?.url).toBe("http://nexum.test/api/nexum/notifications/preferences")
  expect(requests[0]?.method).toBe("PUT")
  expect(requests[0]?.headers.get("content-type")).toBe("application/json")
  expect(requests[0]?.headers.get("accept")).toBe("application/json")
  expect(await requests[0]?.json()).toEqual({ mutedCategories: ["plugin"], realtimeEnabled: false })
  expect(response.data).toEqual(preference)
})

test("creates a notification and returns the create result envelope", async () => {
  const { client, requests } = makeClient({ notification, suppressed: false })

  const response = await client.notifications.create({
    category: "session",
    severity: "error",
    title: "Session 运行失败",
    body: "Session session_001 运行失败",
    sessionID: "session_001",
    sourceType: "runtime-event",
    sourceID: "event_001",
    dedupeKey: "session.failed:event_001",
  })

  expect(requests[0]?.url).toBe("http://nexum.test/api/nexum/notifications")
  expect(requests[0]?.method).toBe("POST")
  expect(await requests[0]?.json()).toEqual({
    category: "session",
    severity: "error",
    title: "Session 运行失败",
    body: "Session session_001 运行失败",
    sessionID: "session_001",
    sourceType: "runtime-event",
    sourceID: "event_001",
    dedupeKey: "session.failed:event_001",
  })
  expect(response.data).toEqual({ notification, suppressed: false })
})

test("encodes the notification id when marking a notification read", async () => {
  const { client, requests } = makeClient(notification)

  const response = await client.notifications.markRead("notification/001 语音 提案")

  expect(requests[0]?.url).toBe(
    "http://nexum.test/api/nexum/notifications/notification%2F001%20%E8%AF%AD%E9%9F%B3%20%E6%8F%90%E6%A1%88/read",
  )
  expect(requests[0]?.method).toBe("POST")
  expect(await requests[0]?.text()).toBe("")
  expect(response.data).toEqual(notification)
})

test("encodes the notification id when marking a notification unread", async () => {
  const { client, requests } = makeClient(notification)

  const response = await client.notifications.markUnread("notification/001 语音 提案")

  expect(requests[0]?.url).toBe(
    "http://nexum.test/api/nexum/notifications/notification%2F001%20%E8%AF%AD%E9%9F%B3%20%E6%8F%90%E6%A1%88/unread",
  )
  expect(requests[0]?.method).toBe("POST")
  expect(await requests[0]?.text()).toBe("")
  expect(response.data).toEqual(notification)
})

test("marks all notifications read without a body when no input is provided", async () => {
  const { client, requests } = makeClient({ updated: 4, unreadCount: 0 })

  const response = await client.notifications.markAllRead()

  expect(requests[0]?.url).toBe("http://nexum.test/api/nexum/notifications/read-all")
  expect(requests[0]?.method).toBe("POST")
  expect(await requests[0]?.text()).toBe("")
  expect(response.data).toEqual({ updated: 4, unreadCount: 0 })
})

test("marks all notifications read with a JSON filter body when input is provided", async () => {
  const { client, requests } = makeClient({ updated: 2, unreadCount: 1 })

  const response = await client.notifications.markAllRead({
    category: "subagent",
    sessionID: "session/001 会话",
  })

  expect(requests[0]?.url).toBe("http://nexum.test/api/nexum/notifications/read-all")
  expect(requests[0]?.method).toBe("POST")
  expect(await requests[0]?.json()).toEqual({ category: "subagent", sessionID: "session/001 会话" })
  expect(response.data).toEqual({ updated: 2, unreadCount: 1 })
})

test("encodes the notification id when removing a notification", async () => {
  const { client, requests } = makeClient({ notificationID: "notification/001 语音 提案", deleted: true })

  const response = await client.notifications.remove("notification/001 语音 提案")

  expect(requests[0]?.url).toBe(
    "http://nexum.test/api/nexum/notifications/notification%2F001%20%E8%AF%AD%E9%9F%B3%20%E6%8F%90%E6%A1%88",
  )
  expect(requests[0]?.method).toBe("DELETE")
  expect(await requests[0]?.text()).toBe("")
  expect(response.data).toEqual({ notificationID: "notification/001 语音 提案", deleted: true })
})

test("surfaces a missing notification as NexumClientError with the stable code", async () => {
  const client = makeFailingClient(404, {
    errorCode: "NEXUM_NOTIFICATION_NOT_FOUND",
    message: "通知不存在",
    traceId: "trace-missing",
    meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace-missing" },
  })

  const failure = await client.notifications.markRead("missing").catch((error: unknown) => error)

  expect(failure).toBeInstanceOf(NexumClientError)
  expect((failure as NexumClientError).status).toBe(404)
  expect((failure as NexumClientError).code).toBe("NEXUM_NOTIFICATION_NOT_FOUND")
  expect((failure as NexumClientError).traceId).toBe("trace-missing")
})

test("surfaces an invalid preference update as NexumClientError with the stable code", async () => {
  const client = makeFailingClient(400, {
    errorCode: "NEXUM_NOTIFICATION_PREFERENCE_INVALID",
    message: "通知偏好无效",
    traceId: "trace-preference",
    meta: { protocolVersion: "nexum.runtime.v1", traceId: "trace-preference" },
  })

  const failure = await client.notifications
    .updatePreferences({ realtimeEnabled: true })
    .catch((error: unknown) => error)

  expect(failure).toBeInstanceOf(NexumClientError)
  expect((failure as NexumClientError).status).toBe(400)
  expect((failure as NexumClientError).code).toBe("NEXUM_NOTIFICATION_PREFERENCE_INVALID")
})

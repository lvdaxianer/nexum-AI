import { expect, test } from "bun:test"
import {
  NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT,
  NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
  NexumNotificationStoreError,
  type NexumNotification,
  type NexumNotificationEvent,
  type NexumNotificationFilter,
  type NexumNotificationPreference,
  type NexumNotificationStore,
  type NexumNotificationStorePage,
  type RuntimeEvent,
  type RuntimeEventInput,
} from "@nexum/core"
import type { NexumEventHub } from "@nexum/persistence"
import {
  createNotificationAwareEventHub,
  createNexumNotificationService,
  mapRuntimeEventToNotification,
} from "../src/notification-runtime.ts"

const NOW = "2026-12-21T10:00:00.000Z"

const EXPECTED_MAPPINGS = [
  ["session.completed", "session", "success", "Session 运行完成"],
  ["session.failed", "session", "error", "Session 运行失败"],
  ["session.cancelled", "session", "info", "Session 已取消"],
  ["run.failed", "session", "error", "运行失败"],
  ["run.timeout", "session", "error", "运行超时"],
  ["subagent.result.ready", "subagent", "success", "子代理结果已就绪"],
  ["subagent.failed", "subagent", "error", "子代理失败"],
  ["subagent.cancelled", "subagent", "info", "子代理已取消"],
  ["workspace.integration.conflicted", "workspace", "warning", "工作区集成冲突"],
  ["workspace.failed", "workspace", "error", "工作区失败"],
  ["workspace.cleaned", "workspace", "success", "工作区已清理"],
  ["plugin.failed", "plugin", "warning", "插件运行失败"],
  ["coding-loop.limit.reached", "session", "warning", "达到循环上限"],
  ["permission.requested", "session", "warning", "等待权限确认"],
] as const

function runtimeEvent(type: string, eventID?: string): RuntimeEvent {
  return { type, sessionID: "session_001", sequence: 1, ...(eventID === undefined ? {} : { eventID }) }
}

interface TestNotificationStore extends NexumNotificationStore {
  readonly records: Map<string, NexumNotification>
  readonly calls: { create: number; update: number; delete: number; markAllRead: number }
}

interface TestNotificationStoreOptions {
  /** 强制每页最大条数，用于覆盖跨页扫描的 dedupe 查找。 */
  readonly maxPageSize?: number
  readonly createError?: Error
}

function createTestNotificationStore(options: TestNotificationStoreOptions = {}): TestNotificationStore {
  const records = new Map<string, NexumNotification>()
  const preferences = new Map<string, NexumNotificationPreference>()
  const calls = { create: 0, update: 0, delete: 0, markAllRead: 0 }
  let created = 0

  const matches = (item: NexumNotification, filter?: NexumNotificationFilter): boolean => {
    if (!filter) return true
    if (filter.status === "read" && item.readAt === undefined) return false
    if (filter.status === "unread" && item.readAt !== undefined) return false
    if (filter.category !== undefined && item.category !== filter.category) return false
    if (filter.severity !== undefined && item.severity !== filter.severity) return false
    if (filter.sessionID !== undefined && item.sessionID !== filter.sessionID) return false
    return true
  }

  const ordered = (recipientID: string, filter?: NexumNotificationFilter): NexumNotification[] =>
    [...records.values()]
      .filter((item) => item.recipientID === recipientID && matches(item, filter))
      .sort((left, right) => {
        const byCreatedAt = right.createdAt.localeCompare(left.createdAt)
        if (byCreatedAt !== 0) return byCreatedAt
        return right.notificationID.localeCompare(left.notificationID)
      })

  const defaultPreference = (recipientID: string): NexumNotificationPreference => ({
    recipientID,
    mutedCategories: [],
    mutedSeverities: [],
    realtimeEnabled: true,
    updatedAt: NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT,
  })

  return {
    records,
    calls,
    list: async (query): Promise<NexumNotificationStorePage> => {
      const all = ordered(query.recipientID, query.filter)
      const cursorIndex =
        query.cursor === undefined ? undefined : all.findIndex((item) => item.notificationID === query.cursor)
      if (cursorIndex === -1) throw new NexumNotificationStoreError("invalid_cursor")
      const start = cursorIndex === undefined ? 0 : cursorIndex + 1
      const limit = Math.min(query.limit ?? all.length, options.maxPageSize ?? all.length)
      const items = all.slice(start, start + limit)
      const last = items.at(-1)
      if (last && start + limit < all.length) return { items, nextCursor: last.notificationID, total: all.length }
      return { items, total: all.length }
    },
    get: async (notificationID) => records.get(notificationID),
    create: async (input) => {
      calls.create += 1
      if (options.createError) throw options.createError
      const recipientID = input.recipientID ?? NEXUM_NOTIFICATION_DEFAULT_RECIPIENT
      if (input.dedupeKey !== undefined) {
        const existing = [...records.values()].find(
          (item) => item.recipientID === recipientID && item.dedupeKey === input.dedupeKey,
        )
        if (existing) return existing
      }
      created += 1
      const timestamp = `2026-12-21T00:00:${String(created).padStart(2, "0")}.000Z`
      const notification: NexumNotification = {
        notificationID: `notification_${String(created).padStart(3, "0")}`,
        recipientID,
        category: input.category,
        severity: input.severity,
        title: input.title,
        body: input.body,
        ...(input.sessionID !== undefined ? { sessionID: input.sessionID } : {}),
        ...(input.sourceType !== undefined ? { sourceType: input.sourceType } : {}),
        ...(input.sourceID !== undefined ? { sourceID: input.sourceID } : {}),
        ...(input.dedupeKey !== undefined ? { dedupeKey: input.dedupeKey } : {}),
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      records.set(notification.notificationID, notification)
      return notification
    },
    update: async (notification) => {
      calls.update += 1
      records.set(notification.notificationID, notification)
      return notification
    },
    delete: async (notificationID) => {
      calls.delete += 1
      return records.delete(notificationID)
    },
    unreadCount: async (recipientID) =>
      [...records.values()].filter((item) => item.recipientID === recipientID && item.readAt === undefined).length,
    markAllRead: async (recipientID, markOptions) => {
      calls.markAllRead += 1
      const targets = [...records.values()].filter(
        (item) => item.recipientID === recipientID && item.readAt === undefined && matches(item, markOptions.filter),
      )
      for (const item of targets) {
        records.set(item.notificationID, { ...item, readAt: markOptions.readAt, updatedAt: markOptions.readAt })
      }
      return targets.length
    },
    getPreference: async (recipientID) => preferences.get(recipientID) ?? defaultPreference(recipientID),
    updatePreference: async (recipientID, update) => {
      const current = preferences.get(recipientID) ?? defaultPreference(recipientID)
      const next: NexumNotificationPreference = {
        recipientID,
        mutedCategories: update.mutedCategories ?? current.mutedCategories,
        mutedSeverities: update.mutedSeverities ?? current.mutedSeverities,
        realtimeEnabled: update.realtimeEnabled ?? current.realtimeEnabled,
        updatedAt: NOW,
      }
      preferences.set(recipientID, next)
      return next
    },
  }
}

async function captureFailure(operation: Promise<unknown>): Promise<unknown> {
  return operation.then(
    () => undefined,
    (error: unknown) => error,
  )
}

async function storeErrorCode(operation: Promise<unknown>): Promise<string | undefined> {
  const failure = await captureFailure(operation)
  return failure instanceof NexumNotificationStoreError ? failure.code : undefined
}

async function* emptyRuntimeEvents(): AsyncGenerator<RuntimeEvent> {}

interface FakeEventHub {
  readonly hub: NexumEventHub
  readonly calls: string[]
  readonly committed: RuntimeEvent[]
}

interface FakeEventHubOptions {
  readonly publishError?: Error
  /** 模拟没有 oldestSequence/ready 的旧 Hub 实现。 */
  readonly withoutOptionals?: boolean
}

function createFakeEventHub(options: FakeEventHubOptions = {}): FakeEventHub {
  const calls: string[] = []
  const committed: RuntimeEvent[] = []
  let sequence = 0
  const base: NexumEventHub = {
    subscribe: (sessionID, subscription) => {
      calls.push(`subscribe:${sessionID}:${subscription?.afterSequence ?? "none"}`)
      return emptyRuntimeEvents()
    },
    replay: async (sessionID, subscription) => {
      calls.push(`replay:${sessionID}:${subscription?.afterSequence ?? "none"}`)
      return []
    },
    lastSequence: (sessionID) => {
      calls.push(`lastSequence:${sessionID}`)
      return sequence
    },
    nextSequence: async (sessionID) => {
      calls.push(`nextSequence:${sessionID}`)
      return sequence + 1
    },
    append: async (event) => {
      calls.push(`append:${event.type}`)
      sequence += 1
      const committedEvent: RuntimeEvent = {
        ...event,
        eventID: event.eventID ?? `hub_event_${sequence}`,
        occurredAt: event.occurredAt ?? "2026-12-21T00:00:00.000Z",
        sequence,
      }
      committed.push(committedEvent)
      return committedEvent
    },
    delete: async (sessionID) => {
      calls.push(`delete:${sessionID}`)
    },
    publish: async (event) => {
      calls.push(`publish:${event.type}`)
      if (options.publishError) throw options.publishError
    },
  }
  const hub: NexumEventHub = options.withoutOptionals
    ? base
    : {
        ...base,
        oldestSequence: async (sessionID) => {
          calls.push(`oldestSequence:${sessionID}`)
          return 1
        },
        ready: async () => {
          calls.push("ready")
        },
      }
  return { hub, calls, committed }
}

test("maps the 14 runtime events to notification inputs", () => {
  expect(EXPECTED_MAPPINGS).toHaveLength(14)
  for (const [type, category, severity, title] of EXPECTED_MAPPINGS) {
    const mapped = mapRuntimeEventToNotification(runtimeEvent(type, "event_001"))
    expect(mapped?.category).toBe(category)
    expect(mapped?.severity).toBe(severity)
    expect(mapped?.title).toBe(title)
    expect(mapped?.dedupeKey).toBe(`${type}:event_001`)
    expect(mapped?.sourceType).toBe("runtime-event")
    expect(mapped?.sourceID).toBe("event_001")
    expect(mapped?.sessionID).toBe("session_001")
    expect(mapped?.recipientID).toBe(NEXUM_NOTIFICATION_DEFAULT_RECIPIENT)
    expect(mapped?.body).toContain("session_001")
  }
})

test("includes typed error metadata in failure notifications", () => {
  const mapped = mapRuntimeEventToNotification({
    ...runtimeEvent("run.failed", "event_typed_error"),
    data: {
      error: {
        code: "NEXUM_MODEL_NETWORK_ERROR",
        type: "network",
        recoveryAction: "retry",
      },
    },
  })

  expect(mapped?.body).toContain("network/NEXUM_MODEL_NETWORK_ERROR")
  expect(mapped?.body).toContain("恢复动作：retry")
})

test("skips unknown events and events without an eventID", () => {
  expect(mapRuntimeEventToNotification(runtimeEvent("session.started", "event_001"))).toBeUndefined()
  expect(mapRuntimeEventToNotification(runtimeEvent("session.completed"))).toBeUndefined()
  expect(mapRuntimeEventToNotification(runtimeEvent("session.completed", ""))).toBeUndefined()
})

test("suppresses notifications muted by preference without storing or publishing", async () => {
  const store = createTestNotificationStore()
  const service = createNexumNotificationService({ store, now: () => NOW })
  const events: NexumNotificationEvent[] = []
  service.subscribe((event) => events.push(event))
  await service.updatePreference("local", { mutedCategories: ["subagent"] })

  const mutedByCategory = await service.create({
    category: "subagent",
    severity: "success",
    title: "子代理结果已就绪",
    body: "Session session_001 子代理结果已就绪",
  })
  await service.updatePreference("local", { mutedCategories: [], mutedSeverities: ["info"] })
  const mutedBySeverity = await service.create({
    category: "session",
    severity: "info",
    title: "Session 已取消",
    body: "Session session_001 已取消",
  })

  expect(mutedByCategory).toEqual({ suppressed: true })
  expect(mutedByCategory.notification).toBeUndefined()
  expect(mutedBySeverity).toEqual({ suppressed: true })
  expect(mutedBySeverity.notification).toBeUndefined()
  expect(store.calls.create).toBe(0)
  expect(store.records.size).toBe(0)
  expect(events).toEqual([])
})

test("returns the existing notification for a duplicate dedupeKey without a second event", async () => {
  const store = createTestNotificationStore()
  const service = createNexumNotificationService({ store, now: () => NOW })
  const events: NexumNotificationEvent[] = []
  service.subscribe((event) => events.push(event))
  const input = {
    category: "session",
    severity: "success",
    title: "Session 运行完成",
    body: "Session session_001 运行完成",
    dedupeKey: "session.completed:event_001",
  } as const

  const first = await service.create(input)
  const second = await service.create(input)

  expect(first.suppressed).toBe(false)
  expect(second.suppressed).toBe(false)
  expect(second.notification?.notificationID).toBe(first.notification?.notificationID)
  expect(store.calls.create).toBe(1)
  expect(store.records.size).toBe(1)
  expect(events.map((event) => event.type)).toEqual(["notification.created"])
})

test("finds a dedupeKey that lives on a later page", async () => {
  const store = createTestNotificationStore({ maxPageSize: 2 })
  const service = createNexumNotificationService({ store, now: () => NOW })
  const events: NexumNotificationEvent[] = []
  service.subscribe((event) => events.push(event))

  const oldest = await service.create({
    category: "session",
    severity: "success",
    title: "Session 运行完成",
    body: "Session session_001 运行完成",
    dedupeKey: "session.completed:event_001",
  })
  await service.create({
    category: "session",
    severity: "error",
    title: "Session 运行失败",
    body: "Session session_001 运行失败",
    dedupeKey: "session.failed:event_002",
  })
  await service.create({
    category: "session",
    severity: "info",
    title: "Session 已取消",
    body: "Session session_001 已取消",
    dedupeKey: "session.cancelled:event_003",
  })
  const repeated = await service.create({
    category: "session",
    severity: "success",
    title: "Session 运行完成",
    body: "Session session_001 运行完成",
    dedupeKey: "session.completed:event_001",
  })

  expect(repeated.notification?.notificationID).toBe(oldest.notification?.notificationID)
  expect(store.records.size).toBe(3)
  expect(events).toHaveLength(3)
})

test("markRead and markUnread are idempotent and publish one event per real change", async () => {
  const store = createTestNotificationStore()
  const service = createNexumNotificationService({ store, now: () => NOW })
  const created = await service.create({
    category: "session",
    severity: "success",
    title: "Session 运行完成",
    body: "Session session_001 运行完成",
  })
  const notificationID = created.notification?.notificationID ?? ""
  const events: NexumNotificationEvent[] = []
  service.subscribe((event) => events.push(event))

  const read = await service.markRead(notificationID)
  const readAgain = await service.markRead(notificationID)

  expect(read?.readAt).toBe(NOW)
  expect(readAgain?.readAt).toBe(NOW)
  expect(store.calls.update).toBe(1)
  expect(events.map((event) => event.type)).toEqual(["notification.updated"])
  expect(events[0]?.notification?.readAt).toBe(NOW)

  const unread = await service.markUnread(notificationID)
  const unreadAgain = await service.markUnread(notificationID)

  expect(unread?.readAt).toBeUndefined()
  expect(unreadAgain?.readAt).toBeUndefined()
  expect(store.calls.update).toBe(2)
  expect(events.map((event) => event.type)).toEqual(["notification.updated", "notification.updated"])

  expect(await service.markRead("notification_missing")).toBeUndefined()
  expect(await service.markUnread("notification_missing")).toBeUndefined()
  expect(store.calls.update).toBe(2)
  expect(events).toHaveLength(2)
})

test("markAllRead publishes read_all only when it updated rows", async () => {
  const store = createTestNotificationStore()
  const service = createNexumNotificationService({ store, now: () => NOW })
  const events: NexumNotificationEvent[] = []
  service.subscribe((event) => events.push(event))

  expect(await service.markAllRead({ recipientID: "local" })).toEqual({ updated: 0, unreadCount: 0 })
  expect(events).toEqual([])

  await service.create({
    category: "session",
    severity: "success",
    title: "Session 运行完成",
    body: "Session session_001 运行完成",
  })
  await service.create({
    category: "subagent",
    severity: "error",
    title: "子代理失败",
    body: "Session session_001 子代理失败",
  })

  expect(await service.markAllRead({ recipientID: "local", filter: { category: "session" } })).toEqual({
    updated: 1,
    unreadCount: 1,
  })
  expect(events.filter((event) => event.type === "notification.read_all")).toEqual([
    { type: "notification.read_all", recipientID: "local", updated: 1, occurredAt: NOW },
  ])
})

test("delete publishes notification.deleted only when a row was removed", async () => {
  const store = createTestNotificationStore()
  const service = createNexumNotificationService({ store, now: () => NOW })
  const created = await service.create({
    category: "session",
    severity: "success",
    title: "Session 运行完成",
    body: "Session session_001 运行完成",
  })
  const notificationID = created.notification?.notificationID ?? ""
  const events: NexumNotificationEvent[] = []
  service.subscribe((event) => events.push(event))

  expect(await service.delete("notification_missing")).toBe(false)
  expect(await service.delete(notificationID)).toBe(true)
  expect(events).toEqual([
    { type: "notification.deleted", recipientID: "local", notificationID, occurredAt: NOW },
  ])
  expect(store.records.size).toBe(0)
})

test("subscribe returns an unsubscribe function and isolates listener failures", async () => {
  const store = createTestNotificationStore()
  const service = createNexumNotificationService({ store, now: () => NOW })
  const received: NexumNotificationEvent[] = []
  const unsubscribe = service.subscribe((event) => received.push(event))
  service.subscribe(() => {
    throw new Error("监听器故障")
  })

  await service.create({
    category: "session",
    severity: "success",
    title: "Session 运行完成",
    body: "Session session_001 运行完成",
  })
  expect(received).toHaveLength(1)

  unsubscribe()
  await service.create({
    category: "session",
    severity: "error",
    title: "Session 运行失败",
    body: "Session session_001 运行失败",
  })
  expect(received).toHaveLength(1)
})

test("observeRuntimeEvent creates a notification and swallows store failures", async () => {
  const store = createTestNotificationStore()
  const service = createNexumNotificationService({ store, now: () => NOW })
  const events: NexumNotificationEvent[] = []
  service.subscribe((event) => events.push(event))

  await service.observeRuntimeEvent(runtimeEvent("session.started", "event_001"))
  expect(events).toEqual([])

  await service.observeRuntimeEvent(runtimeEvent("session.completed", "event_002"))
  await service.observeRuntimeEvent(runtimeEvent("session.completed", "event_002"))
  expect(events).toHaveLength(1)
  expect(events[0]?.notification?.dedupeKey).toBe("session.completed:event_002")
  expect(events[0]?.notification?.sourceID).toBe("event_002")

  const failingStore = createTestNotificationStore({ createError: new Error("通知存储不可用") })
  const failingService = createNexumNotificationService({ store: failingStore, now: () => NOW })
  await failingService.observeRuntimeEvent(runtimeEvent("session.failed", "event_003"))
})

test("list applies the default limit, validates limit and passes paging through the store", async () => {
  const store = createTestNotificationStore()
  const service = createNexumNotificationService({ store, now: () => NOW })
  for (const index of [1, 2, 3]) {
    await service.create({
      category: "session",
      severity: "success",
      title: `通知 ${index}`,
      body: `Session session_001 通知 ${index}`,
    })
  }

  const page = await service.list({ recipientID: "local", limit: 2 })
  expect(page.items).toHaveLength(2)
  expect(page.total).toBe(3)
  expect(page.unreadCount).toBe(3)
  expect(page.nextCursor).toBeDefined()

  const next = await service.list({ recipientID: "local", limit: 2, cursor: page.nextCursor })
  expect(next.items).toHaveLength(1)
  expect(next.nextCursor).toBeUndefined()
  expect(next.total).toBe(3)

  const defaulted = await service.list({ recipientID: "local" })
  expect(defaulted.items).toHaveLength(3)
  expect(defaulted.unreadCount).toBe(await service.unreadCount({ recipientID: "local" }))

  const first = page.items[0]
  expect(await service.get(first?.notificationID ?? "")).toEqual(first)
  expect(await service.get("notification_missing")).toBeUndefined()

  expect(await storeErrorCode(service.list({ recipientID: "local", limit: 0 }))).toBe("invalid_input")
  expect(await storeErrorCode(service.list({ recipientID: "local", limit: 101 }))).toBe("invalid_input")
  expect(await storeErrorCode(service.list({ recipientID: "local", limit: 1.5 }))).toBe("invalid_input")
  expect(await storeErrorCode(service.list({ recipientID: "local", cursor: "notification_missing" }))).toBe(
    "invalid_cursor",
  )
})

test("updatePreference dedupes and sorts muted lists", async () => {
  const store = createTestNotificationStore()
  const service = createNexumNotificationService({ store, now: () => NOW })

  const updated = await service.updatePreference("local", {
    mutedCategories: ["workspace", "session", "workspace"],
    mutedSeverities: ["warning", "info", "warning"],
  })

  expect(updated.mutedCategories).toEqual(["session", "workspace"])
  expect(updated.mutedSeverities).toEqual(["info", "warning"])
  expect(updated.realtimeEnabled).toBe(true)
  expect(await service.getPreference("local")).toEqual(updated)
  expect(await service.getPreference("other")).toEqual({
    recipientID: "other",
    mutedCategories: [],
    mutedSeverities: [],
    realtimeEnabled: true,
    updatedAt: NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT,
  })
})

test("aware hub delegates every member and observes committed events", async () => {
  const store = createTestNotificationStore()
  const service = createNexumNotificationService({ store, now: () => NOW })
  const fake = createFakeEventHub()
  const aware = createNotificationAwareEventHub(fake.hub, service)

  await aware.publish(runtimeEvent("session.started", "event_publish"))
  const input: RuntimeEventInput = { type: "session.completed", sessionID: "session_001" }
  const committed = await aware.append(input)
  expect(committed.eventID).toBe("hub_event_1")

  expect(await aware.replay("session_001", { afterSequence: 2 })).toEqual([])
  const streamed: RuntimeEvent[] = []
  for await (const event of aware.subscribe("session_001", { afterSequence: 3 })) streamed.push(event)
  expect(streamed).toEqual([])
  expect(aware.lastSequence("session_001")).toBe(1)
  expect(await aware.nextSequence("session_001")).toBe(2)
  await aware.delete("session_001")
  await aware.ready?.()
  expect(await aware.oldestSequence?.("session_001")).toBe(1)

  expect(fake.calls).toEqual([
    "publish:session.started",
    "append:session.completed",
    "replay:session_001:2",
    "subscribe:session_001:3",
    "lastSequence:session_001",
    "nextSequence:session_001",
    "delete:session_001",
    "ready",
    "oldestSequence:session_001",
  ])
  expect(fake.committed.map((event) => event.eventID)).toEqual(["hub_event_1"])

  // 只有 append 的 committedEvent 带 eventID，因此 publish 的未映射事件不产生通知
  expect(store.records.size).toBe(1)
  const [notification] = [...store.records.values()]
  expect(notification?.dedupeKey).toBe("session.completed:hub_event_1")
  expect(notification?.sourceID).toBe("hub_event_1")
  expect(notification?.body).toContain("session_001")
})

test("aware hub only forwards optional members that the wrapped hub provides", async () => {
  const store = createTestNotificationStore()
  const service = createNexumNotificationService({ store, now: () => NOW })
  const minimal = createFakeEventHub({ withoutOptionals: true })
  const aware = createNotificationAwareEventHub(minimal.hub, service)

  expect(aware.ready).toBeUndefined()
  expect(aware.oldestSequence).toBeUndefined()
  expect(minimal.hub.ready).toBeUndefined()
  expect(minimal.hub.oldestSequence).toBeUndefined()

  // 包装不会就地改造原 Hub 实例：直接经原实例发布不会产生通知
  await minimal.hub.publish(runtimeEvent("session.completed", "event_direct"))
  expect(store.records.size).toBe(0)
  expect(minimal.calls).toEqual(["publish:session.completed"])
})

test("notification failures never break event publishing", async () => {
  const failingStore = createTestNotificationStore({ createError: new Error("通知存储不可用") })
  const service = createNexumNotificationService({ store: failingStore, now: () => NOW })
  const fake = createFakeEventHub()
  const aware = createNotificationAwareEventHub(fake.hub, service)

  await aware.publish(runtimeEvent("session.completed", "event_001"))
  const committed = await aware.append({ type: "session.failed", sessionID: "session_001" })

  expect(committed.eventID).toBe("hub_event_1")
  expect(fake.calls).toEqual(["publish:session.completed", "append:session.failed"])
  expect(failingStore.records.size).toBe(0)
})

test("aware hub propagates underlying hub failures and skips notifications", async () => {
  const store = createTestNotificationStore()
  const service = createNexumNotificationService({ store, now: () => NOW })
  const fake = createFakeEventHub({ publishError: new Error("事件写入失败") })
  const aware = createNotificationAwareEventHub(fake.hub, service)

  const failure = await captureFailure(aware.publish(runtimeEvent("session.completed", "event_001")))

  expect(failure).toBeInstanceOf(Error)
  expect((failure as Error).message).toBe("事件写入失败")
  expect(store.records.size).toBe(0)
})

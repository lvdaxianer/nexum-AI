import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Database } from "bun:sqlite"
import { NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT, NexumNotificationStoreError } from "@nexum/core"
import type { NexumNotification, NexumNotificationStore } from "@nexum/core"
import {
  createSqliteNotificationStore,
  createSqlitePersistence,
  NexumSqlitePersistenceError,
  openNexumSqliteDatabase,
} from "../src/index.ts"
import type { NexumSqliteDatabase } from "../src/index.ts"

const directories: string[] = []
const databases: NexumSqliteDatabase[] = []

afterEach(async () => {
  databases.splice(0).forEach((database) => database.close())
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

async function createStore(): Promise<NexumNotificationStore> {
  const database = await openNexumSqliteDatabase(":memory:")
  databases.push(database)
  return createSqliteNotificationStore(database.database)
}

function withCreatedAt(notification: NexumNotification, createdAt: string): NexumNotification {
  return { ...notification, createdAt, updatedAt: createdAt }
}

function userVersion(database: Database): number {
  return (database.query("PRAGMA user_version").get() as { readonly user_version?: number } | null)?.user_version ?? 0
}

test("默认 recipient 为 local 且未提供的可选字段不写入记录", async () => {
  const store = await createStore()
  const notification = await store.create({ category: "session", severity: "info", title: "标题", body: "正文" })

  expect(notification.recipientID).toBe("local")
  expect(notification.readAt).toBeUndefined()
  expect(notification.createdAt).toBe(notification.updatedAt)
  expect(Object.keys(notification)).not.toContain("sessionID")
  expect(Object.keys(notification)).not.toContain("dedupeKey")
  expect(Object.keys(notification)).not.toContain("readAt")
  expect((await store.list({ recipientID: "local" })).total).toBe(1)
  expect((await store.list({ recipientID: "remote" })).total).toBe(0)
  expect(await store.get(notification.notificationID)).toMatchObject({ title: "标题", body: "正文" })
})

test("可选字段写入后原样读回", async () => {
  const store = await createStore()
  const created = await store.create({
    category: "subagent",
    severity: "warning",
    title: "子代理",
    body: "正文",
    sessionID: "ses_1",
    sourceType: "runtime-event",
    sourceID: "evt_1",
    dedupeKey: "dedupe-1",
  })

  expect(await store.get(created.notificationID)).toEqual(created)
})

test("dedupeKey 在同一 recipient 内幂等且跨 recipient 互不影响", async () => {
  const store = await createStore()
  const first = await store.create({
    category: "session",
    severity: "info",
    title: "首次",
    body: "正文",
    dedupeKey: "dedupe-1",
  })
  const duplicate = await store.create({
    category: "session",
    severity: "warning",
    title: "重复",
    body: "正文",
    dedupeKey: "dedupe-1",
  })

  expect(duplicate.notificationID).toBe(first.notificationID)
  expect(duplicate.title).toBe("首次")
  expect(duplicate.severity).toBe("info")
  expect(duplicate.createdAt).toBe(first.createdAt)
  expect(duplicate.updatedAt).toBe(first.updatedAt)
  expect((await store.list({ recipientID: "local" })).total).toBe(1)

  const otherRecipient = await store.create({
    recipientID: "remote",
    category: "session",
    severity: "info",
    title: "首次",
    body: "正文",
    dedupeKey: "dedupe-1",
  })
  expect(otherRecipient.notificationID).not.toBe(first.notificationID)
  expect((await store.list({ recipientID: "remote" })).total).toBe(1)
  expect((await store.list({ recipientID: "local" })).total).toBe(1)

  const emptyKey = await store.create({ category: "session", severity: "info", title: "空 key", body: "正文", dedupeKey: "" })
  const emptyKeyAgain = await store.create({ category: "session", severity: "info", title: "空 key", body: "正文", dedupeKey: "" })
  expect(emptyKeyAgain.notificationID).not.toBe(emptyKey.notificationID)
  expect((await store.list({ recipientID: "local" })).total).toBe(3)
})

test("列表按 createdAt 降序、同 createdAt 按 notificationID 降序", async () => {
  const store = await createStore()
  const first = await store.create({ category: "system", severity: "info", title: "a", body: "b" })
  const second = await store.create({ category: "system", severity: "info", title: "b", body: "b" })
  const third = await store.create({ category: "system", severity: "info", title: "c", body: "b" })
  await store.update(withCreatedAt(first, "2026-12-20T00:00:00.000Z"))
  await store.update(withCreatedAt(second, "2026-12-20T00:00:00.000Z"))
  await store.update(withCreatedAt(third, "2026-12-21T00:00:00.000Z"))

  const tied = [first.notificationID, second.notificationID].sort().reverse()
  const page = await store.list({ recipientID: "local" })
  expect(page.items.map((item) => item.notificationID)).toEqual([third.notificationID, ...tied])
  expect(page.total).toBe(3)
  expect(page.nextCursor).toBeUndefined()
})

test("分页按 cursor 续页且 total 不受 cursor 与 limit 影响", async () => {
  const store = await createStore()
  const created = await Promise.all(
    [0, 1, 2, 3, 4].map(async (index) => {
      const notification = await store.create({ category: "system", severity: "info", title: `t${index}`, body: "b" })
      return store.update(withCreatedAt(notification, `2026-12-2${index}T00:00:00.000Z`))
    }),
  )
  const expectedOrder = created.map((record) => record.notificationID).reverse()

  const firstPage = await store.list({ recipientID: "local", limit: 2 })
  expect(firstPage.items.map((item) => item.notificationID)).toEqual(expectedOrder.slice(0, 2))
  expect(firstPage.nextCursor).toBe(expectedOrder[1])
  expect(firstPage.total).toBe(5)

  const secondPage = await store.list({ recipientID: "local", limit: 2, cursor: firstPage.nextCursor })
  expect(secondPage.items.map((item) => item.notificationID)).toEqual(expectedOrder.slice(2, 4))
  expect(secondPage.nextCursor).toBe(expectedOrder[3])
  expect(secondPage.total).toBe(5)

  const lastPage = await store.list({ recipientID: "local", limit: 2, cursor: secondPage.nextCursor })
  expect(lastPage.items.map((item) => item.notificationID)).toEqual(expectedOrder.slice(4))
  expect(lastPage.nextCursor).toBeUndefined()
  expect(lastPage.total).toBe(5)

  const defaultPage = await store.list({ recipientID: "local" })
  expect(defaultPage.items.map((item) => item.notificationID)).toEqual(expectedOrder)
  expect(defaultPage.nextCursor).toBeUndefined()
  expect(defaultPage.total).toBe(5)
})

test("过滤组合按 status、category、severity、sessionID 精确匹配", async () => {
  const store = await createStore()
  const unreadSession = await store.create({ category: "session", severity: "error", title: "unread", body: "b", sessionID: "s1" })
  const readSession = await store.update({
    ...(await store.create({ category: "session", severity: "error", title: "read", body: "b", sessionID: "s1" })),
    readAt: "2026-12-20T01:00:00.000Z",
    updatedAt: "2026-12-20T01:00:00.000Z",
  })
  const pluginNotification = await store.create({ category: "plugin", severity: "error", title: "plugin", body: "b", sessionID: "s2" })
  const infoNotification = await store.create({ category: "session", severity: "info", title: "info", body: "b", sessionID: "s1" })
  await store.create({ recipientID: "remote", category: "session", severity: "error", title: "remote", body: "b", sessionID: "s1" })

  const unread = await store.list({ recipientID: "local", filter: { status: "unread" } })
  expect(unread.items.map((item) => item.notificationID).sort()).toEqual(
    [unreadSession.notificationID, pluginNotification.notificationID, infoNotification.notificationID].sort(),
  )
  expect(unread.total).toBe(3)

  const read = await store.list({ recipientID: "local", filter: { status: "read" } })
  expect(read.items.map((item) => item.notificationID)).toEqual([readSession.notificationID])
  expect(read.total).toBe(1)

  const byCategory = await store.list({ recipientID: "local", filter: { category: "session" } })
  expect(byCategory.total).toBe(3)

  const bySeverity = await store.list({ recipientID: "local", filter: { severity: "error" } })
  expect(bySeverity.total).toBe(3)

  const bySession = await store.list({ recipientID: "local", filter: { sessionID: "s2" } })
  expect(bySession.items.map((item) => item.notificationID)).toEqual([pluginNotification.notificationID])

  const combined = await store.list({
    recipientID: "local",
    filter: { status: "unread", category: "session", severity: "info", sessionID: "s1" },
  })
  expect(combined.items.map((item) => item.notificationID)).toEqual([infoNotification.notificationID])
  expect(combined.total).toBe(1)

  const remote = await store.list({ recipientID: "remote" })
  expect(remote.items.map((item) => item.title)).toEqual(["remote"])
})

test("非法 cursor 抛 invalid_cursor 且非法 limit 抛 invalid_input", async () => {
  const store = await createStore()
  const notification = await store.create({ category: "system", severity: "info", title: "t", body: "b" })

  await expect(store.list({ recipientID: "local", cursor: "missing-notification" })).rejects.toBeInstanceOf(NexumNotificationStoreError)
  await expect(store.list({ recipientID: "local", cursor: "missing-notification" })).rejects.toMatchObject({ code: "invalid_cursor" })
  await expect(store.list({ recipientID: "local", limit: 0 })).rejects.toMatchObject({ code: "invalid_input" })
  await expect(store.list({ recipientID: "local", limit: -1 })).rejects.toMatchObject({ code: "invalid_input" })
  await expect(store.list({ recipientID: "local", limit: 2.5 })).rejects.toMatchObject({ code: "invalid_input" })

  const read = await store.update({ ...notification, readAt: "2026-12-20T00:00:00.000Z", updatedAt: "2026-12-20T00:00:00.000Z" })
  await expect(store.list({ recipientID: "local", filter: { status: "unread" }, cursor: read.notificationID })).rejects.toMatchObject({
    code: "invalid_cursor",
  })
  await expect(store.list({ recipientID: "remote", cursor: notification.notificationID })).rejects.toMatchObject({
    code: "invalid_cursor",
  })
})

test("unreadCount 随 update 覆盖读状态变化", async () => {
  const store = await createStore()
  const first = await store.create({ category: "session", severity: "info", title: "a", body: "b" })
  const second = await store.create({ category: "session", severity: "info", title: "b", body: "b" })
  await store.create({ recipientID: "remote", category: "session", severity: "info", title: "c", body: "b" })

  expect(await store.unreadCount("local")).toBe(2)
  expect(await store.unreadCount("remote")).toBe(1)

  const read = await store.update({ ...first, readAt: "2026-12-20T01:00:00.000Z", updatedAt: "2026-12-20T01:00:00.000Z" })
  expect(await store.get(first.notificationID)).toMatchObject({ readAt: "2026-12-20T01:00:00.000Z" })
  expect(await store.unreadCount("local")).toBe(1)

  const unreadAgain: NexumNotification = {
    notificationID: read.notificationID,
    recipientID: read.recipientID,
    category: read.category,
    severity: read.severity,
    title: read.title,
    body: read.body,
    createdAt: read.createdAt,
    updatedAt: "2026-12-20T02:00:00.000Z",
  }
  await store.update(unreadAgain)
  expect(await store.unreadCount("local")).toBe(2)
  expect(await store.get(first.notificationID)).toMatchObject({ updatedAt: "2026-12-20T02:00:00.000Z" })
  expect((await store.get(first.notificationID))?.readAt).toBeUndefined()
  expect((await store.get(second.notificationID))?.readAt).toBeUndefined()
})

test("markAllRead 只更新匹配 filter 的 unread 记录并返回条数", async () => {
  const store = await createStore()
  const matching = await store.create({ category: "session", severity: "error", title: "m1", body: "b", sessionID: "s1" })
  const matchingSecond = await store.create({ category: "session", severity: "error", title: "m2", body: "b", sessionID: "s2" })
  const alreadyRead = await store.update({
    ...(await store.create({ category: "session", severity: "error", title: "r", body: "b" })),
    readAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  })
  const otherCategory = await store.create({ category: "plugin", severity: "error", title: "p", body: "b" })
  await store.create({ recipientID: "remote", category: "session", severity: "error", title: "remote", body: "b" })

  const updated = await store.markAllRead("local", { readAt: "2026-12-22T00:00:00.000Z", filter: { category: "session", severity: "error" } })
  expect(updated).toBe(2)
  expect(await store.get(matching.notificationID)).toMatchObject({ readAt: "2026-12-22T00:00:00.000Z", updatedAt: "2026-12-22T00:00:00.000Z" })
  expect(await store.get(matchingSecond.notificationID)).toMatchObject({ readAt: "2026-12-22T00:00:00.000Z", updatedAt: "2026-12-22T00:00:00.000Z" })
  expect(await store.get(alreadyRead.notificationID)).toMatchObject({
    readAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  })
  expect((await store.get(otherCategory.notificationID))?.readAt).toBeUndefined()
  expect(await store.unreadCount("local")).toBe(1)
  expect(await store.unreadCount("remote")).toBe(1)

  expect(await store.markAllRead("local", { readAt: "2026-12-23T00:00:00.000Z", filter: { category: "session" } })).toBe(0)
  expect(await store.markAllRead("local", { readAt: "2026-12-23T00:00:00.000Z", filter: { status: "read" } })).toBe(0)
  expect(await store.markAllRead("local", { readAt: "2026-12-23T00:00:00.000Z" })).toBe(1)
  expect(await store.unreadCount("local")).toBe(0)
  expect(await store.unreadCount("remote")).toBe(1)
})

test("delete 存在返回 true 且不存在返回 false", async () => {
  const store = await createStore()
  const notification = await store.create({ category: "system", severity: "info", title: "t", body: "b" })

  expect(await store.delete(notification.notificationID)).toBe(true)
  expect(await store.get(notification.notificationID)).toBeUndefined()
  expect(await store.delete(notification.notificationID)).toBe(false)
  expect(await store.delete("missing-notification")).toBe(false)
  expect((await store.list({ recipientID: "local" })).total).toBe(0)
})

test("偏好默认值、合并与 updatedAt 变化", async () => {
  const store = await createStore()
  expect(await store.getPreference("local")).toEqual({
    recipientID: "local",
    mutedCategories: [],
    mutedSeverities: [],
    realtimeEnabled: true,
    updatedAt: NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT,
  })

  const muted = await store.updatePreference("local", {
    mutedCategories: ["session", "session", "plugin"],
    mutedSeverities: ["info", "info"],
  })
  expect(muted.mutedCategories).toEqual(["session", "plugin"])
  expect(muted.mutedSeverities).toEqual(["info"])
  expect(muted.realtimeEnabled).toBe(true)
  expect(muted.updatedAt).not.toBe(NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT)

  const merged = await store.updatePreference("local", { realtimeEnabled: false })
  expect(merged).toMatchObject({
    recipientID: "local",
    mutedCategories: ["session", "plugin"],
    mutedSeverities: ["info"],
    realtimeEnabled: false,
  })
  expect(Date.parse(merged.updatedAt)).toBeGreaterThanOrEqual(Date.parse(muted.updatedAt))
  expect(await store.getPreference("local")).toEqual(merged)
  expect(await store.getPreference("remote")).toMatchObject({
    recipientID: "remote",
    mutedCategories: [],
    mutedSeverities: [],
    realtimeEnabled: true,
  })
})

test("deleteBySession 跨 recipient 删除匹配 session 的通知", async () => {
  const store = await createStore()
  const kept = await store.create({ category: "session", severity: "info", title: "keep", body: "b", sessionID: "session-keep" })
  const removedLocal = await store.create({ category: "session", severity: "info", title: "drop", body: "b", sessionID: "session-drop" })
  const removedRemote = await store.create({
    recipientID: "remote",
    category: "session",
    severity: "info",
    title: "drop",
    body: "b",
    sessionID: "session-drop",
  })
  const noSession = await store.create({ category: "system", severity: "info", title: "no-session", body: "b" })

  const operation = store.deleteBySession
  expect(operation).toBeDefined()
  await operation?.("session-drop")

  expect(await store.get(removedLocal.notificationID)).toBeUndefined()
  expect(await store.get(removedRemote.notificationID)).toBeUndefined()
  expect(await store.get(kept.notificationID)).toBeDefined()
  expect(await store.get(noSession.notificationID)).toBeDefined()
  expect((await store.list({ recipientID: "local" })).total).toBe(2)
  expect((await store.list({ recipientID: "remote" })).total).toBe(0)
})

test("limit 超过上限时截断为 100 条", async () => {
  const store = await createStore()
  await Promise.all(
    Array.from({ length: 105 }, (_, index) => store.create({ category: "system", severity: "info", title: `t${index}`, body: "b" })),
  )

  const page = await store.list({ recipientID: "local", limit: 1000 })
  expect(page.items.length).toBe(100)
  expect(page.total).toBe(105)
  expect(page.nextCursor).toBe(page.items[99]?.notificationID)
})

test("新库迁移到 schema v2 并创建通知表与唯一部分索引", async () => {
  const database = await openNexumSqliteDatabase(":memory:")
  databases.push(database)

  expect(userVersion(database.database)).toBe(2)
  const tables = database.database.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ readonly name: string }>
  expect(tables.map((table) => table.name)).toEqual(
    expect.arrayContaining(["nexum_record", "nexum_event", "nexum_notification", "nexum_notification_preference"]),
  )

  const indexes = database.database
    .query("SELECT name, sql FROM sqlite_master WHERE type = 'index'")
    .all() as Array<{ readonly name: string; readonly sql: string | null }>
  const names = indexes.map((index) => index.name)
  expect(names).toEqual(
    expect.arrayContaining([
      "nexum_event_event_id",
      "nexum_notification_recipient_created",
      "nexum_notification_recipient_status",
      "nexum_notification_recipient_dedupe",
    ]),
  )
  const dedupeIndex = indexes.find((index) => index.name === "nexum_notification_recipient_dedupe")
  expect(dedupeIndex?.sql).toContain("UNIQUE")
  expect(dedupeIndex?.sql).toContain("WHERE dedupe_key IS NOT NULL")
})

test("v1 数据库升级到 v2 保留既有记录且通知表可用", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-notification-migration-"))
  directories.push(directory)
  const databasePath = join(directory, "runtime.db")

  const legacy = new Database(databasePath)
  legacy.run(`
    CREATE TABLE nexum_record (
      namespace TEXT NOT NULL,
      record_key TEXT NOT NULL,
      payload TEXT NOT NULL,
      PRIMARY KEY (namespace, record_key)
    )
  `)
  legacy.run(`
    CREATE TABLE nexum_event (
      session_id TEXT NOT NULL,
      sequence INTEGER NOT NULL,
      event_id TEXT,
      payload TEXT NOT NULL,
      PRIMARY KEY (session_id, sequence)
    )
  `)
  legacy.run("CREATE INDEX nexum_event_event_id ON nexum_event (event_id)")
  legacy.run("INSERT INTO nexum_record (namespace, record_key, payload) VALUES ('session', 'ses_v1', '{\"sessionID\":\"ses_v1\"}')")
  legacy.run("INSERT INTO nexum_event (session_id, sequence, event_id, payload) VALUES ('ses_v1', 1, 'evt_v1', '{\"type\":\"session.created\"}')")
  legacy.run("PRAGMA user_version = 1")
  expect(userVersion(legacy)).toBe(1)
  legacy.close()

  const upgraded = await openNexumSqliteDatabase(databasePath)
  databases.push(upgraded)

  expect(userVersion(upgraded.database)).toBe(2)
  const records = upgraded.database.query("SELECT namespace, record_key FROM nexum_record").all() as Array<{
    readonly namespace: string
    readonly record_key: string
  }>
  expect(records).toEqual([{ namespace: "session", record_key: "ses_v1" }])
  const events = upgraded.database.query("SELECT session_id, sequence, event_id FROM nexum_event").all() as Array<{
    readonly session_id: string
    readonly sequence: number
    readonly event_id: string
  }>
  expect(events).toEqual([{ session_id: "ses_v1", sequence: 1, event_id: "evt_v1" }])

  const store = createSqliteNotificationStore(upgraded.database)
  const notification = await store.create({ category: "session", severity: "info", title: "升级后", body: "正文" })
  expect(await store.get(notification.notificationID)).toMatchObject({ title: "升级后" })
  expect((await store.list({ recipientID: "local" })).total).toBe(1)
})

test("重复打开已升级的数据库不会重跑迁移或丢失通知", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-notification-reopen-"))
  directories.push(directory)
  const databasePath = join(directory, "runtime.db")

  const first = await openNexumSqliteDatabase(databasePath)
  const firstStore = createSqliteNotificationStore(first.database)
  const notification = await firstStore.create({
    category: "session",
    severity: "warning",
    title: "持久化",
    body: "正文",
    sessionID: "ses_persist",
    dedupeKey: "dedupe-persist",
  })
  await firstStore.updatePreference("local", { mutedCategories: ["plugin"], realtimeEnabled: false })
  first.close()

  const second = await openNexumSqliteDatabase(databasePath)
  databases.push(second)
  expect(userVersion(second.database)).toBe(2)

  const secondStore = createSqliteNotificationStore(second.database)
  expect(await secondStore.get(notification.notificationID)).toMatchObject({
    title: "持久化",
    sessionID: "ses_persist",
    dedupeKey: "dedupe-persist",
  })
  expect(await secondStore.getPreference("local")).toMatchObject({ mutedCategories: ["plugin"], realtimeEnabled: false })
  expect((await secondStore.list({ recipientID: "local" })).total).toBe(1)
})

test("schema 版本高于 2 时拒绝打开数据库", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-notification-schema-"))
  directories.push(directory)
  for (const version of [3, 999]) {
    const databasePath = join(directory, `runtime-${version}.db`)
    const database = new Database(databasePath)
    database.run(`PRAGMA user_version = ${version}`)
    database.close()

    await expect(openNexumSqliteDatabase(databasePath)).rejects.toMatchObject({
      code: "schema_unsupported",
      name: "NexumSqlitePersistenceError",
    } satisfies Partial<NexumSqlitePersistenceError>)
  }
})

test("SQLite 持久化组合提供可读写的 notificationStore", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-notification-composition-"))
  directories.push(directory)
  const databasePath = join(directory, "runtime.db")
  const persistence = await createSqlitePersistence({ databasePath })

  const store = persistence.notificationStore
  expect(store).toBeDefined()
  const notification = await store?.create({ category: "plugin", severity: "success", title: "组合", body: "正文" })
  expect(notification?.recipientID).toBe("local")
  expect(await store?.unreadCount("local")).toBe(1)
  expect((await store?.list({ recipientID: "local" }))?.items.map((item) => item.title)).toEqual(["组合"])
  persistence.close()

  const reopened = await createSqlitePersistence({ databasePath })
  expect((await reopened.notificationStore?.list({ recipientID: "local" }))?.total).toBe(1)
  reopened.close()
})

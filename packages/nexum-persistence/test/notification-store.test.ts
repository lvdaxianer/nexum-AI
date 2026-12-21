import { afterEach, expect, test } from "bun:test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT, NexumNotificationStoreError } from "@nexum/core"
import type { NexumNotification, NexumNotificationStore } from "@nexum/core"
import { createFilePersistence, createMemoryPersistence } from "../src/composition.ts"
import type { NexumPersistence } from "../src/composition.ts"
import { createFileNotificationStore, createInMemoryNotificationStore } from "../src/notification-store.ts"

const directories: string[] = []
const kinds = ["memory", "file"] as const

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

/** 同一套断言同时覆盖内存与文件两种通知 Store 实现。 */
async function createStore(kind: (typeof kinds)[number]): Promise<NexumNotificationStore> {
  if (kind === "memory") return createInMemoryNotificationStore()
  const directory = await mkdtemp(join(tmpdir(), "nexum-notification-store-"))
  directories.push(directory)
  return createFileNotificationStore({ filePath: join(directory, "notifications.json") })
}

function requireNotificationStore(persistence: NexumPersistence): NexumNotificationStore {
  const store = persistence.notificationStore
  if (!store) throw new Error("持久化组合缺少 notificationStore")
  return store
}

async function deleteBySession(store: NexumNotificationStore, sessionID: string): Promise<void> {
  const operation = store.deleteBySession
  expect(operation).toBeDefined()
  await operation?.(sessionID)
}

function withCreatedAt(notification: NexumNotification, createdAt: string): NexumNotification {
  return { ...notification, createdAt, updatedAt: createdAt }
}

for (const kind of kinds) {
  test(`[${kind}] 默认 recipient 为 local 且未提供的可选字段不写入记录`, async () => {
    const store = await createStore(kind)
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

  test(`[${kind}] dedupeKey 在同一 recipient 内幂等且跨 recipient 互不影响`, async () => {
    const store = await createStore(kind)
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
  })

  test(`[${kind}] 列表按 createdAt 降序、同 createdAt 按 notificationID 降序`, async () => {
    const store = await createStore(kind)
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
  })

  test(`[${kind}] 分页按 cursor 续页且 total 不受 cursor 与 limit 影响`, async () => {
    const store = await createStore(kind)
    const created = await Promise.all(
      [0, 1, 2, 3, 4].map(async (index) => {
        const notification = await store.create({ category: "system", severity: "info", title: `t${index}`, body: "b" })
        return store.update(withCreatedAt(notification, `2026-12-2${index}T00:00:00.000Z`))
      }),
    )
    const expectedOrder = [4, 3, 2, 1, 0].flatMap((index) => {
      const record = created[index]
      return record ? [record.notificationID] : []
    })

    const firstPage = await store.list({ recipientID: "local", limit: 2 })
    expect(firstPage.items.map((item) => item.notificationID)).toEqual(expectedOrder.slice(0, 2))
    expect(firstPage.nextCursor).toBe(expectedOrder[1])
    expect(firstPage.total).toBe(5)

    const secondPage = await store.list({ recipientID: "local", limit: 2, cursor: firstPage.nextCursor })
    expect(secondPage.items.map((item) => item.notificationID)).toEqual(expectedOrder.slice(2, 4))
    expect(secondPage.nextCursor).toBe(expectedOrder[3])
    expect(secondPage.total).toBe(5)

    const lastPage = await store.list({ recipientID: "local", limit: 2, cursor: secondPage.nextCursor })
    expect(lastPage.items.map((item) => item.notificationID)).toEqual([expectedOrder[4]])
    expect(lastPage.nextCursor).toBeUndefined()
    expect(lastPage.total).toBe(5)

    const defaultPage = await store.list({ recipientID: "local" })
    expect(defaultPage.items.map((item) => item.notificationID)).toEqual(expectedOrder)
    expect(defaultPage.nextCursor).toBeUndefined()
    expect(defaultPage.total).toBe(5)
  })

  test(`[${kind}] 过滤组合按 status、category、severity、sessionID 精确匹配`, async () => {
    const store = await createStore(kind)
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

  test(`[${kind}] 非法 cursor 抛 invalid_cursor 且非法 limit 抛 invalid_input`, async () => {
    const store = await createStore(kind)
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

  test(`[${kind}] unreadCount 随 update 覆盖读状态变化`, async () => {
    const store = await createStore(kind)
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
    expect((await store.get(second.notificationID))?.readAt).toBeUndefined()
  })

  test(`[${kind}] markAllRead 只更新匹配 filter 的 unread 记录并返回条数`, async () => {
    const store = await createStore(kind)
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
    expect(await store.markAllRead("local", { readAt: "2026-12-23T00:00:00.000Z" })).toBe(1)
    expect(await store.unreadCount("local")).toBe(0)
  })

  test(`[${kind}] delete 存在返回 true 且不存在返回 false`, async () => {
    const store = await createStore(kind)
    const notification = await store.create({ category: "system", severity: "info", title: "t", body: "b" })

    expect(await store.delete(notification.notificationID)).toBe(true)
    expect(await store.get(notification.notificationID)).toBeUndefined()
    expect(await store.delete(notification.notificationID)).toBe(false)
    expect(await store.delete("missing-notification")).toBe(false)
    expect((await store.list({ recipientID: "local" })).total).toBe(0)
  })

  test(`[${kind}] 偏好默认值、合并与 updatedAt 变化`, async () => {
    const store = await createStore(kind)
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

  test(`[${kind}] deleteBySession 跨 recipient 删除匹配 session 的通知`, async () => {
    const store = await createStore(kind)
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

    await deleteBySession(store, "session-drop")

    expect(await store.get(removedLocal.notificationID)).toBeUndefined()
    expect(await store.get(removedRemote.notificationID)).toBeUndefined()
    expect(await store.get(kept.notificationID)).toBeDefined()
    expect(await store.get(noSession.notificationID)).toBeDefined()
    expect((await store.list({ recipientID: "local" })).total).toBe(2)
    expect((await store.list({ recipientID: "remote" })).total).toBe(0)
  })

  test(`[${kind}] limit 超过上限时截断为 100 条`, async () => {
    const store = await createStore(kind)
    await Promise.all(
      Array.from({ length: 105 }, (_, index) => store.create({ category: "system", severity: "info", title: `t${index}`, body: "b" })),
    )

    const page = await store.list({ recipientID: "local", limit: 1000 })
    expect(page.items.length).toBe(100)
    expect(page.total).toBe(105)
    expect(page.nextCursor).toBe(page.items[99]?.notificationID)
  })
}

test("memory 与 file 持久化组合都提供可读写的 notificationStore", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-notification-composition-"))
  directories.push(directory)
  const memory = createMemoryPersistence()
  const file = createFilePersistence({ dataDirectory: directory })

  const memoryNotification = await requireNotificationStore(memory).create({ category: "system", severity: "info", title: "memory", body: "b" })
  expect(memoryNotification.recipientID).toBe("local")
  expect(await requireNotificationStore(memory).unreadCount("local")).toBe(1)

  await requireNotificationStore(file).create({ category: "system", severity: "info", title: "file", body: "b" })
  const reopened = createFilePersistence({ dataDirectory: directory })
  expect((await requireNotificationStore(reopened).list({ recipientID: "local" })).items.map((item) => item.title)).toEqual(["file"])
})

test("文件 store 重新打开后通知与偏好仍在", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-notification-reopen-"))
  directories.push(directory)
  const filePath = join(directory, "notifications.json")
  const store = createFileNotificationStore({ filePath })
  const notification = await store.create({
    category: "session",
    severity: "warning",
    title: "持久化",
    body: "正文",
    sessionID: "session-file",
    dedupeKey: "dedupe-file",
  })
  await store.update({ ...notification, readAt: "2026-12-22T00:00:00.000Z", updatedAt: "2026-12-22T00:00:00.000Z" })
  await store.updatePreference("local", { mutedCategories: ["plugin"], realtimeEnabled: false })

  const reopened = createFileNotificationStore({ filePath })
  expect(await reopened.get(notification.notificationID)).toMatchObject({
    title: "持久化",
    sessionID: "session-file",
    dedupeKey: "dedupe-file",
    readAt: "2026-12-22T00:00:00.000Z",
  })
  expect(await reopened.unreadCount("local")).toBe(0)
  expect(await reopened.getPreference("local")).toMatchObject({ mutedCategories: ["plugin"], realtimeEnabled: false })
  expect((await reopened.list({ recipientID: "local" })).total).toBe(1)
})

test("文件 store 写入 version 1 结构并拒绝未知版本", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-notification-version-"))
  directories.push(directory)
  const filePath = join(directory, "notifications.json")
  const store = createFileNotificationStore({ filePath })
  await store.create({ category: "system", severity: "info", title: "t", body: "b" })

  const payload: unknown = JSON.parse(await readFile(filePath, "utf8"))
  expect(payload).toMatchObject({ version: 1 })
  expect(Object.keys(payload as Record<string, unknown>).sort()).toEqual(["notifications", "preferences", "version"])

  await writeFile(filePath, JSON.stringify({ version: 2, notifications: [], preferences: [] }), "utf8")
  const invalid = createFileNotificationStore({ filePath })
  await expect(invalid.list({ recipientID: "local" })).rejects.toThrow("通知文件格式无效")
})

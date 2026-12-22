import { describe, expect, test } from "bun:test"
import { randomUUID } from "node:crypto"
import {
  NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT,
  NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
  NexumNotificationStoreError,
} from "@nexum/core"
import type { NexumNotification, NexumNotificationStore } from "@nexum/core"
import { createPostgresPersistence } from "../src/composition.ts"
import { createPostgresDatabase } from "../src/database.ts"
import type { PostgresDatabase } from "../src/database.ts"
import { migratePostgresDatabase, POSTGRES_SCHEMA_VERSION } from "../src/migrations.ts"
import { createPostgresNotificationStore } from "../src/notification-store.ts"

const testDatabaseUrl = process.env.NEXUM_TEST_POSTGRES_URL

interface NotificationScope {
  readonly database: PostgresDatabase
  readonly store: NexumNotificationStore
  readonly recipient: (name: string) => string
  readonly track: (notification: NexumNotification) => NexumNotification
}

describe("PostgreSQL notification schema version", () => {
  test("bumps the adapter schema version to 4", () => {
    expect(POSTGRES_SCHEMA_VERSION).toBe(4)
  })
})

describe("PostgreSQL notification store", () => {
  if (!testDatabaseUrl) {
    test("requires NEXUM_TEST_POSTGRES_URL for notification store tests", () => {
      expect(testDatabaseUrl).toBeUndefined()
    })
    return
  }

  test("applies the version 4 migration with both tables, query indexes, and the dedupe partial unique index", async () => {
    await withNotificationScope(async (scope) => {
      const [migration] = await scope.database.query((sql) => sql<{ version: number }[]>`
        select version from nexum_schema_migrations where version = 4
      `)
      const tables = await scope.database.query((sql) => sql<{ table_name: string }[]>`
        select table_name from information_schema.tables
        where table_schema = 'public' and table_name in ('nexum_notification', 'nexum_notification_preference')
        order by table_name
      `)
      const indexes = await scope.database.query((sql) => sql<{ indexname: string; indexdef: string }[]>`
        select indexname, indexdef from pg_indexes
        where schemaname = 'public' and tablename = 'nexum_notification'
        order by indexname
      `)

      expect(migration?.version).toBe(4)
      expect(tables.map((table) => table.table_name)).toEqual(["nexum_notification", "nexum_notification_preference"])

      const byName = new Map(indexes.map((index) => [index.indexname, index.indexdef]))
      expect(byName.get("nexum_notification_recipient_created")).toContain("(recipient_id, created_at DESC, notification_id DESC)")
      expect(byName.get("nexum_notification_recipient_status")).toContain("(recipient_id, read_at)")
      expect(byName.get("nexum_notification_session_id")).toContain("(session_id)")
      expect(byName.get("nexum_notification_recipient_dedupe")).toContain("CREATE UNIQUE INDEX")
      expect(byName.get("nexum_notification_recipient_dedupe")).toContain("(recipient_id, dedupe_key)")
      expect(byName.get("nexum_notification_recipient_dedupe")).toContain("WHERE (dedupe_key IS NOT NULL)")
    })
  })

  test("defaults recipient to local and omits unset optional fields", async () => {
    await withNotificationScope(async (scope) => {
      const notification = scope.track(
        await scope.store.create({ category: "session", severity: "info", title: "标题", body: "正文" }),
      )
      const recipientID = scope.recipient("default")
      const scoped = scope.track(
        await scope.store.create({ recipientID, category: "session", severity: "info", title: "标题", body: "正文" }),
      )

      expect(notification.recipientID).toBe(NEXUM_NOTIFICATION_DEFAULT_RECIPIENT)
      expect(notification.readAt).toBeUndefined()
      expect(notification.createdAt).toBe(notification.updatedAt)
      expect(Object.keys(notification)).not.toContain("sessionID")
      expect(Object.keys(notification)).not.toContain("dedupeKey")
      expect(Object.keys(notification)).not.toContain("readAt")
      expect((await scope.store.list({ recipientID })).total).toBe(1)
      expect((await scope.store.list({ recipientID: scope.recipient("remote") })).total).toBe(0)
      expect(await scope.store.get(scoped.notificationID)).toMatchObject({ title: "标题", body: "正文" })
    })
  })

  test("keeps create idempotent per recipient and dedupeKey", async () => {
    await withNotificationScope(async (scope) => {
      const recipientID = scope.recipient("dedupe")
      const remoteRecipientID = scope.recipient("dedupe-remote")
      const first = scope.track(
        await scope.store.create({ recipientID, category: "session", severity: "info", title: "首次", body: "正文", dedupeKey: "dedupe-1" }),
      )
      const duplicate = scope.track(
        await scope.store.create({ recipientID, category: "session", severity: "warning", title: "重复", body: "正文", dedupeKey: "dedupe-1" }),
      )

      expect(duplicate.notificationID).toBe(first.notificationID)
      expect(duplicate.title).toBe("首次")
      expect(duplicate.severity).toBe("info")
      expect(duplicate.createdAt).toBe(first.createdAt)
      expect(duplicate.updatedAt).toBe(first.updatedAt)
      expect((await scope.store.list({ recipientID })).total).toBe(1)

      const otherRecipient = scope.track(
        await scope.store.create({
          recipientID: remoteRecipientID,
          category: "session",
          severity: "info",
          title: "首次",
          body: "正文",
          dedupeKey: "dedupe-1",
        }),
      )
      expect(otherRecipient.notificationID).not.toBe(first.notificationID)
      expect((await scope.store.list({ recipientID: remoteRecipientID })).total).toBe(1)
      expect((await scope.store.list({ recipientID })).total).toBe(1)

      const emptyKey = scope.track(
        await scope.store.create({ recipientID, category: "session", severity: "info", title: "空 key", body: "正文", dedupeKey: "" }),
      )
      const emptyKeyAgain = scope.track(
        await scope.store.create({ recipientID, category: "session", severity: "info", title: "空 key", body: "正文", dedupeKey: "" }),
      )
      expect(emptyKeyAgain.notificationID).not.toBe(emptyKey.notificationID)
    })
  })

  test("orders by createdAt then notificationID descending", async () => {
    await withNotificationScope(async (scope) => {
      const recipientID = scope.recipient("order")
      const first = scope.track(await scope.store.create({ recipientID, category: "system", severity: "info", title: "a", body: "b" }))
      const second = scope.track(await scope.store.create({ recipientID, category: "system", severity: "info", title: "b", body: "b" }))
      const third = scope.track(await scope.store.create({ recipientID, category: "system", severity: "info", title: "c", body: "b" }))
      await scope.store.update(withCreatedAt(first, "2026-12-20T00:00:00.000Z"))
      await scope.store.update(withCreatedAt(second, "2026-12-20T00:00:00.000Z"))
      await scope.store.update(withCreatedAt(third, "2026-12-21T00:00:00.000Z"))

      const tied = [first.notificationID, second.notificationID].sort().reverse()
      const page = await scope.store.list({ recipientID })
      expect(page.items.map((item) => item.notificationID)).toEqual([third.notificationID, ...tied])
      expect(page.total).toBe(3)
    })
  })

  test("paginates by cursor without changing total", async () => {
    await withNotificationScope(async (scope) => {
      const recipientID = scope.recipient("page")
      const created = await Promise.all(
        [0, 1, 2, 3, 4].map(async (index) => {
          const notification = scope.track(
            await scope.store.create({ recipientID, category: "system", severity: "info", title: `t${index}`, body: "b" }),
          )
          return scope.store.update(withCreatedAt(notification, `2026-12-2${index}T00:00:00.000Z`))
        }),
      )
      const expectedOrder = [4, 3, 2, 1, 0].flatMap((index) => {
        const record = created[index]
        return record ? [record.notificationID] : []
      })

      const firstPage = await scope.store.list({ recipientID, limit: 2 })
      expect(firstPage.items.map((item) => item.notificationID)).toEqual(expectedOrder.slice(0, 2))
      expect(firstPage.nextCursor).toBe(expectedOrder[1])
      expect(firstPage.total).toBe(5)

      const secondPage = await scope.store.list({ recipientID, limit: 2, cursor: firstPage.nextCursor })
      expect(secondPage.items.map((item) => item.notificationID)).toEqual(expectedOrder.slice(2, 4))
      expect(secondPage.nextCursor).toBe(expectedOrder[3])
      expect(secondPage.total).toBe(5)

      const lastPage = await scope.store.list({ recipientID, limit: 2, cursor: secondPage.nextCursor })
      expect(lastPage.items.map((item) => item.notificationID)).toEqual(expectedOrder.slice(4))
      expect(lastPage.nextCursor).toBeUndefined()
      expect(lastPage.total).toBe(5)

      const defaultPage = await scope.store.list({ recipientID })
      expect(defaultPage.items.map((item) => item.notificationID)).toEqual(expectedOrder)
      expect(defaultPage.nextCursor).toBeUndefined()
      expect(defaultPage.total).toBe(5)
    })
  })

  test("filters by status, category, severity, and sessionID", async () => {
    await withNotificationScope(async (scope) => {
      const recipientID = scope.recipient("filter")
      const remoteRecipientID = scope.recipient("filter-remote")
      const unreadSession = scope.track(
        await scope.store.create({ recipientID, category: "session", severity: "error", title: "unread", body: "b", sessionID: "s1" }),
      )
      const readSession = scope.track(
        await scope.store.update({
          ...(await scope.store.create({ recipientID, category: "session", severity: "error", title: "read", body: "b", sessionID: "s1" })),
          readAt: "2026-12-20T01:00:00.000Z",
          updatedAt: "2026-12-20T01:00:00.000Z",
        }),
      )
      const pluginNotification = scope.track(
        await scope.store.create({ recipientID, category: "plugin", severity: "error", title: "plugin", body: "b", sessionID: "s2" }),
      )
      const infoNotification = scope.track(
        await scope.store.create({ recipientID, category: "session", severity: "info", title: "info", body: "b", sessionID: "s1" }),
      )
      scope.track(
        await scope.store.create({
          recipientID: remoteRecipientID,
          category: "session",
          severity: "error",
          title: "remote",
          body: "b",
          sessionID: "s1",
        }),
      )

      const unread = await scope.store.list({ recipientID, filter: { status: "unread" } })
      expect(unread.items.map((item) => item.notificationID).sort()).toEqual(
        [unreadSession.notificationID, pluginNotification.notificationID, infoNotification.notificationID].sort(),
      )
      expect(unread.total).toBe(3)

      const read = await scope.store.list({ recipientID, filter: { status: "read" } })
      expect(read.items.map((item) => item.notificationID)).toEqual([readSession.notificationID])
      expect(read.total).toBe(1)

      const byCategory = await scope.store.list({ recipientID, filter: { category: "session" } })
      expect(byCategory.total).toBe(3)

      const bySeverity = await scope.store.list({ recipientID, filter: { severity: "error" } })
      expect(bySeverity.total).toBe(3)

      const bySession = await scope.store.list({ recipientID, filter: { sessionID: "s2" } })
      expect(bySession.items.map((item) => item.notificationID)).toEqual([pluginNotification.notificationID])

      const combined = await scope.store.list({
        recipientID,
        filter: { status: "unread", category: "session", severity: "info", sessionID: "s1" },
      })
      expect(combined.items.map((item) => item.notificationID)).toEqual([infoNotification.notificationID])
      expect(combined.total).toBe(1)

      const remote = await scope.store.list({ recipientID: remoteRecipientID })
      expect(remote.items.map((item) => item.title)).toEqual(["remote"])
    })
  })

  test("rejects an invalid cursor and an invalid limit", async () => {
    await withNotificationScope(async (scope) => {
      const recipientID = scope.recipient("cursor")
      const notification = scope.track(await scope.store.create({ recipientID, category: "system", severity: "info", title: "t", body: "b" }))

      await expect(scope.store.list({ recipientID, cursor: "missing-notification" })).rejects.toBeInstanceOf(NexumNotificationStoreError)
      await expect(scope.store.list({ recipientID, cursor: "missing-notification" })).rejects.toMatchObject({ code: "invalid_cursor" })
      await expect(scope.store.list({ recipientID, limit: 0 })).rejects.toMatchObject({ code: "invalid_input" })
      await expect(scope.store.list({ recipientID, limit: -1 })).rejects.toMatchObject({ code: "invalid_input" })
      await expect(scope.store.list({ recipientID, limit: 2.5 })).rejects.toMatchObject({ code: "invalid_input" })

      const read = await scope.store.update({
        ...notification,
        readAt: "2026-12-20T00:00:00.000Z",
        updatedAt: "2026-12-20T00:00:00.000Z",
      })
      await expect(scope.store.list({ recipientID, filter: { status: "unread" }, cursor: read.notificationID })).rejects.toMatchObject({
        code: "invalid_cursor",
      })
      await expect(scope.store.list({ recipientID: scope.recipient("cursor-remote"), cursor: notification.notificationID })).rejects.toMatchObject({
        code: "invalid_cursor",
      })
    })
  })

  test("counts unread notifications across read state updates", async () => {
    await withNotificationScope(async (scope) => {
      const recipientID = scope.recipient("unread")
      const remoteRecipientID = scope.recipient("unread-remote")
      const first = scope.track(await scope.store.create({ recipientID, category: "session", severity: "info", title: "a", body: "b" }))
      const second = scope.track(await scope.store.create({ recipientID, category: "session", severity: "info", title: "b", body: "b" }))
      scope.track(await scope.store.create({ recipientID: remoteRecipientID, category: "session", severity: "info", title: "c", body: "b" }))

      expect(await scope.store.unreadCount(recipientID)).toBe(2)
      expect(await scope.store.unreadCount(remoteRecipientID)).toBe(1)

      const read = await scope.store.update({
        ...first,
        readAt: "2026-12-20T01:00:00.000Z",
        updatedAt: "2026-12-20T01:00:00.000Z",
      })
      expect(await scope.store.get(first.notificationID)).toMatchObject({ readAt: "2026-12-20T01:00:00.000Z" })
      expect(await scope.store.unreadCount(recipientID)).toBe(1)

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
      await scope.store.update(unreadAgain)
      expect(await scope.store.unreadCount(recipientID)).toBe(2)
      expect((await scope.store.get(second.notificationID))?.readAt).toBeUndefined()
    })
  })

  test("marks only matching unread notifications as read", async () => {
    await withNotificationScope(async (scope) => {
      const recipientID = scope.recipient("mark")
      const remoteRecipientID = scope.recipient("mark-remote")
      const matching = scope.track(
        await scope.store.create({ recipientID, category: "session", severity: "error", title: "m1", body: "b", sessionID: "s1" }),
      )
      const matchingSecond = scope.track(
        await scope.store.create({ recipientID, category: "session", severity: "error", title: "m2", body: "b", sessionID: "s2" }),
      )
      const alreadyRead = scope.track(
        await scope.store.update({
          ...(await scope.store.create({ recipientID, category: "session", severity: "error", title: "r", body: "b" })),
          readAt: "2026-12-01T00:00:00.000Z",
          updatedAt: "2026-12-01T00:00:00.000Z",
        }),
      )
      const otherCategory = scope.track(
        await scope.store.create({ recipientID, category: "plugin", severity: "error", title: "p", body: "b" }),
      )
      scope.track(
        await scope.store.create({ recipientID: remoteRecipientID, category: "session", severity: "error", title: "remote", body: "b" }),
      )

      const updated = await scope.store.markAllRead(recipientID, {
        readAt: "2026-12-22T00:00:00.000Z",
        filter: { category: "session", severity: "error" },
      })
      expect(updated).toBe(2)
      expect(await scope.store.get(matching.notificationID)).toMatchObject({
        readAt: "2026-12-22T00:00:00.000Z",
        updatedAt: "2026-12-22T00:00:00.000Z",
      })
      expect(await scope.store.get(matchingSecond.notificationID)).toMatchObject({ readAt: "2026-12-22T00:00:00.000Z" })
      expect(await scope.store.get(alreadyRead.notificationID)).toMatchObject({
        readAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      })
      expect((await scope.store.get(otherCategory.notificationID))?.readAt).toBeUndefined()
      expect(await scope.store.unreadCount(recipientID)).toBe(1)
      expect(await scope.store.unreadCount(remoteRecipientID)).toBe(1)

      expect(await scope.store.markAllRead(recipientID, { readAt: "2026-12-23T00:00:00.000Z", filter: { category: "session" } })).toBe(0)
      expect(await scope.store.markAllRead(recipientID, { readAt: "2026-12-23T00:00:00.000Z" })).toBe(1)
      expect(await scope.store.unreadCount(recipientID)).toBe(0)
    })
  })

  test("deletes an existing notification once", async () => {
    await withNotificationScope(async (scope) => {
      const recipientID = scope.recipient("delete")
      const notification = scope.track(await scope.store.create({ recipientID, category: "system", severity: "info", title: "t", body: "b" }))

      expect(await scope.store.delete(notification.notificationID)).toBe(true)
      expect(await scope.store.get(notification.notificationID)).toBeUndefined()
      expect(await scope.store.delete(notification.notificationID)).toBe(false)
      expect(await scope.store.delete("missing-notification")).toBe(false)
      expect((await scope.store.list({ recipientID })).total).toBe(0)
    })
  })

  test("returns default preferences and merges updates", async () => {
    await withNotificationScope(async (scope) => {
      const recipientID = scope.recipient("preference")
      expect(await scope.store.getPreference(recipientID)).toEqual({
        recipientID,
        mutedCategories: [],
        mutedSeverities: [],
        realtimeEnabled: true,
        updatedAt: NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT,
      })

      const muted = await scope.store.updatePreference(recipientID, {
        mutedCategories: ["session", "session", "plugin"],
        mutedSeverities: ["info", "info"],
      })
      expect(muted.mutedCategories).toEqual(["session", "plugin"])
      expect(muted.mutedSeverities).toEqual(["info"])
      expect(muted.realtimeEnabled).toBe(true)
      expect(muted.updatedAt).not.toBe(NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT)

      const merged = await scope.store.updatePreference(recipientID, { realtimeEnabled: false })
      expect(merged).toMatchObject({
        recipientID,
        mutedCategories: ["session", "plugin"],
        mutedSeverities: ["info"],
        realtimeEnabled: false,
      })
      expect(Date.parse(merged.updatedAt)).toBeGreaterThanOrEqual(Date.parse(muted.updatedAt))
      expect(await scope.store.getPreference(recipientID)).toEqual(merged)
      expect(await scope.store.getPreference(scope.recipient("preference-remote"))).toMatchObject({
        mutedCategories: [],
        mutedSeverities: [],
        realtimeEnabled: true,
      })
    })
  })

  test("deletes notifications by session across recipients", async () => {
    await withNotificationScope(async (scope) => {
      const recipientID = scope.recipient("session")
      const remoteRecipientID = scope.recipient("session-remote")
      const sessionID = `notification-session-${randomUUID()}`
      const kept = scope.track(
        await scope.store.create({ recipientID, category: "session", severity: "info", title: "keep", body: "b", sessionID: "session-keep" }),
      )
      const removedLocal = scope.track(
        await scope.store.create({ recipientID, category: "session", severity: "info", title: "drop", body: "b", sessionID }),
      )
      const removedRemote = scope.track(
        await scope.store.create({
          recipientID: remoteRecipientID,
          category: "session",
          severity: "info",
          title: "drop",
          body: "b",
          sessionID,
        }),
      )
      const noSession = scope.track(await scope.store.create({ recipientID, category: "system", severity: "info", title: "no-session", body: "b" }))

      await scope.store.deleteBySession?.(sessionID)

      expect(await scope.store.get(removedLocal.notificationID)).toBeUndefined()
      expect(await scope.store.get(removedRemote.notificationID)).toBeUndefined()
      expect(await scope.store.get(kept.notificationID)).toBeDefined()
      expect(await scope.store.get(noSession.notificationID)).toBeDefined()
      expect((await scope.store.list({ recipientID })).total).toBe(2)
      expect((await scope.store.list({ recipientID: remoteRecipientID })).total).toBe(0)
    })
  })

  test("truncates limits above the maximum", async () => {
    await withNotificationScope(async (scope) => {
      const recipientID = scope.recipient("limit")
      await Promise.all(
        Array.from({ length: 105 }, (_, index) =>
          scope.store.create({ recipientID, category: "system", severity: "info", title: `t${index}`, body: "b" }),
        ),
      )

      const page = await scope.store.list({ recipientID, limit: 1000 })
      expect(page.items.length).toBe(100)
      expect(page.total).toBe(105)
      expect(page.nextCursor).toBe(page.items[99]?.notificationID)
    })
  })

  test("exposes a notification store through the persistence composition", async () => {
    const persistence = await createPostgresPersistence({ databaseUrl: testDatabaseUrl })
    const recipientID = `notification-test-${randomUUID()}-composition`
    try {
      const store = persistence.notificationStore
      if (!store) throw new Error("PostgreSQL 持久化组合缺少 notificationStore")
      const notification = await store.create({ recipientID, category: "system", severity: "info", title: "composition", body: "b" })
      expect(notification.recipientID).toBe(recipientID)
      expect(await store.unreadCount(recipientID)).toBe(1)
    } finally {
      await persistence.close()
      await deleteScopeRowsOf(recipientID)
    }
  })
})

function withCreatedAt(notification: NexumNotification, createdAt: string): NexumNotification {
  return { ...notification, createdAt, updatedAt: createdAt }
}

async function withNotificationScope(run: (scope: NotificationScope) => Promise<void>): Promise<void> {
  const database = await createPostgresDatabase({ databaseUrl: testDatabaseUrl })
  const prefix = `notification-test-${randomUUID()}`
  const tracked: string[] = []
  try {
    await migratePostgresDatabase(database)
    await run({
      database,
      store: createPostgresNotificationStore(database),
      recipient: (name) => `${prefix}-${name}`,
      track: (notification) => {
        tracked.push(notification.notificationID)
        return notification
      },
    })
  } finally {
    await deleteScopeRows(database, prefix, tracked).finally(() => database.close())
  }
}

async function deleteScopeRows(database: PostgresDatabase, prefix: string, tracked: readonly string[]): Promise<void> {
  await database.query((sql) => sql`delete from nexum_notification where left(recipient_id, ${prefix.length}) = ${prefix}`)
  await database.query((sql) => sql`delete from nexum_notification_preference where left(recipient_id, ${prefix.length}) = ${prefix}`)
  if (tracked.length === 0) return
  const notificationIDs = [...tracked]
  await database.query((sql) => sql`delete from nexum_notification where notification_id in ${sql(notificationIDs)}`)
}

async function deleteScopeRowsOf(recipientID: string): Promise<void> {
  const database = await createPostgresDatabase({ databaseUrl: testDatabaseUrl })
  try {
    await deleteScopeRows(database, recipientID, [])
  } finally {
    await database.close()
  }
}

import { describe, expect, test } from "bun:test"
import { randomUUID } from "node:crypto"
import type { NexumSubagentEntry, SessionRecord } from "@nexum/core"
import { createPostgresDatabase, type PostgresDatabase, type PostgresTransaction } from "../src/database.ts"
import { atomicDeletePostgresSession } from "../src/delete.ts"
import { migratePostgresDatabase } from "../src/migrations.ts"
import { createPostgresExecutionStore, createPostgresSessionStore, createPostgresSubagentStore } from "../src/stores.ts"

test("删除 PostgreSQL Session 时先设置锁等待上限再清理根记录", async () => {
  const statements: string[] = []
  const sql = Object.assign(((strings: TemplateStringsArray, ...values: readonly unknown[]) => {
    const query = strings.reduce((result, fragment, index) => `${result}${fragment}${index < values.length ? `$${index + 1}` : ""}`, "")
    statements.push(query)
    return Promise.resolve(query.includes("with recursive") ? [{ id: "session-delete" }] : [])
  }), { array: (values: readonly string[]) => values }) as unknown as PostgresTransaction
  const database = {
    query: async () => [],
    transaction: async (operation: (client: PostgresTransaction) => Promise<unknown>) => operation(sql),
    close: async () => undefined,
  } as PostgresDatabase

  await atomicDeletePostgresSession(database, "session-delete")

  expect(statements[0]).toContain("set_config('lock_timeout'")
  expect(statements.some((statement) => statement.includes("delete from nexum_session"))).toBe(true)
  expect(statements.at(-1)).toContain("delete from nexum_record")
})

const testDatabaseUrl = process.env.NEXUM_TEST_POSTGRES_URL

describe("PostgreSQL Session cascade deletion", () => {
  if (!testDatabaseUrl) {
    test("requires NEXUM_TEST_POSTGRES_URL for cascade deletion tests", () => expect(testDatabaseUrl).toBeUndefined())
    return
  }

  test("删除父 Session 后不会再次列出子 Session", async () => {
    const database = await createPostgresDatabase({ databaseUrl: testDatabaseUrl })
    const parentSessionID = `delete-parent-${randomUUID()}`
    const childSessionID = `delete-child-${randomUUID()}`
    const unrelatedSessionID = `delete-unrelated-${randomUUID()}`
    const timestamp = new Date().toISOString()
    const sessionStore = createPostgresSessionStore(database)
    const subagentStore = createPostgresSubagentStore(database)
    const session = (sessionID: string): SessionRecord => ({ sessionID, name: sessionID, directory: "/tmp", status: "idle", mode: "build", createdAt: timestamp, updatedAt: timestamp })
    const child: NexumSubagentEntry = {
      parentSessionID,
      childSessionID,
      name: "child",
      mode: "one_shot",
      status: "completed",
      depth: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    }

    try {
      await migratePostgresDatabase(database)
      await sessionStore.save(session(parentSessionID))
      await sessionStore.save(session(childSessionID))
      await sessionStore.save(session(unrelatedSessionID))
      await subagentStore.save(child)

      await atomicDeletePostgresSession(database, parentSessionID)

      expect(await sessionStore.get(parentSessionID)).toBeUndefined()
      expect(await sessionStore.get(childSessionID)).toBeUndefined()
      expect(await sessionStore.get(unrelatedSessionID)).toBeDefined()
    } finally {
      await database.query((sql) => sql`delete from nexum_session where id in (${parentSessionID}, ${childSessionID}, ${unrelatedSessionID})`)
      await database.close()
    }
  })

  test("父 Session 树中存在活动执行时拒绝删除并保留数据", async () => {
    const database = await createPostgresDatabase({ databaseUrl: testDatabaseUrl })
    const parentSessionID = `delete-busy-parent-${randomUUID()}`
    const childSessionID = `delete-busy-child-${randomUUID()}`
    const timestamp = new Date().toISOString()
    const sessionStore = createPostgresSessionStore(database)
    const executionStore = createPostgresExecutionStore(database)
    try {
      await migratePostgresDatabase(database)
      await sessionStore.save({ sessionID: parentSessionID, name: parentSessionID, directory: "/tmp", status: "idle", mode: "build", createdAt: timestamp, updatedAt: timestamp })
      await sessionStore.save({ sessionID: childSessionID, name: childSessionID, directory: "/tmp", status: "running", mode: "build", createdAt: timestamp, updatedAt: timestamp })
      await createPostgresSubagentStore(database).save({ parentSessionID, childSessionID, name: "child", mode: "one_shot", status: "running", depth: 1, createdAt: timestamp, updatedAt: timestamp })
      await executionStore.claim({ executionID: `delete-busy-execution-${randomUUID()}`, sessionID: childSessionID, mode: "prompt", maxAttempts: 3 })

      await expect(atomicDeletePostgresSession(database, parentSessionID)).rejects.toMatchObject({ code: "session_busy", sessionID: childSessionID })
      expect(await sessionStore.get(parentSessionID)).toBeDefined()
      expect(await sessionStore.get(childSessionID)).toBeDefined()
    } finally {
      await database.query((sql) => sql`delete from nexum_session where id in (${parentSessionID}, ${childSessionID})`)
      await database.close()
    }
  })

  test("删除已取消的父 Session 时会清理深层孤儿执行记录", async () => {
    const database = await createPostgresDatabase({ databaseUrl: testDatabaseUrl })
    const parentSessionID = `delete-stale-parent-${randomUUID()}`
    const childSessionID = `delete-stale-child-${randomUUID()}`
    const grandchildSessionID = `delete-stale-grandchild-${randomUUID()}`
    const timestamp = new Date().toISOString()
    const sessionStore = createPostgresSessionStore(database)
    const executionStore = createPostgresExecutionStore(database)
    try {
      await migratePostgresDatabase(database)
      await sessionStore.save({ sessionID: parentSessionID, name: parentSessionID, directory: "/tmp", status: "cancelled", mode: "build", createdAt: timestamp, updatedAt: timestamp })
      await sessionStore.save({ sessionID: childSessionID, name: childSessionID, directory: "/tmp", status: "cancelled", mode: "build", createdAt: timestamp, updatedAt: timestamp })
      await sessionStore.save({ sessionID: grandchildSessionID, name: grandchildSessionID, directory: "/tmp", status: "cancelled", mode: "build", createdAt: timestamp, updatedAt: timestamp })
      const subagentStore = createPostgresSubagentStore(database)
      await subagentStore.save({ parentSessionID, childSessionID, name: "child", mode: "one_shot", status: "failed", depth: 1, createdAt: timestamp, updatedAt: timestamp, closedAt: timestamp })
      await subagentStore.save({ parentSessionID: childSessionID, childSessionID: grandchildSessionID, name: "grandchild", mode: "one_shot", status: "failed", depth: 2, createdAt: timestamp, updatedAt: timestamp, closedAt: timestamp })
      await executionStore.claim({ executionID: `delete-stale-execution-${randomUUID()}`, sessionID: grandchildSessionID, mode: "recovery", maxAttempts: 3 })

      await atomicDeletePostgresSession(database, parentSessionID)

      expect(await sessionStore.get(parentSessionID)).toBeUndefined()
      expect(await sessionStore.get(childSessionID)).toBeUndefined()
      expect(await sessionStore.get(grandchildSessionID)).toBeUndefined()
    } finally {
      await database.query((sql) => sql`delete from nexum_session where id in (${parentSessionID}, ${childSessionID}, ${grandchildSessionID})`)
      await database.close()
    }
  })
})

import { describe, expect, test } from "bun:test"
import { randomUUID } from "node:crypto"
import { loadNexumDefaultRolePrompt } from "@nexum/core"
import { createPostgresPersistence } from "../src/index.ts"

const testDatabaseUrl = process.env.NEXUM_TEST_POSTGRES_URL

describe("PostgreSQL persistence composition", () => {
  if (!testDatabaseUrl) {
    test("requires NEXUM_TEST_POSTGRES_URL for composition tests", () => expect(testDatabaseUrl).toBeUndefined())
    return
  }

  test("persists runtime-wide stores through one PostgreSQL connection", async () => {
    const persistence = await createPostgresPersistence({ databaseUrl: testDatabaseUrl })
    const sessionID = `composition-${randomUUID()}`
    try {
      await persistence.sessionStore.save({ sessionID, name: "composition", directory: "/tmp", status: "idle", mode: "build", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
      await persistence.localeStore.set("en-US")
      expect(await persistence.rolePrompt.get()).toMatchObject({ prompt: await loadNexumDefaultRolePrompt(), source: "default" })
      await persistence.rolePrompt.update("persistent role")
      await persistence.memory.upsert({ id: "memory", namespace: sessionID, content: "persistent memory" })
      expect((await persistence.sessionStore.get(sessionID))?.name).toBe("composition")
      expect(await persistence.localeStore.get()).toBe("en-US")
      expect((await persistence.rolePrompt.get()).prompt).toBe("persistent role")
      expect((await persistence.memory.search({ namespace: sessionID }))[0]?.content).toBe("persistent memory")
      await persistence.atomicDelete?.(sessionID)
      expect(await persistence.sessionStore.get(sessionID)).toBeUndefined()
      expect(await persistence.memory.search({ namespace: sessionID })).toEqual([])
    } finally {
      await persistence.close()
    }
  })
})

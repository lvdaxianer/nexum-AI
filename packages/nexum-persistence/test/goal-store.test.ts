import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createFileGoalStore, createInMemoryGoalStore } from "../src/goal-store.ts"

const directories: string[] = []

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("allows only one non-terminal Goal per Session", async () => {
  const store = createInMemoryGoalStore()
  const first = await store.create({ sessionID: "session-1", objective: "ship", successCriteria: ["verified"] })
  expect(first.status).toBe("created")
  await expect(store.create({ sessionID: "session-1", objective: "another", successCriteria: [] })).rejects.toThrow("未完成 Goal")
  await store.update(first.goalID, { ...first, status: "completed" })
  await expect(store.create({ sessionID: "session-1", objective: "another", successCriteria: [] })).resolves.toMatchObject({ status: "created" })
})

test("restores Goals from the file store", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-goal-store-"))
  directories.push(directory)
  const filePath = join(directory, "goals.json")
  const first = createFileGoalStore({ filePath })
  const goal = await first.create({ sessionID: "session-file", objective: "persist", successCriteria: ["done"] })
  const reopened = createFileGoalStore({ filePath })
  expect(await reopened.get(goal.goalID)).toMatchObject({ objective: "persist", status: "created" })
})

test("restores active Goal identity and progress for execution recovery", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-goal-recovery-"))
  directories.push(directory)
  const filePath = join(directory, "goals.json")
  const first = createFileGoalStore({ filePath })
  const goal = await first.create({ sessionID: "session-recovery", objective: "resume work", successCriteria: ["evidence exists"] })
  const active = await first.update(goal.goalID, {
    ...goal,
    status: "active",
    progress: "已完成第一阶段",
    executionID: "execution-recovery-001",
    startedAt: "2026-12-20T02:00:00.000Z",
    updatedAt: "2026-12-20T02:30:00.000Z",
  })
  const reopened = createFileGoalStore({ filePath })
  await expect(reopened.get(goal.goalID)).resolves.toMatchObject({
    goalID: goal.goalID,
    objective: "resume work",
    status: "active",
    progress: "已完成第一阶段",
    executionID: "execution-recovery-001",
    startedAt: active.startedAt,
  })
})

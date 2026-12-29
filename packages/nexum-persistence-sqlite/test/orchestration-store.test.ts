import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { NexumOrchestrationExecution } from "@nexum/core"
import { createSqlitePersistence } from "../src/index.ts"

const directories: string[] = []

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("persists orchestration execution across SQLite runtime reopen", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-orchestration-"))
  directories.push(directory)
  const databasePath = join(directory, "runtime.db")
  const execution: NexumOrchestrationExecution = {
    planID: "plan-sqlite",
    parentExecution: { sessionID: "session-sqlite", executionID: "execution-sqlite" },
    strategy: "single",
    state: "running",
    plan: {
      schemaVersion: "1",
      planID: "plan-sqlite",
      parentExecution: { sessionID: "session-sqlite", executionID: "execution-sqlite" },
      strategy: "single",
      worktreePolicy: "isolated",
      state: "proposed",
      tasks: [{ id: "task-1", title: "任务", description: "任务", dependsOn: [], parallelizable: true, inputs: [], outputs: [], acceptanceCriteria: [], priority: "medium" }],
      delegations: [{ id: "delegation-1", name: "Agent", mission: "执行", taskIDs: ["task-1"], scope: [], dependsOn: [], deliverables: [], acceptanceCriteria: [], state: "queued" }],
    },
    delegations: [{ id: "delegation-1", state: "running", idempotencyKey: "plan-sqlite:delegation-1" }],
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
  }

  const first = await createSqlitePersistence({ databasePath })
  await first.orchestrationStore?.claim({ planID: execution.planID, fingerprint: "fingerprint", execution })
  await first.close()

  const reopened = await createSqlitePersistence({ databasePath })
  await expect(reopened.orchestrationStore?.get(execution.planID)).resolves.toMatchObject({ execution: { state: "running" } })
  await reopened.close()
})

test("persists execution journal events in SQLite", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-journal-"))
  directories.push(directory)
  const databasePath = join(directory, "runtime.db")
  const first = await createSqlitePersistence({ databasePath })
  await first.executionJournal?.append({
    sessionID: "session-journal",
    executionID: "execution-journal",
    type: "goal.started",
    journalID: "goal-started",
    data: { goalRunID: "goal-sqlite", promptID: "prompt-sqlite", objective: "完成 SQLite 恢复" },
  })
  await first.executionJournal?.append({
    sessionID: "session-journal",
    executionID: "execution-journal",
    type: "goal.decision",
    journalID: "goal-decision",
    data: { goalRunID: "goal-sqlite", decision: "completed" },
  })
  await first.close()

  const reopened = await createSqlitePersistence({ databasePath })
  await expect(reopened.executionJournal?.list({ sessionID: "session-journal" })).resolves.toMatchObject([
    { type: "goal.started", data: { goalRunID: "goal-sqlite" } },
    { type: "goal.decision", data: { decision: "completed" } },
  ])
  await reopened.atomicDelete?.("session-journal")
  await expect(reopened.executionJournal?.list({ sessionID: "session-journal" })).resolves.toEqual([])
  await reopened.close()
})

import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createFileExecutionJournalStore, createInMemoryExecutionJournalStore } from "../src/execution-journal-store.ts"

const directories: string[] = []

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("allocates per-execution journal sequence and deduplicates journal IDs", async () => {
  const store = createInMemoryExecutionJournalStore()
  const input = { sessionID: "session-1", executionID: "execution-1", type: "execution.started" as const }
  const first = await store.append({ ...input, journalID: "journal-1" })
  const duplicate = await store.append({ ...input, journalID: "journal-1" })
  const second = await store.append({ ...input, type: "execution.completed", journalID: "journal-2" })

  expect(duplicate).toEqual(first)
  expect(first.sequence).toBe(1)
  expect(second.sequence).toBe(2)
  expect(await store.list({ executionID: "execution-1" })).toEqual([first, second])
})

test("replays journal entries after reopening the file store", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-execution-journal-store-"))
  directories.push(directory)
  const filePath = join(directory, "execution-journal.json")
  const first = createFileExecutionJournalStore({ filePath })
  await first.append({ sessionID: "session-file", executionID: "execution-file", type: "execution.claimed", journalID: "journal-file" })

  const reopened = createFileExecutionJournalStore({ filePath })
  expect(await reopened.list({ sessionID: "session-file", executionID: "execution-file" })).toMatchObject([
    { journalID: "journal-file", sequence: 1, type: "execution.claimed" },
  ])
})

test("replays WorkerDone journal facts after reopening the file store", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-worker-done-journal-"))
  directories.push(directory)
  const filePath = join(directory, "execution-journal.json")
  const store = createFileExecutionJournalStore({ filePath })

  await store.append({
    sessionID: "session-worker",
    executionID: "execution-worker",
    type: "orchestration.worker_done",
    data: {
      planID: "plan-1",
      taskID: "task-1",
      delegationID: "delegation-1",
      dispatchID: "dispatch-1",
      executionID: "child-execution-1",
      executionEpoch: 1,
      outcome: "succeeded",
    },
  })

  const reopened = createFileExecutionJournalStore({ filePath })
  await expect(reopened.list({ executionID: "execution-worker" })).resolves.toMatchObject([
    { type: "orchestration.worker_done", data: { taskID: "task-1", dispatchID: "dispatch-1" } },
  ])
})

test("replays GoalRun journal facts after reopening the file store", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-goal-run-journal-"))
  directories.push(directory)
  const filePath = join(directory, "execution-journal.json")
  const store = createFileExecutionJournalStore({ filePath })

  await store.append({
    sessionID: "session-goal",
    executionID: "execution-goal",
    type: "goal.started",
    journalID: "goal-started",
    data: { goalRunID: "goal-1", promptID: "prompt-1", objective: "完成目标" },
  })
  await expect(store.append({
    sessionID: "session-goal",
    executionID: "execution-goal",
    type: "goal.started",
    journalID: "goal-started",
    data: { goalRunID: "goal-1", promptID: "prompt-1", objective: "不应覆盖" },
  })).resolves.toMatchObject({ data: { objective: "完成目标" } })
  await store.append({
    sessionID: "session-goal",
    executionID: "execution-goal",
    type: "goal.decision",
    journalID: "goal-decision",
    data: { goalRunID: "goal-1", decision: "continue", fingerprint: "fp-1", noProgressCount: 0 },
  })

  const reopened = createFileExecutionJournalStore({ filePath })
  await expect(reopened.list({ sessionID: "session-goal" })).resolves.toMatchObject([
    { type: "goal.started", data: { goalRunID: "goal-1" } },
    { type: "goal.decision", data: { decision: "continue" } },
  ])
  await reopened.deleteSession("session-goal")
  await expect(reopened.list({ sessionID: "session-goal" })).resolves.toEqual([])
})

test("migrates an old-version journal and rejects corrupt journal data safely", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-execution-journal-migration-"))
  directories.push(directory)
  const filePath = join(directory, "execution-journal.json")
  await writeFile(filePath, JSON.stringify({ version: 0, entries: [{
    journalID: "legacy-journal",
    sessionID: "legacy-session",
    executionID: "legacy-execution",
    sequence: 1,
    type: "execution.started",
    occurredAt: "2026-01-01T00:00:00.000Z",
  }] }))

  const migrated = createFileExecutionJournalStore({ filePath })
  await expect(migrated.list({ executionID: "legacy-execution" })).resolves.toMatchObject([{ journalID: "legacy-journal" }])

  await writeFile(filePath, "not-json")
  const corrupt = createFileExecutionJournalStore({ filePath })
  await expect(corrupt.list()).rejects.toMatchObject({ code: "invalid_file" })
})

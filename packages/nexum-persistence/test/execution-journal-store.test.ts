import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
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

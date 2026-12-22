import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createFilePromptQueueStore, createInMemoryPromptQueueStore } from "../src/prompt-queue-store.ts"

const directories: string[] = []

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("claims queued Prompts in creation order and keeps terminal state", async () => {
  const store = createInMemoryPromptQueueStore()
  await store.enqueue({ promptID: "prompt-1", executionID: "run-1", sessionID: "session-1", text: "first" })
  await store.enqueue({ promptID: "prompt-2", executionID: "run-2", sessionID: "session-1", text: "second" })

  expect((await store.claimNext("session-1"))?.promptID).toBe("prompt-1")
  await store.update("prompt-1", { status: "completed" })
  expect((await store.claimNext("session-1"))?.promptID).toBe("prompt-2")
  await store.update("prompt-2", { status: "cancelled" })
  expect(await store.get("prompt-2")).toMatchObject({ status: "cancelled" })
})

test("restores queued Prompts from the file store", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-prompt-queue-store-"))
  directories.push(directory)
  const filePath = join(directory, "prompt-queue.json")
  const first = createFilePromptQueueStore({ filePath })
  await first.enqueue({ promptID: "prompt-file", executionID: "run-file", sessionID: "session-file", text: "persist me", status: "steered" })

  const reopened = createFilePromptQueueStore({ filePath })
  expect(await reopened.list("session-file")).toMatchObject([{ promptID: "prompt-file", status: "steered", text: "persist me" }])
})

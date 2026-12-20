import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  createNexumSessionService,
  type NexumCodingLoop,
  type NexumPromptQueueItem,
} from "@nexum/core"
import { createInMemorySessionStore } from "@nexum/persistence-memory"
import { createNexumEventHub } from "../src/events.ts"
import { startNexumServer, type NexumServer } from "../src/index.ts"

const servers: NexumServer[] = []
const directories: string[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("exposes Prompt queue list, steer, cancel and state recovery", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-prompt-queue-api-"))
  directories.push(directory)
  const sessionService = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessionService.create({ directory })
  const items = new Map<string, NexumPromptQueueItem>()
  const codingLoop: NexumCodingLoop = {
    async run(input) { return (await sessionService.get(input.sessionID))! },
    async cancel(sessionID) { return sessionService.setStatus(sessionID, "cancelled") },
    async listPrompts() { return Array.from(items.values()) },
    async steer(input) {
      const now = new Date().toISOString()
      const item: NexumPromptQueueItem = {
        promptID: input.promptID ?? "prompt-steered",
        executionID: input.executionID,
        sessionID: input.sessionID,
        text: input.text,
        status: "steered",
        createdAt: now,
        updatedAt: now,
      }
      items.set(item.promptID, item)
      return item
    },
    async cancelPrompt(promptID) {
      const item = items.get(promptID)
      if (!item) throw new Error("missing")
      const cancelled = { ...item, status: "cancelled" as const, updatedAt: new Date().toISOString() }
      items.set(promptID, cancelled)
      return cancelled
    },
  }
  const server = await startNexumServer({ port: 0, sessionService, codingLoop, eventHub: createNexumEventHub() })
  servers.push(server)

  const steer = await fetch(new URL(`/api/nexum/session/${session.sessionID}/steer`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "调整方向" }),
  })
  const steerBody = (await steer.json()) as { data: NexumPromptQueueItem }
  const list = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompts`, server.url))
  const state = await fetch(new URL(`/api/nexum/session/${session.sessionID}/state`, server.url))

  expect(steer.status).toBe(200)
  expect(steerBody.data).toMatchObject({ promptID: "prompt-steered", status: "steered", text: "调整方向" })
  expect((await list.json()) as { data: readonly NexumPromptQueueItem[] }).toMatchObject({ data: [{ promptID: "prompt-steered" }] })
  expect((await state.json()) as { data: { queuedPrompts: readonly NexumPromptQueueItem[] } }).toMatchObject({
    data: { queuedPrompts: [{ promptID: "prompt-steered", status: "steered" }] },
  })

  const cancel = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt/prompt-steered/cancel`, server.url), { method: "POST" })
  expect(cancel.status).toBe(200)
  expect((await cancel.json()) as { data: NexumPromptQueueItem }).toMatchObject({ data: { status: "cancelled" } })
})

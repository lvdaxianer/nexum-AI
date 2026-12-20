import { expect, test } from "bun:test"
import type { ModelPort } from "../src/index.ts"
import { createNexumCodingLoop, createNexumSessionService } from "../src/index.ts"
import { createInMemoryPromptQueueStore } from "../../nexum-persistence/src/prompt-queue-store.ts"
import { createInMemoryMessageStore } from "../../nexum-persistence/src/message-store.ts"
import { createInMemorySessionStore } from "../../nexum-persistence/src/session-store.ts"

test("queues a Prompt submitted while a Session is running and drains it in order", async () => {
  const directory = "/tmp/nexum-prompt-queue-order"
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  const promptQueue = createInMemoryPromptQueueStore()
  let releaseFirst: (() => void) | undefined
  const firstStarted = new Promise<void>((resolve) => { releaseFirst = resolve })
  const calls: string[] = []
  const model: ModelPort = {
    async *prompt(input) {
      calls.push(input.text)
      if (calls.length === 1) await firstStarted
      yield { type: "completed" }
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
    promptQueue,
  })

  const first = loop.start!({ sessionID: session.sessionID, text: "first" })
  expect(first.accepted).toBe(true)
  if (!first.accepted) return
  expect(first.promptID).toEqual(expect.any(String))
  await first.admission
  const second = loop.start!({ sessionID: session.sessionID, text: "second" })
  expect(second).toMatchObject({ accepted: true, queued: true })
  if (!second.accepted) return
  await second.admission
  expect(await loop.listPrompts!(session.sessionID)).toEqual(expect.arrayContaining([
    expect.objectContaining({ text: "second", status: "queued" }),
  ]))

  releaseFirst!()
  await first.promise
  await second.promise

  expect(calls).toEqual(["first", "second"])
  expect(await loop.listPrompts!(session.sessionID)).toEqual(expect.arrayContaining([
    expect.objectContaining({ text: "second", status: "completed" }),
  ]))
})

test("assigns a stable prompt ID to a direct Prompt admission", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: "/tmp/nexum-prompt-direct-id" })
  const loop = createNexumCodingLoop({
    model: { async *prompt() { yield { type: "completed" } } },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore: createInMemoryMessageStore(),
  })

  const started = loop.start!({ sessionID: session.sessionID, text: "direct" })

  expect(started).toMatchObject({ accepted: true, promptID: expect.any(String) })
})

test("cancelling a queued Prompt prevents delivery", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: "/tmp/nexum-prompt-queue-cancel" })
  const messageStore = createInMemoryMessageStore()
  const promptQueue = createInMemoryPromptQueueStore()
  let releaseFirst: (() => void) | undefined
  const firstStarted = new Promise<void>((resolve) => { releaseFirst = resolve })
  const calls: string[] = []
  const model: ModelPort = {
    async *prompt(input) {
      calls.push(input.text)
      if (calls.length === 1) await firstStarted
      yield { type: "completed" }
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
    promptQueue,
  })

  const first = loop.start!({ sessionID: session.sessionID, text: "first" })
  if (!first.accepted) return
  await first.admission
  const second = loop.start!({ sessionID: session.sessionID, text: "cancel me" })
  if (!second.accepted || !second.promptID) return
  await loop.cancelPrompt!(second.promptID)
  const secondResult = second.promise.catch((error) => error)
  releaseFirst!()
  await first.promise

  expect(await secondResult).toMatchObject({ code: "cancelled" })
  expect(calls).toEqual(["first"])
  expect(await promptQueue.get(second.promptID)).toMatchObject({ status: "cancelled" })
})

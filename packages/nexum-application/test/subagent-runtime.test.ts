import { expect, test } from "bun:test"
import type { NexumCodingLoop, NexumSubagentEntry } from "@nexum/core"
import { createNexumSessionService } from "../../nexum-core/test/test-ports.ts"
import { createInMemoryMessageStore } from "../../nexum-persistence/src/message-store.ts"
import { createInMemorySubagentStore } from "../../nexum-persistence/src/subagent-store.ts"
import { createNexumSubagentRuntime } from "../src/subagent-runtime.ts"

test("composes one coordinator with a lazy Coding Loop and keeps activation idempotent", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const parent = await sessions.create({ directory: "/tmp/nexum-application", name: "parent" })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  let runs = 0
  const loop: NexumCodingLoop = {
    async run(input) {
      runs += 1
      await sessions.setStatus(input.sessionID, "running")
      return sessions.setStatus(input.sessionID, "completed")
    },
    async cancel(sessionID) {
      return sessions.setStatus(sessionID, "cancelled")
    },
  }
  const runtime = createNexumSubagentRuntime({
    store,
    sessions,
    messageStore,
    events: { publish: async () => undefined },
    codingLoop: () => loop,
  })
  const input = { parentSessionID: parent.sessionID, name: "worker", text: "do work", idempotencyKey: "activation_001" }
  const first = await runtime.spawn(input)
  const second = await runtime.spawn(input)
  expect(second).toMatchObject({ childSessionID: first.childSessionID, idempotent: true })
  await waitForTerminal(store, first.childSessionID)
  expect(runs).toBe(1)
})

test("goal child completion requires terminal state, evidence, and acceptance", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const parent = await sessions.create({ directory: "/tmp/nexum-application", name: "parent", goalMode: true })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const loop: NexumCodingLoop = {
    async run(input) {
      await sessions.setStatus(input.sessionID, "running")
      await messageStore.save(input.sessionID, [{ role: "assistant", content: "已完成实现、测试和验收证据" }])
      return sessions.setStatus(input.sessionID, "completed")
    },
    async cancel(sessionID) {
      return sessions.setStatus(sessionID, "cancelled")
    },
  }
  const runtime = createNexumSubagentRuntime({
    store,
    sessions,
    messageStore,
    events: { publish: async () => undefined },
    codingLoop: () => loop,
  })

  const receipt = await runtime.spawn({
    parentSessionID: parent.sessionID,
    name: "verified-worker",
    text: "完成一个需要验收证据的任务",
    acceptanceCriteria: ["实现可运行", "测试结果可复核"],
  })

  await waitForTerminal(store, receipt.childSessionID)
  await expect(runtime.collect({ parentSessionID: parent.sessionID, childSessionID: receipt.childSessionID })).resolves.toMatchObject({
    status: "completed",
    evidence: [{ accepted: true }],
    acceptance: { accepted: true, criteria: ["实现可运行", "测试结果可复核"] },
  })
})

test("goal child text without a terminal session is rejected", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const parent = await sessions.create({ directory: "/tmp/nexum-application", name: "parent", goalMode: true })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const loop: NexumCodingLoop = {
    async run(input) {
      await sessions.setStatus(input.sessionID, "running")
      await messageStore.save(input.sessionID, [{ role: "assistant", content: "我已经完成了" }])
      return (await sessions.get(input.sessionID))!
    },
    async cancel(sessionID) {
      return sessions.setStatus(sessionID, "cancelled")
    },
  }
  const runtime = createNexumSubagentRuntime({
    store,
    sessions,
    messageStore,
    events: { publish: async () => undefined },
    codingLoop: () => loop,
  })

  const receipt = await runtime.spawn({ parentSessionID: parent.sessionID, name: "non-terminal-worker", text: "完成任务" })

  await waitForTerminal(store, receipt.childSessionID)
  await expect(runtime.collect({ parentSessionID: parent.sessionID, childSessionID: receipt.childSessionID })).resolves.toMatchObject({
    status: "failed",
    failureCode: "child_not_terminal",
  })
})

test("passes watchdog settings through Application and closes a one-shot fallback", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const parent = await sessions.create({ directory: "/tmp/nexum-application", name: "parent" })
  const store = createInMemorySubagentStore()
  let cancelCalls = 0
  const loop: NexumCodingLoop = {
    async run() {
      await new Promise(() => undefined)
      return (await sessions.get(parent.sessionID))!
    },
    async cancel(sessionID) {
      cancelCalls += 1
      return (await sessions.get(sessionID))!
    },
  }
  const runtime = createNexumSubagentRuntime({
    store,
    sessions,
    messageStore: createInMemoryMessageStore(),
    events: { publish: async () => undefined, lastSequence: () => 0 },
    codingLoop: () => loop,
    responseWindowMs: 1,
    maxMissedAttempts: 2,
  })
  const receipt = await runtime.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "hang", mode: "one_shot" })
  const result = await runtime.collect({ parentSessionID: parent.sessionID, childSessionID: receipt.childSessionID, wait: true })

  expect(result).toMatchObject({ status: "failed", failureCode: "no_response_after_10_attempts" })
  expect((await runtime.get(receipt.childSessionID))?.activityState).toBe("closed")
  expect(cancelCalls).toBeGreaterThanOrEqual(1)
})

async function waitForTerminal(store: { get: (childSessionID: string) => Promise<NexumSubagentEntry | undefined> }, childSessionID: string): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const entry = await store.get(childSessionID)
    if (entry?.status === "completed" || entry?.status === "failed") return
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  throw new Error("子代理没有完成")
}

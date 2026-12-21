import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  type EventSink,
  type ModelPort,
  type NexumExecutionStore,
  type NexumModelRuntimePort,
  type NexumModelSnapshot,
  type ModelMessage,
} from "../src/index.ts"
import { createInMemoryExecutionStore } from "../../nexum-persistence/src/execution-store.ts"
import { createInMemoryMessageStore } from "../../nexum-persistence/src/message-store.ts"
import { createNexumCodingLoop, createNexumSessionService } from "./test-ports.ts"

async function waitFor(check: () => Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await check()) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error("等待恢复运行超时")
}

function modelThatCompletes(onPrompt?: (messages: readonly ModelMessage[]) => void): ModelPort {
  return {
    async *prompt(input) {
      onPrompt?.(input.messages ?? [])
      yield { type: "text", content: "恢复完成" }
      yield { type: "completed" }
    },
  }
}

function loopDependencies(
  sessions: ReturnType<typeof createNexumSessionService>,
  messageStore: ReturnType<typeof createInMemoryMessageStore>,
  executionStore: NexumExecutionStore,
  model: ModelPort,
  options: Record<string, unknown> = {},
) {
  return createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore,
    executionStore,
    maxModelRetries: 0,
    ...options,
  })
}

test("recovers a stale running execution without duplicating the canonical user message", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-execution-recovery-"))
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  await messageStore.save(session.sessionID, [{ role: "user", content: "继续处理" }])
  const executionStore = createInMemoryExecutionStore()
  const executionID = "exec_recover"
  await executionStore.claim({ executionID, sessionID: session.sessionID, mode: "prompt", maxAttempts: 3 })
  const prompts: (readonly ModelMessage[])[] = []
  const loop = loopDependencies(sessions, messageStore, executionStore, modelThatCompletes((messages) => prompts.push(messages)))

  await loop.recover!()
  await waitFor(async () => (await sessions.get(session.sessionID))?.status === "completed")

  expect(prompts).toHaveLength(1)
  expect(prompts[0]?.filter((message) => message.role === "user")).toEqual([{ role: "user", content: "继续处理" }])
  expect((await executionStore.list())[0]).toMatchObject({ executionID, attempt: 2, status: "completed" })
  await rm(directory, { recursive: true, force: true })
})

test("recovery resolves the frozen execution model instead of the current Session selection", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-execution-model-snapshot-"))
  const sessions = createNexumSessionService()
  const currentSnapshot: NexumModelSnapshot = {
    modelID: "current-model",
    kind: "llm",
    capabilities: ["text", "streaming"],
    configDigest: "sha256:current",
  }
  const frozenSnapshot: NexumModelSnapshot = {
    modelID: "frozen-model",
    kind: "llm",
    capabilities: ["text", "streaming"],
    configDigest: "sha256:frozen",
  }
  const session = await sessions.create({ directory, modelBindings: { llm: currentSnapshot } })
  const messageStore = createInMemoryMessageStore()
  await messageStore.save(session.sessionID, [{ role: "user", content: "恢复固定模型" }])
  const executionStore = createInMemoryExecutionStore()
  const executionID = "exec_frozen_model"
  await executionStore.claim({
    executionID,
    sessionID: session.sessionID,
    mode: "prompt",
    maxAttempts: 3,
    modelBindings: { llm: frozenSnapshot },
  })
  const requests: Array<Parameters<NexumModelRuntimePort["resolve"]>[0]> = []
  const events: Array<{ type: string; data?: Record<string, unknown> }> = []
  const eventSink: EventSink = {
    async publish(event) {
      events.push({ type: event.type, data: event.data })
    },
  }
  const loop = loopDependencies(sessions, messageStore, executionStore, modelThatCompletes(), {
    events: eventSink,
    modelRuntime: {
      async resolve(input) {
        requests.push(input)
        return modelThatCompletes()
      },
    } satisfies NexumModelRuntimePort,
  })

  await loop.recover!()
  await waitFor(async () => (await sessions.get(session.sessionID))?.status === "completed")

  expect(requests).toEqual([{ role: "llm", snapshot: frozenSnapshot }])
  expect(await executionStore.get(executionID)).toMatchObject({
    modelBindings: { llm: frozenSnapshot },
    status: "completed",
  })
  expect(events.find((event) => event.type === "run.usage")?.data).toMatchObject({
    modelBindings: { llm: frozenSnapshot },
  })
  expect(events.find((event) => event.type === "run.settled")?.data).toMatchObject({
    modelBindings: { llm: frozenSnapshot },
  })
  await rm(directory, { recursive: true, force: true })
})

test("marks a non-continuable stale execution as waiting without calling the model", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-execution-waiting-"))
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  await messageStore.save(session.sessionID, [{ role: "assistant", content: "已完成" }])
  const executionStore = createInMemoryExecutionStore()
  await executionStore.claim({ executionID: "exec_waiting", sessionID: session.sessionID, mode: "prompt", maxAttempts: 3 })
  let modelCalls = 0
  const loop = loopDependencies(sessions, messageStore, executionStore, modelThatCompletes(() => { modelCalls += 1 }))

  await loop.recover!()

  expect(modelCalls).toBe(0)
  expect(await executionStore.get("exec_waiting")).toMatchObject({ status: "recovery_waiting", errorCode: "not_continuable" })
  await rm(directory, { recursive: true, force: true })
})

test("resumes a persisted recovery-waiting Goal execution after runtime recovery", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-execution-recovery-waiting-"))
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory, goalMode: true })
  const messageStore = createInMemoryMessageStore()
  await messageStore.save(session.sessionID, [{ role: "user", content: "继续完成目标" }])
  const executionStore = createInMemoryExecutionStore()
  await executionStore.claim({ executionID: "exec_recovery_waiting", sessionID: session.sessionID, mode: "prompt", maxAttempts: 3 })
  await executionStore.settle("exec_recovery_waiting", "recovery_waiting", "not_continuable")
  let modelCalls = 0
  const loop = loopDependencies(sessions, messageStore, executionStore, modelThatCompletes(() => { modelCalls += 1 }))

  await loop.recover!()
  await waitFor(async () => (await sessions.get(session.sessionID))?.status === "completed")

  expect(modelCalls).toBe(1)
  expect(await executionStore.get("exec_recovery_waiting")).toMatchObject({ status: "completed", attempt: 2 })
  await rm(directory, { recursive: true, force: true })
})

test("exhausts recovery attempts before starting another model call", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-execution-exhausted-"))
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  await messageStore.save(session.sessionID, [{ role: "user", content: "重试任务" }])
  const executionStore = createInMemoryExecutionStore()
  await executionStore.claim({ executionID: "exec_exhausted", sessionID: session.sessionID, mode: "prompt", maxAttempts: 1 })
  let modelCalls = 0
  const loop = loopDependencies(sessions, messageStore, executionStore, modelThatCompletes(() => { modelCalls += 1 }))

  await loop.recover!()

  expect(modelCalls).toBe(0)
  expect(await executionStore.get("exec_exhausted")).toMatchObject({ status: "recovery_exhausted", errorCode: "attempt_limit" })
  await rm(directory, { recursive: true, force: true })
})

test("continues recovering other sessions when one stale claim is invalid", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-execution-isolation-"))
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  await messageStore.save(session.sessionID, [{ role: "user", content: "有效任务" }])
  const executionStore = createInMemoryExecutionStore()
  await executionStore.claim({ executionID: "exec_bad", sessionID: "missing", mode: "prompt", maxAttempts: 3 })
  await executionStore.claim({ executionID: "exec_good", sessionID: session.sessionID, mode: "prompt", maxAttempts: 3 })
  let modelCalls = 0
  const loop = loopDependencies(sessions, messageStore, executionStore, modelThatCompletes(() => { modelCalls += 1 }))

  await loop.recover!()
  await waitFor(async () => (await sessions.get(session.sessionID))?.status === "completed")

  expect(modelCalls).toBe(1)
  expect(await executionStore.get("exec_bad")).toMatchObject({ status: "recovery_waiting", errorCode: "session_not_found" })
  await rm(directory, { recursive: true, force: true })
})

test("allows a later recovery attempt after the recovery store temporarily fails", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-execution-recovery-retry-"))
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  await messageStore.save(session.sessionID, [{ role: "user", content: "依赖恢复后继续" }])
  const baseExecutionStore = createInMemoryExecutionStore()
  await baseExecutionStore.claim({ executionID: "exec_recovery_retry", sessionID: session.sessionID, mode: "prompt", maxAttempts: 3 })
  let listCalls = 0
  const executionStore = {
    ...baseExecutionStore,
    async list() {
      listCalls += 1
      if (listCalls === 1) throw new Error("暂时无法读取执行声明")
      return baseExecutionStore.list()
    },
  }
  let modelCalls = 0
  const loop = loopDependencies(sessions, messageStore, executionStore, modelThatCompletes(() => { modelCalls += 1 }))

  await expect(loop.recover!()).rejects.toThrow("暂时无法读取执行声明")
  await loop.recover!()
  await waitFor(async () => (await sessions.get(session.sessionID))?.status === "completed")

  expect(modelCalls).toBe(1)
  await rm(directory, { recursive: true, force: true })
})

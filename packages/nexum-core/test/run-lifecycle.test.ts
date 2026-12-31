import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  NexumModelError,
  NexumRunError,
  type EventSink,
  type NexumCodingLoopTerminalReason,
  type NexumModelSnapshot,
  type ModelMessage,
  type ModelPort,
  type PermissionPort,
  type ToolPort,
  type RuntimeEvent,
} from "../src/index.ts"
import { createNexumCodingLoop, createNexumSessionService, withoutLanguageProfile } from "./test-ports.ts"
import { createInMemoryExecutionStore } from "../../nexum-persistence/src/execution-store.ts"
import type { ContextCompactionPort } from "../src/context.ts"

function dependencies(events: EventSink, model: ModelPort, options: Record<string, unknown> = {}) {
  return createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions: options.sessions as ReturnType<typeof createNexumSessionService>,
    events,
    ...options,
  })
}

async function createSession() {
  const directory = await mkdtemp(join(tmpdir(), "nexum-run-lifecycle-"))
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  return { directory, session, sessions }
}

test("reserves a running session before start returns so deletion cannot win admission", async () => {
  const { directory, session, sessions } = await createSession()
  let releaseExecution: (() => void) | undefined
  const executionBlocked = new Promise<void>((resolve) => {
    releaseExecution = resolve
  })
  const loop = dependencies(
    { async publish() {} },
    {
      async *prompt() {
        await executionBlocked
        yield { type: "text", content: "完成" }
        yield { type: "completed" }
      },
    },
    { sessions, maxModelRetries: 0 },
  )

  const started = loop.start!({ sessionID: session.sessionID, text: "开始任务" })
  expect(started.accepted).toBe(true)
  await expect(sessions.delete(session.sessionID)).rejects.toMatchObject({ code: "session_busy" })

  releaseExecution?.()
  if (!started.accepted) throw new Error("运行未被接受")
  await expect(started.promise).resolves.toMatchObject({ status: "completed" })
  await rm(directory, { recursive: true, force: true })
})

test("exposes admission separately from the execution promise", async () => {
  const { directory, session, sessions: baseSessions } = await createSession()
  let releaseAdmission!: () => void
  const admissionReleased = new Promise<void>((resolve) => {
    releaseAdmission = resolve
  })
  let executed = false
  const sessions = {
    ...baseSessions,
    async setStatus(sessionID: string, status: Parameters<typeof baseSessions.setStatus>[1]) {
      await admissionReleased
      return baseSessions.setStatus(sessionID, status)
    },
  }
  const loop = dependencies(
    { async publish() {} },
    {
      async *prompt() {
        executed = true
        yield { type: "text", content: "完成" }
        yield { type: "completed" }
      },
    },
    { sessions },
  )

  const started = loop.start!({ sessionID: session.sessionID, text: "开始任务" })
  expect(started.accepted).toBe(true)
  if (!started.accepted) throw new Error("运行未被接受")

  await Promise.resolve()
  expect(executed).toBe(false)
  expect(started.admission).toBeDefined()
  releaseAdmission()

  await expect(started.admission).resolves.toMatchObject({ status: "running" })
  await expect(started.promise).resolves.toMatchObject({ status: "completed" })
  expect(executed).toBe(true)
  await rm(directory, { recursive: true, force: true })
})

test("publishes terminal events before allowing session deletion", async () => {
  const { directory, session, sessions } = await createSession()
  const events: string[] = []
  let releaseTerminal!: () => void
  let markTerminalStarted!: () => void
  const terminalStarted = new Promise<void>((resolve) => {
    markTerminalStarted = resolve
  })
  const terminalReleased = new Promise<void>((resolve) => {
    releaseTerminal = resolve
  })
  const loop = dependencies(
    {
      async publish(event) {
        events.push(event.type)
        if (event.type !== "session.completed") return
        markTerminalStarted()
        await terminalReleased
      },
    },
    {
      async *prompt() {
        yield { type: "text", content: "完成" }
        yield { type: "completed" }
      },
    },
    { sessions },
  )

  const run = loop.run({ sessionID: session.sessionID, text: "终态事件" })
  await terminalStarted
  expect((await sessions.get(session.sessionID))?.status).toBe("running")
  await expect(sessions.delete(session.sessionID)).rejects.toMatchObject({ code: "session_busy" })

  releaseTerminal()
  await expect(run).resolves.toMatchObject({ status: "completed" })
  expect(events.filter((type) => type !== "run.phase")).toEqual(["assistant.thinking", "model.attempt", "assistant.text", "session.completed", "run.usage", "run.settled"])
  await sessions.delete(session.sessionID)
  expect(await sessions.get(session.sessionID)).toBeUndefined()
  await rm(directory, { recursive: true, force: true })
})

test("finalizing publishes terminal events before allowing session deletion", async () => {
  const { directory, session, sessions } = await createSession()
  let modelCalls = 0
  let releaseTerminal!: () => void
  let markTerminalStarted!: () => void
  const terminalStarted = new Promise<void>((resolve) => {
    markTerminalStarted = resolve
  })
  const terminalReleased = new Promise<void>((resolve) => {
    releaseTerminal = resolve
  })
  const loop = dependencies(
    {
      async publish(event) {
        if (event.type !== "session.completed") return
        markTerminalStarted()
        await terminalReleased
      },
    },
    {
      async *prompt() {
        modelCalls += 1
        if (modelCalls === 1) {
          yield { type: "tool-call", toolCallID: "call_finalizing", toolName: "read", toolInput: { path: "a.txt" } }
          return
        }
        yield { type: "tool-call", toolCallID: "call_graceful", toolName: "read", toolInput: { path: "b.txt" } }
      },
    },
    { sessions, maxSteps: 1 },
  )

  const run = loop.run({ sessionID: session.sessionID, text: "触发收尾" })
  await terminalStarted
  expect((await sessions.get(session.sessionID))?.status).toBe("running")
  await expect(sessions.delete(session.sessionID)).rejects.toMatchObject({ code: "session_busy" })

  releaseTerminal()
  await expect(run).resolves.toMatchObject({ status: "completed" })
  await sessions.delete(session.sessionID)
  expect(await sessions.get(session.sessionID)).toBeUndefined()
  await rm(directory, { recursive: true, force: true })
})

test("settles the session even when terminal event publishing fails", async () => {
  const { directory, session, sessions } = await createSession()
  const loop = dependencies(
    {
      async publish(event) {
        if (event.type === "session.completed") throw new Error("事件存储失败")
      },
    },
    {
      async *prompt() {
        yield { type: "text", content: "完成" }
        yield { type: "completed" }
      },
    },
    { sessions },
  )

  await expect(loop.run({ sessionID: session.sessionID, text: "事件失败" })).resolves.toMatchObject({ status: "completed" })
  expect((await sessions.get(session.sessionID))?.status).toBe("completed")
  await rm(directory, { recursive: true, force: true })
})

test("publishes one settled event after a model timeout", async () => {
  const { directory, session, sessions } = await createSession()
  const events: Array<{ type: string; data?: Record<string, unknown> }> = []
  const model: ModelPort = { async *prompt() { await new Promise(() => {}) } }
  const loop = dependencies(
    { async publish(event) { events.push({ type: event.type, data: event.data }) } },
    model,
    { sessions, modelTimeoutMs: 10, runTimeoutMs: 200, maxModelRetries: 0 },
  )

  await expect(loop.run({ sessionID: session.sessionID, text: "超时任务" })).rejects.toMatchObject({ code: "timeout" })
  expect(events.filter((event) => event.type !== "run.phase").map((event) => event.type)).toEqual(["assistant.thinking", "model.attempt", "session.failed", "run.usage", "run.settled"])
  expect(events.at(-1)?.data).toMatchObject({
    result: "failed",
    error: { code: "NEXUM_RUN_TIMEOUT", type: "timeout" },
  })
  expect((await sessions.get(session.sessionID))?.status).toBe("failed")
  await rm(directory, { recursive: true, force: true })
})

test("compacts once and retries after the first effective model chunk times out", async () => {
  const { directory, session, sessions } = await createSession()
  const events: string[] = []
  let modelCalls = 0
  let compactCalls = 0
  const model: ModelPort = {
    async *prompt(input) {
      modelCalls += 1
      if (modelCalls === 1) {
        const aborted = await new Promise<boolean>((resolve) => {
          const timer = setTimeout(() => resolve(false), 100)
          input.signal?.addEventListener("abort", () => {
            clearTimeout(timer)
            resolve(true)
          }, { once: true })
        })
        if (!aborted) throw new Error("首增量 watchdog 未取消模型流")
        return
      }
      yield { type: "text", content: "恢复后完成" }
      yield { type: "completed" }
    },
  }
  const contextCompaction: ContextCompactionPort = {
    async compact(input) {
      compactCalls += 1
      return { summary: `压缩了 ${input.messages.length} 条消息`, recentMessages: input.messages.slice(-1), context: [] }
    },
  }
  const loop = dependencies(
    { async publish(event) { events.push(event.type) } },
    model,
    { sessions, contextCompaction, firstTokenTimeoutMs: 10, maxModelRetries: 1, retryDelayMs: 0 },
  )

  await expect(loop.run({ sessionID: session.sessionID, text: "首增量超时恢复" })).resolves.toMatchObject({ status: "completed" })
  expect(modelCalls).toBe(2)
  expect(compactCalls).toBe(1)
  expect(events.filter((type) => type !== "run.phase")).toEqual([
    "assistant.thinking",
    "model.attempt",
    "model.first_token.timeout",
    "context.compaction.started",
    "context.compaction.completed",
    "model.retry",
    "model.attempt",
    "assistant.text",
    "session.completed",
    "run.usage",
    "run.settled",
  ])
  await rm(directory, { recursive: true, force: true })
})

test("does not compact when reasoning is the first effective model chunk", async () => {
  const { directory, session, sessions } = await createSession()
  let compactCalls = 0
  const contextCompaction: ContextCompactionPort = {
    async compact(input) {
      compactCalls += 1
      return { summary: "不应触发", recentMessages: input.messages.slice(-1), context: [] }
    },
  }
  const loop = dependencies(
    { async publish() {} },
    {
      async *prompt() {
        yield { type: "reasoning", reasoningContent: "正在分析" }
        yield { type: "text", content: "完成" }
        yield { type: "completed" }
      },
    },
    { sessions, contextCompaction, firstTokenTimeoutMs: 10, maxModelRetries: 0 },
  )

  await expect(loop.run({ sessionID: session.sessionID, text: "首增量及时到达" })).resolves.toMatchObject({ status: "completed" })
  expect(compactCalls).toBe(0)
  await rm(directory, { recursive: true, force: true })
})

test("keeps a continuous reasoning heartbeat running without a total thinking limit", async () => {
  const { directory, session, sessions } = await createSession()
  let compactCalls = 0
  const contextCompaction: ContextCompactionPort = {
    async compact(input) {
      compactCalls += 1
      return { summary: "不应触发", recentMessages: input.messages.slice(-1), context: [] }
    },
  }
  const loop = dependencies(
    { async publish() {} },
    {
      async *prompt() {
        for (const reasoningContent of ["一", "二", "三", "四", "五"]) {
          await new Promise((resolve) => setTimeout(resolve, 5))
          yield { type: "reasoning", reasoningContent }
        }
        yield { type: "text", content: "完成" }
        yield { type: "completed" }
      },
    },
    { sessions, contextCompaction, modelTimeoutMs: 20, firstTokenTimeoutMs: 10, maxModelRetries: 0 },
  )

  await expect(loop.run({ sessionID: session.sessionID, text: "持续思考心跳" })).resolves.toMatchObject({ status: "completed" })
  expect(compactCalls).toBe(0)
  await rm(directory, { recursive: true, force: true })
})

test("compacts once when a reasoning stream stalls", async () => {
  const { directory, session, sessions } = await createSession()
  const events: string[] = []
  let modelCalls = 0
  let compactCalls = 0
  const model: ModelPort = {
    async *prompt(input) {
      modelCalls += 1
      if (modelCalls === 1) {
        yield { type: "reasoning", reasoningContent: "持续分析" }
        await new Promise<void>((resolve) => input.signal?.addEventListener("abort", () => resolve(), { once: true }))
        return
      }
      yield { type: "text", content: "压缩后完成" }
      yield { type: "completed" }
    },
  }
  const contextCompaction: ContextCompactionPort = {
    async compact(input) {
      compactCalls += 1
      return { summary: `压缩 ${input.messages.length} 条消息`, recentMessages: input.messages.slice(-1), context: [] }
    },
  }
  const loop = dependencies(
    { async publish(event) { events.push(event.type) } },
    model,
    {
      sessions,
      contextCompaction,
      modelTimeoutMs: 10,
      compactionKeepRecent: 0,
      maxModelRetries: 1,
      retryDelayMs: 0,
    },
  )

  await expect(loop.run({ sessionID: session.sessionID, text: "持续思考恢复" })).resolves.toMatchObject({ status: "completed" })
  expect(modelCalls).toBe(2)
  expect(compactCalls).toBe(1)
  expect(events).toContain("model.reasoning.timeout")
  expect(events).toContain("context.compaction.started")
  await rm(directory, { recursive: true, force: true })
})

test("returns cancellation while terminal cleanup is still pending", async () => {
  const { directory, session, sessions } = await createSession()
  let releaseCleanup!: () => void
  const cleanup = new Promise<void>((resolve) => { releaseCleanup = resolve })
  const loop = dependencies(
    { async publish() {} },
    {
      async *prompt(input) {
        await new Promise<void>((resolve) => input.signal?.addEventListener("abort", () => resolve(), { once: true }))
      },
    },
    {
      sessions,
      cancelSettleTimeoutMs: 10,
      beforeTerminal: async () => cleanup,
    },
  )

  const run = loop.run({ sessionID: session.sessionID, text: "取消清理" })
  await new Promise((resolve) => setTimeout(resolve, 1))
  await expect(loop.cancel(session.sessionID)).resolves.toMatchObject({ status: "cancelled" })
  releaseCleanup()
  await expect(run).resolves.toMatchObject({ status: "cancelled" })
  await rm(directory, { recursive: true, force: true })
})

test("fails stably after the retry also misses its first effective model chunk", async () => {
  const { directory, session, sessions } = await createSession()
  const events: string[] = []
  let modelCalls = 0
  let compactCalls = 0
  const model: ModelPort = {
    async *prompt(input) {
      modelCalls += 1
      await new Promise<void>((resolve) => input.signal?.addEventListener("abort", () => resolve(), { once: true }))
    },
  }
  const contextCompaction: ContextCompactionPort = {
    async compact(input) {
      compactCalls += 1
      return { summary: "已压缩", recentMessages: input.messages.slice(-1), context: [] }
    },
  }
  const loop = dependencies(
    { async publish(event) { events.push(event.type) } },
    model,
    { sessions, contextCompaction, firstTokenTimeoutMs: 10, maxModelRetries: 1, retryDelayMs: 0 },
  )

  await expect(loop.run({ sessionID: session.sessionID, text: "重复首增量超时" })).rejects.toMatchObject({ code: "timeout" })
  expect(modelCalls).toBe(2)
  expect(compactCalls).toBe(1)
  expect(events.filter((type) => type === "model.first_token.timeout")).toHaveLength(2)
  expect(events.filter((type) => type === "context.compaction.started")).toHaveLength(1)
  expect(events.filter((type) => type === "model.retry")).toHaveLength(1)
  expect(events.filter((type) => type === "run.settled")).toHaveLength(1)
  await rm(directory, { recursive: true, force: true })
})

test("keeps the original error when forced compaction fails after a first-token timeout", async () => {
  const { directory, session, sessions } = await createSession()
  const events: string[] = []
  let modelCalls = 0
  const model: ModelPort = {
    async *prompt(input) {
      modelCalls += 1
      await new Promise<void>((resolve) => input.signal?.addEventListener("abort", () => resolve(), { once: true }))
    },
  }
  const loop = dependencies(
    { async publish(event) { events.push(event.type) } },
    model,
    {
      sessions,
      contextCompaction: { async compact() { throw new Error("压缩服务不可用") } },
      firstTokenTimeoutMs: 10,
      maxModelRetries: 1,
      retryDelayMs: 0,
    },
  )

  await expect(loop.run({ sessionID: session.sessionID, text: "压缩失败" })).rejects.toThrow("压缩服务不可用")
  expect(modelCalls).toBe(1)
  expect(events.filter((type) => type !== "run.phase")).toEqual([
    "assistant.thinking",
    "model.attempt",
    "model.first_token.timeout",
    "context.compaction.started",
    "context.compaction.failed",
    "session.failed",
    "run.usage",
    "run.settled",
  ])
  await rm(directory, { recursive: true, force: true })
})

test("does not retry after cancellation during forced first-token compaction", async () => {
  const { directory, session, sessions } = await createSession()
  const events: string[] = []
  let modelCalls = 0
  let loop: ReturnType<typeof createNexumCodingLoop>
  let cancelObserved!: () => void
  const cancellationObserved = new Promise<void>((resolve) => { cancelObserved = resolve })
  const model: ModelPort = {
    async *prompt(input) {
      modelCalls += 1
      await new Promise<void>((resolve) => input.signal?.addEventListener("abort", () => resolve(), { once: true }))
    },
  }
  const contextCompaction: ContextCompactionPort = {
    async compact(input) {
      void loop.cancel(session.sessionID)
      await cancellationObserved
      return { summary: "取消前的摘要", recentMessages: input.messages.slice(-1), context: [] }
    },
  }
  loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" }, async cancel() { cancelObserved() } },
    sessions,
    events: { async publish(event) { events.push(event.type) } },
    contextCompaction,
    firstTokenTimeoutMs: 10,
    maxModelRetries: 1,
    retryDelayMs: 0,
  })

  await expect(loop.run({ sessionID: session.sessionID, text: "压缩期间取消" })).resolves.toMatchObject({ status: "cancelled" })
  expect(modelCalls).toBe(1)
  expect(events).not.toContain("model.retry")
  expect(events.filter((type) => type === "run.settled")).toHaveLength(1)
  await rm(directory, { recursive: true, force: true })
})

test("settles a run when its model snapshot is unavailable before the model call", async () => {
  const { directory, sessions } = await createSession()
  const executionStore = createInMemoryExecutionStore()
  const snapshot = {
    modelID: "model",
    adapterID: "adapter",
    presetID: "preset",
    protocol: "chat-completions",
    kind: "llm",
    modelType: "text-generation",
    inputModalities: ["text"],
    outputModalities: ["text"],
    capabilities: ["text", "streaming"],
    configDigest: "sha256:stale",
  } satisfies NexumModelSnapshot
  const session = await sessions.create({ directory, modelSnapshot: snapshot })
  const events: string[] = []
  let failedData: Record<string, unknown> | undefined
  let modelCalls = 0
  const loop = dependencies(
    {
      async publish(event) {
        events.push(event.type)
        if (event.type === "run.failed") failedData = event.data
      },
    },
    {
      async *prompt() {
        modelCalls += 1
        yield { type: "completed" }
      },
    },
    {
      sessions,
      executionStore,
      modelSnapshotPort: {
        async capture() { return snapshot },
        async resolve() { return { available: false } },
      },
    },
  )

  const result = await loop.run({
    sessionID: session.sessionID,
    text: "快照失效任务",
    executionID: "exec_model_snapshot_unavailable",
    requestId: "request-model-snapshot",
    traceId: "trace-model-snapshot",
  }).catch((error) => error)

  expect(result).toMatchObject({ code: "model_unavailable" })
  expect(modelCalls).toBe(0)
  expect(events.filter((type) => type !== "run.phase")).toEqual(["session.started", "run.started", "run.failed", "session.failed", "run.usage", "run.settled"])
  expect(failedData).toMatchObject({
    message: "Session 固定的模型配置当前不可用",
    failureCode: "NEXUM_MODEL_UNAVAILABLE",
    continuationAvailable: false,
  })
  expect(events.filter((type) => type === "run.settled")).toHaveLength(1)
  expect((await sessions.get(session.sessionID))?.status).toBe("failed")
  expect(await executionStore.get("exec_model_snapshot_unavailable")).toMatchObject({ status: "failed" })
  await rm(directory, { recursive: true, force: true })
})

test("aborts the model stream when a model increment times out", async () => {
  const { directory, session, sessions } = await createSession()
  const executionStore = createInMemoryExecutionStore()
  let aborted = false
  const model: ModelPort = {
    async *prompt(input) {
      await new Promise<never>((_, reject) => {
        input.signal?.addEventListener("abort", () => {
          aborted = true
          reject(new Error("模型流已关闭"))
        }, { once: true })
      })
    },
  }
  const loop = dependencies(
    { async publish() {} },
    model,
    { sessions, executionStore, modelTimeoutMs: 10, maxModelRetries: 0 },
  )

  await expect(loop.run({ sessionID: session.sessionID, text: "超时后关闭流", executionID: "exec_model_timeout" })).rejects.toMatchObject({ code: "timeout" })
  expect(aborted).toBe(true)
  expect((await sessions.get(session.sessionID))?.status).toBe("failed")
  expect(await executionStore.get("exec_model_timeout")).toMatchObject({ status: "failed" })
  await rm(directory, { recursive: true, force: true })
})

test("keeps a goal session recoverable and retries after a model timeout", async () => {
  const { directory, session, sessions } = await createSession()
  await sessions.setGoalMode(session.sessionID, true)
  const events: string[] = []
  const executionStore = createInMemoryExecutionStore()
  let modelCalls = 0
  const loop = dependencies(
    { async publish(event) { events.push(event.type) } },
    {
      async *prompt() {
        modelCalls += 1
        if (modelCalls === 1) throw new NexumModelError("timeout", "模型响应超时")
        yield { type: "text", content: "目标已完成" }
        yield { type: "completed" }
      },
    },
    { sessions, executionStore, maxModelRetries: 0 },
  )

  await expect(loop.run({ sessionID: session.sessionID, text: "完成一个需要持续推进的目标", executionID: "exec_goal_timeout" })).rejects.toMatchObject({ code: "timeout" })

  for (let attempt = 0; attempt < 100 && (await sessions.get(session.sessionID))?.status !== "completed"; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5))
  }

  expect(modelCalls).toBe(2)
  expect((await sessions.get(session.sessionID))?.status).toBe("completed")
  expect(events).toContain("session.recovery.pending")
  expect(events).not.toContain("session.failed")
  expect(await executionStore.get("exec_goal_timeout")).toMatchObject({ status: "completed", attempt: 2 })
  await rm(directory, { recursive: true, force: true })
})

test("keeps a goal session recoverable after a transient network failure", async () => {
  const { directory, session, sessions } = await createSession()
  await sessions.setGoalMode(session.sessionID, true)
  const executionStore = createInMemoryExecutionStore()
  let modelCalls = 0
  const loop = dependencies(
    { async publish() {} },
    {
      async *prompt() {
        modelCalls += 1
        if (modelCalls === 1) throw new NexumModelError("network_error", "上游连接被拒绝")
        yield { type: "text", content: "网络恢复后完成" }
        yield { type: "completed" }
      },
    },
    { sessions, executionStore, maxModelRetries: 0, maxRecoveryAttempts: 2 },
  )

  await expect(loop.run({ sessionID: session.sessionID, text: "网络失败后继续完成目标", executionID: "exec_goal_network" })).rejects.toBeInstanceOf(NexumModelError)

  for (let attempt = 0; attempt < 100 && (await sessions.get(session.sessionID))?.status !== "completed"; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5))
  }

  expect(modelCalls).toBe(2)
  expect((await sessions.get(session.sessionID))?.status).toBe("completed")
  expect(await executionStore.get("exec_goal_network")).toMatchObject({ status: "completed", attempt: 2 })
  await rm(directory, { recursive: true, force: true })
})

test("runs parent terminal cleanup before publishing a timeout failure", async () => {
  const { directory, session, sessions } = await createSession()
  const order: string[] = []
  const loop = dependencies(
    {
      async publish(event) {
        if (event.type === "session.failed") order.push("session.failed")
      },
    },
    { async *prompt() { await new Promise(() => {}) } },
    {
      sessions,
      runTimeoutMs: 10,
      maxModelRetries: 0,
      beforeTerminal: async (input: { readonly reason: NexumCodingLoopTerminalReason }) => { order.push(`beforeTerminal:${input.reason}`) },
    },
  )

  await expect(loop.run({ sessionID: session.sessionID, text: "超时后清理" })).rejects.toMatchObject({ code: "timeout" })
  expect(order).toEqual(["beforeTerminal:timeout", "session.failed"])
  await rm(directory, { recursive: true, force: true })
})

test("treats the run deadline as a failed timeout instead of cancellation", async () => {
  const { directory, session, sessions } = await createSession()
  const events: string[] = []
  const model: ModelPort = { async *prompt() { await new Promise(() => {}) } }
  const loop = dependencies(
    { async publish(event) { events.push(event.type) } },
    model,
    { sessions, runTimeoutMs: 10, maxModelRetries: 0 },
  )

  const result = await loop.run({ sessionID: session.sessionID, text: "运行截止" }).catch((error) => error)

  expect(result).toMatchObject({ code: "timeout" })
  expect(events.filter((type) => type !== "run.phase")).toEqual(["assistant.thinking", "model.attempt", "session.failed", "run.usage", "run.settled"])
  expect((await sessions.get(session.sessionID))?.status).toBe("failed")
  await rm(directory, { recursive: true, force: true })
})

test("recovers from a hanging tool timeout without accepting its late result", async () => {
  const { directory, session, sessions } = await createSession()
  let executed = 0
  let modelCalls = 0
  const model: ModelPort = {
    async *prompt() {
      modelCalls += 1
      if (modelCalls === 1) {
        yield { type: "tool-call", toolCallID: "call_timeout", toolName: "shell", toolInput: {} }
        return
      }
      yield { type: "text", content: "超时后继续完成" }
      yield { type: "completed" }
    },
  }
  const tool: ToolPort = {
    async execute() {
      executed += 1
      await new Promise(() => {})
      return { ok: true, output: "late" }
    },
  }
  const events: string[] = []
  const loop = createNexumCodingLoop({
    model,
    tool,
    permission: { async evaluate() { return "allow" } } satisfies PermissionPort,
    sessions,
    events: { async publish(event) { events.push(event.type) } },
    toolTimeoutMs: 10,
    maxModelRetries: 0,
  })

  await expect(loop.run({ sessionID: session.sessionID, text: "工具超时" })).resolves.toMatchObject({ status: "completed" })
  expect(executed).toBe(1)
  expect(events.filter((type) => type !== "run.phase")).toEqual(["assistant.thinking", "model.attempt", "tool.request", "tool.result", "assistant.thinking", "model.attempt", "assistant.text", "session.completed", "run.usage", "run.settled"])
  expect((await sessions.get(session.sessionID))?.status).toBe("completed")
  await rm(directory, { recursive: true, force: true })
})

test("extends the tool wait window when the tool reports activity", async () => {
  const { directory, session, sessions } = await createSession()
  let modelCalls = 0
  const model: ModelPort = {
    async *prompt() {
      modelCalls += 1
      if (modelCalls === 1) {
        yield { type: "tool-call", toolCallID: "call_activity", toolName: "shell", toolInput: {} }
        return
      }
      yield { type: "text", content: "完成" }
      yield { type: "completed" }
    },
  }
  const tool: ToolPort = {
    async execute(request) {
      return new Promise((resolve) => {
        setTimeout(() => request.onActivity?.(), 25)
        setTimeout(() => resolve({ ok: true, output: "still working" }), 55)
      })
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool,
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    toolTimeoutMs: 40,
    maxModelRetries: 0,
  })

  await expect(loop.run({ sessionID: session.sessionID, text: "持续执行" })).resolves.toMatchObject({ status: "completed" })
  await rm(directory, { recursive: true, force: true })
})

test("extends the overall run window when a tool reports effective activity", async () => {
  const { directory, session, sessions } = await createSession()
  let modelCalls = 0
  const model: ModelPort = {
    async *prompt() {
      modelCalls += 1
      if (modelCalls === 1) {
        yield { type: "tool-call", toolCallID: "call_run_activity", toolName: "shell", toolInput: {} }
        return
      }
      yield { type: "text", content: "完成" }
      yield { type: "completed" }
    },
  }
  const tool: ToolPort = {
    async execute(request) {
      return new Promise((resolve) => {
        setTimeout(() => request.onActivity?.(), 10)
        setTimeout(() => resolve({ ok: true, output: "still working" }), 25)
      })
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool,
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    runTimeoutMs: 20,
    toolTimeoutMs: 100,
    maxModelRetries: 0,
  })

  await expect(loop.run({ sessionID: session.sessionID, text: "有效活动续期" })).resolves.toMatchObject({ status: "completed" })
  await rm(directory, { recursive: true, force: true })
})

test("defers the overall run timeout while the parent is orchestrating children", async () => {
  const { directory, session, sessions } = await createSession()
  const loop = dependencies(
    { async publish() {} },
    {
      async *prompt() {
        await new Promise((resolve) => setTimeout(resolve, 35))
        yield { type: "text", content: "父任务完成" }
        yield { type: "completed" }
      },
    },
    { sessions, runTimeoutMs: 10, shouldDeferRunTimeout: () => true, maxModelRetries: 0 },
  )

  await expect(loop.run({ sessionID: session.sessionID, text: "等待子任务" })).resolves.toMatchObject({ status: "completed" })
  await rm(directory, { recursive: true, force: true })
})

test("does not apply the generic tool timeout to subagent collection", async () => {
  const { directory, session, sessions } = await createSession()
  let modelCalls = 0
  const loop = createNexumCodingLoop({
    model: {
      async *prompt() {
        modelCalls += 1
        if (modelCalls === 1) {
          yield { type: "tool-call", toolCallID: "call_collect", toolName: "subagent_collect", toolInput: {} }
          return
        }
        yield { type: "text", content: "子任务完成" }
        yield { type: "completed" }
      },
    },
    tool: {
      async execute() {
        await new Promise((resolve) => setTimeout(resolve, 35))
        return { ok: true, output: "结果" }
      },
    },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    toolTimeoutMs: 10,
    isLongRunningTool: (request) => request.toolName === "subagent_collect",
    maxModelRetries: 0,
  })

  await expect(loop.run({ sessionID: session.sessionID, text: "收集子任务" })).resolves.toMatchObject({ status: "completed" })
  await rm(directory, { recursive: true, force: true })
})

test("cancels retry backoff without starting another model attempt", async () => {
  const { directory, session, sessions } = await createSession()
  let attempts = 0
  let retry: (() => void) | undefined
  const retryObserved = new Promise<void>((resolve) => { retry = resolve })
  const model: ModelPort = {
    async *prompt() {
      attempts += 1
      throw new NexumModelError("rate_limited", "限流")
    },
  }
  const loop = dependencies(
    {
      async publish(event) {
        if (event.type === "model.retry") retry?.()
      },
    },
    model,
    { sessions, retryDelayMs: 250, maxModelRetries: 1 },
  )

  const run = loop.run({ sessionID: session.sessionID, text: "取消退避" })
  await retryObserved
  const startedAt = Date.now()
  const cancelled = await loop.cancel(session.sessionID)
  const result = await run

  expect(Date.now() - startedAt).toBeLessThan(100)
  expect(attempts).toBe(1)
  expect(cancelled.status).toBe("cancelled")
  expect(result.status).toBe("cancelled")
  await rm(directory, { recursive: true, force: true })
})

test("continues a failed run from the existing user context without duplicating it", async () => {
  const { directory, session, sessions } = await createSession()
  const prompts: Array<readonly ModelMessage[]> = []
  const events: Array<{ readonly type: string; readonly data?: Record<string, unknown> }> = []
  let calls = 0
  const model: ModelPort = {
    async *prompt(input) {
      calls += 1
      prompts.push(input.messages ?? [])
      if (calls === 1) throw new Error("模型暂时失败")
      yield { type: "text", content: "继续成功" }
      yield { type: "completed" }
    },
  }
  const loop = dependencies(
    { async publish(event) { events.push(event) } },
    model,
    { sessions },
  )

  await expect(loop.run({ sessionID: session.sessionID, text: "原始任务" })).rejects.toThrow("模型暂时失败")
  expect(events.find((event) => event.type === "session.failed")?.data).toMatchObject({ continuationAvailable: true })
  await expect(loop.canContinue!(session.sessionID)).resolves.toBe(true)
  await expect(loop.continue!(session.sessionID)).resolves.toMatchObject({ status: "completed" })

  expect(withoutLanguageProfile(prompts[1] ?? [])).toEqual([{ role: "user", content: "原始任务" }])
  expect(calls).toBe(2)
  await rm(directory, { recursive: true, force: true })
})

test("continues a failed run from the last tool result", async () => {
  const { directory, session, sessions } = await createSession()
  let calls = 0
  const prompts: Array<readonly ModelMessage[]> = []
  const model: ModelPort = {
    async *prompt(input) {
      calls += 1
      prompts.push(input.messages ?? [])
      if (calls === 1) {
        yield { type: "tool-call", toolCallID: "call_continue", toolName: "read", toolInput: { path: "README.md" } }
        return
      }
      if (calls === 2) throw new Error("工具结果后的模型失败")
      yield { type: "text", content: "工具结果后继续成功" }
      yield { type: "completed" }
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "README 内容" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
  })

  await expect(loop.run({ sessionID: session.sessionID, text: "读取 README" })).rejects.toThrow("工具结果后的模型失败")
  await expect(loop.continue!(session.sessionID)).resolves.toMatchObject({ status: "completed" })

  expect(withoutLanguageProfile(prompts[2] ?? [])).toEqual([
    { role: "user", content: "读取 README" },
    { role: "assistant", toolCalls: [{ id: "call_continue", name: "read", input: { path: "README.md" } }] },
    { role: "tool", toolCallID: "call_continue", content: "README 内容" },
  ])
  await rm(directory, { recursive: true, force: true })
})

test("serializes concurrent continuation admissions for one session", async () => {
  const { directory, session, sessions } = await createSession()
  let calls = 0
  let release: (() => void) | undefined
  const blocked = new Promise<void>((resolve) => {
    release = resolve
  })
  const loop = dependencies(
    { async publish() {} },
    {
      async *prompt() {
        calls += 1
        if (calls === 1) throw new Error("首次运行失败")
        await blocked
        yield { type: "text", content: "继续完成" }
        yield { type: "completed" }
      },
    },
    { sessions },
  )

  await expect(loop.run({ sessionID: session.sessionID, text: "并发继续" })).rejects.toThrow("首次运行失败")
  const first = await loop.continueStart!(session.sessionID)
  const second = await loop.continueStart!(session.sessionID)

  expect(first.accepted).toBe(true)
  expect(second).toEqual({ accepted: false, reason: "session_busy" })
  if (!first.accepted) throw new Error("首次 Continue 未受理")
  release?.()
  await first.promise
  await rm(directory, { recursive: true, force: true })
})

test("rejects continue when the history ends with an assistant answer", async () => {
  const { directory, session, sessions } = await createSession()
  let calls = 0
  const model: ModelPort = {
    async *prompt() {
      calls += 1
      yield { type: "text", content: "已完成" }
      yield { type: "completed" }
    },
  }
  const loop = dependencies({ async publish() {} }, model, { sessions })

  await loop.run({ sessionID: session.sessionID, text: "完成任务" })
  await expect(loop.canContinue!(session.sessionID)).resolves.toBe(false)
  await expect(loop.continue!(session.sessionID)).rejects.toBeInstanceOf(NexumRunError)
  expect(calls).toBe(1)
  await rm(directory, { recursive: true, force: true })
})

test("publishes a stable tool result before settling a timed out tool", async () => {
  const { directory, session, sessions } = await createSession()
  const events: Array<{ type: string; data?: Record<string, unknown> }> = []
  let modelCalls = 0
  const model: ModelPort = {
    async *prompt() {
      modelCalls += 1
      if (modelCalls === 1) {
        yield { type: "tool-call", toolCallID: "call_timeout", toolName: "shell", toolInput: { command: "hang" } }
        return
      }
      yield { type: "text", content: "继续完成" }
      yield { type: "completed" }
    },
  }
  const tool: ToolPort = {
    async execute() {
      return new Promise(() => {})
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool,
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish(event) { events.push({ type: event.type, data: event.data }) } },
    toolTimeoutMs: 10,
  })

  await expect(loop.run({ sessionID: session.sessionID, text: "执行超时命令" })).resolves.toMatchObject({ status: "completed" })

  expect(events).toContainEqual({ type: "tool.result", data: { toolCallID: "call_timeout", ok: false, errorCode: "timeout", status: "timeout", output: "工具执行超时，执行结果未知；请决定是否继续" } })
  expect(events.at(-1)).toEqual({ type: "run.settled", data: { result: "completed" } })
  expect((await sessions.get(session.sessionID))?.status).toBe("completed")
  await rm(directory, { recursive: true, force: true })
})

test("publishes a distinct timeout terminal event for an overall run timeout", async () => {
  const { directory, session, sessions } = await createSession()
  const events: RuntimeEvent[] = []
  const loop = dependencies(
    { async publish(event) { events.push(event) } },
    { async *prompt() { await new Promise(() => {}) } },
    { sessions, runTimeoutMs: 10, maxModelRetries: 0 },
  )

  await expect(loop.run({
    sessionID: session.sessionID,
    text: "等待超时",
    requestId: "request-timeout",
    traceId: "trace-timeout",
    workflowId: "workflow-timeout",
  })).rejects.toMatchObject({ code: "timeout" })

  expect(events.map((event) => event.type)).toContain("run.timeout")
  expect(events).toContainEqual(expect.objectContaining({ type: "run.settled", data: expect.objectContaining({ result: "timeout" }) }))
  for (const type of ["run.timeout", "session.failed", "run.settled"]) {
    expect(events.find((event) => event.type === type)?.data).toMatchObject({
      error: { code: "NEXUM_RUN_TIMEOUT", type: "timeout" },
      failureCode: "NEXUM_RUN_TIMEOUT",
    })
  }
  expect(events.find((event) => event.type === "run.timeout")?.data).toEqual(expect.objectContaining({
    timeoutMs: 10,
    terminalState: "timeout",
    eventCount: expect.any(Number),
    elapsedMs: expect.any(Number),
  }))
  expect(events.map((event) => event.type).filter((type) => ["session.started", "run.started", "run.timeout", "session.failed", "session.completed"].includes(type)))
    .toEqual(["session.started", "run.started", "run.timeout", "session.failed"])
  expect(events.some((event) => event.type === "session.completed")).toBe(false)
  expect(events.every((event) =>
    event.requestId === "request-timeout" &&
    event.traceId === "trace-timeout" &&
    event.sessionID === session.sessionID &&
    event.workflowId === "workflow-timeout"
  )).toBe(true)
  await rm(directory, { recursive: true, force: true })
})

test("preserves execution context and creates a stable failure fingerprint", async () => {
  const first = await createSession()
  const second = await createSession()
  const firstEvents: RuntimeEvent[] = []
  const secondEvents: RuntimeEvent[] = []
  const model: ModelPort = {
    async *prompt() {
      throw new NexumModelError("network_error", "上游连接失败")
    },
  }
  const createLoop = (events: RuntimeEvent[], sessionID: string) => dependencies(
    { async publish(event) { events.push(event) } },
    model,
    { sessions: sessionID === first.session.sessionID ? first.sessions : second.sessions, maxModelRetries: 0 },
  )

  await expect(createLoop(firstEvents, first.session.sessionID).run({
    sessionID: first.session.sessionID,
    text: "相同失败输入",
    requestId: "request-first",
    traceId: "trace-first",
    workflowId: "workflow-first",
  })).rejects.toBeInstanceOf(NexumModelError)
  await expect(createLoop(secondEvents, second.session.sessionID).run({
    sessionID: second.session.sessionID,
    text: "相同失败输入",
    requestId: "request-second",
    traceId: "trace-second",
    workflowId: "workflow-second",
  })).rejects.toBeInstanceOf(NexumModelError)

  const firstSettled = firstEvents.find((event) => event.type === "run.settled")
  const secondSettled = secondEvents.find((event) => event.type === "run.settled")
  expect(firstSettled?.requestId).toBe("request-first")
  expect(firstSettled?.traceId).toBe("trace-first")
  expect(firstSettled?.workflowId).toBe("workflow-first")
  expect(firstSettled?.data?.failureFingerprint).toBe(secondSettled?.data?.failureFingerprint)
  expect(firstSettled?.data?.failureFingerprint).toMatch(/^sha256:/)
  for (const events of [firstEvents, secondEvents]) {
    expect(events.map((event) => event.type).filter((type) => [
      "session.started",
      "run.started",
      "run.failed",
      "session.failed",
      "session.completed",
    ].includes(type))).toEqual(["session.started", "run.started", "run.failed", "session.failed"])
  }
  await rm(first.directory, { recursive: true, force: true })
  await rm(second.directory, { recursive: true, force: true })
})

test("publishes a typed terminal error with stable execution context for unknown failures", async () => {
  const { directory, session, sessions } = await createSession()
  const events: RuntimeEvent[] = []
  const executionID = "execution-typed-unknown"
  const loop = dependencies(
    { async publish(event) { events.push(event) } },
    {
      async *prompt() {
        throw new Error("password=secret /private/request-body must not leak")
      },
    },
    { sessions, maxModelRetries: 0 },
  )

  await expect(loop.run({
    sessionID: session.sessionID,
    text: "触发未知失败",
    executionID,
    requestId: "request-typed-unknown",
    traceId: "trace-typed-unknown",
  })).rejects.toThrow("password=secret")

  const terminalEvents = events.filter((event) => ["run.failed", "session.failed", "run.settled"].includes(event.type))
  expect(terminalEvents).toHaveLength(3)
  for (const event of terminalEvents) {
    expect(event).toMatchObject({
      sessionID: session.sessionID,
      runID: executionID,
      executionID,
      requestId: "request-typed-unknown",
      traceId: "trace-typed-unknown",
    })
    expect(event.data).toMatchObject({
      error: {
        code: "NEXUM_INTERNAL_ERROR",
        type: "internal",
      },
      failureCode: "NEXUM_INTERNAL_ERROR",
    })
    expect(JSON.stringify(event.data?.error)).not.toContain("password")
    expect(JSON.stringify(event.data?.error)).not.toContain("private/request-body")
  }
  const fingerprints = terminalEvents.map((event) => event.data?.error && (event.data.error as { fingerprint?: string }).fingerprint)
  expect(new Set(fingerprints).size).toBe(1)
  expect(fingerprints[0]).toMatch(/^nexum_[0-9a-f]{8}$/)
  await rm(directory, { recursive: true, force: true })
})

test("preserves the primary error when a goal recovery attempt fails", async () => {
  const { directory, session, sessions } = await createSession()
  await sessions.setGoalMode(session.sessionID, true)
  const executionStore = createInMemoryExecutionStore()
  const events: RuntimeEvent[] = []
  let modelCalls = 0
  const executionID = "execution-recovery-errors"
  const loop = dependencies(
    { async publish(event) { events.push(event) } },
    {
      async *prompt() {
        modelCalls += 1
        if (modelCalls === 1) throw new NexumModelError("network_error", "initial network failure")
        throw new Error("recovery private failure")
      },
    },
    { sessions, executionStore, maxModelRetries: 0, maxRecoveryAttempts: 2 },
  )

  await expect(loop.run({
    sessionID: session.sessionID,
    text: "目标恢复失败",
    executionID,
    requestId: "request-recovery-errors",
    traceId: "trace-recovery-errors",
  })).rejects.toBeInstanceOf(NexumModelError)

  for (let attempt = 0; attempt < 100 && modelCalls < 2; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5))
  }

  const failed = events.findLast((event) => event.type === "session.failed")
  expect(modelCalls).toBe(2)
  expect(failed).toMatchObject({
    requestId: "request-recovery-errors",
    traceId: "trace-recovery-errors",
    runID: executionID,
    executionID,
    data: {
      error: { code: "NEXUM_INTERNAL_ERROR" },
      primaryError: { code: "NEXUM_MODEL_NETWORK_ERROR" },
      recoveryError: { code: "NEXUM_INTERNAL_ERROR" },
      recoveryAttempt: 1,
      recoveryExhausted: true,
    },
  })
  expect(failed?.data?.primaryError).not.toEqual(failed?.data?.recoveryError)
  expect(failed?.data?.error).toMatchObject({
    requestId: "request-recovery-errors",
    traceId: "trace-recovery-errors",
  })
  expect((failed?.data?.error as { fingerprint?: string }).fingerprint).not.toContain("request-recovery-errors")
  expect((failed?.data?.error as { fingerprint?: string }).fingerprint).not.toContain("trace-recovery-errors")
  await rm(directory, { recursive: true, force: true })
})

test("publishes a cancelled tool result before settling a cancelled run", async () => {
  const { directory, session, sessions } = await createSession()
  const events: Array<{ type: string; data?: Record<string, unknown> }> = []
  let toolStarted!: () => void
  const started = new Promise<void>((resolve) => {
    toolStarted = resolve
  })
  const model: ModelPort = {
    async *prompt() {
      yield { type: "tool-call", toolCallID: "call_cancelled", toolName: "shell", toolInput: { command: "hang" } }
    },
  }
  const tool: ToolPort = {
    async execute() {
      toolStarted()
      return new Promise(() => {})
    },
  }
  const loop = createNexumCodingLoop({
    model,
    tool,
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish(event) { events.push({ type: event.type, data: event.data }) } },
  })

  const run = loop.run({ sessionID: session.sessionID, text: "执行取消命令", requestId: "request-cancelled" })
  await started
  await expect(loop.cancel(session.sessionID)).resolves.toMatchObject({ status: "cancelled" })
  await expect(run).resolves.toMatchObject({ status: "cancelled" })

  expect(events).toContainEqual({ type: "tool.result", data: { toolCallID: "call_cancelled", ok: false, errorCode: "cancelled", status: "cancelled", output: "工具执行已取消" } })
  expect(events.map((event) => event.type).filter((type) => [
    "session.started",
    "run.started",
    "run.cancelled",
    "session.cancelled",
    "session.completed",
  ].includes(type))).toEqual(["session.started", "run.started", "run.cancelled", "session.cancelled"])
  for (const type of ["run.cancelled", "session.cancelled", "run.settled"]) {
    expect(events.find((event) => event.type === type)?.data).toMatchObject({
      error: { code: "NEXUM_RUN_CANCELLED", type: "cancellation" },
      failureCode: "NEXUM_RUN_CANCELLED",
    })
  }
  expect(events.at(-1)).toEqual(expect.objectContaining({ type: "run.settled", data: expect.objectContaining({ result: "cancelled" }) }))
  await rm(directory, { recursive: true, force: true })
})

test("keeps contextual tool and run terminal events in stable order", async () => {
  const { directory, session, sessions } = await createSession()
  const events: RuntimeEvent[] = []
  let modelCalls = 0
  const loop = dependencies(
    { async publish(event) { events.push(event) } },
    {
      async *prompt() {
        modelCalls += 1
        if (modelCalls === 1) {
          yield { type: "tool-call", toolCallID: "call_ordered", toolName: "read", toolInput: { path: "README.md" } }
          return
        }
        yield { type: "text", content: "完成" }
        yield { type: "completed" }
      },
    },
    { sessions },
  )

  await expect(loop.run({
    sessionID: session.sessionID,
    text: "执行有序工具",
    requestId: "request-ordered",
    traceId: "trace-ordered",
    workflowId: "workflow-ordered",
  })).resolves.toMatchObject({ status: "completed" })

  expect(events.map((event) => event.type).filter((type) => [
    "session.started",
    "run.started",
    "tool.started",
    "tool.completed",
    "run.completed",
    "session.completed",
  ].includes(type))).toEqual([
    "session.started",
    "run.started",
    "tool.started",
    "tool.completed",
    "run.completed",
    "session.completed",
  ])
  await rm(directory, { recursive: true, force: true })
})

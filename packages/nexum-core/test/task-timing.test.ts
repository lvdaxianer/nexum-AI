import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { createInMemoryExecutionStore } from "../../nexum-persistence/src/execution-store.ts"
import { createInMemoryMessageStore } from "../../nexum-persistence/src/message-store.ts"
import { createNexumCodingLoop } from "../src/index.ts"
import { createNexumSessionService } from "./test-ports.ts"

test("starts timing at accepted prompt admission and settles the execution once", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-task-timing-"))
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const baseExecutionStore = createInMemoryExecutionStore()
  let claimAt = 0
  const executionStore = {
    ...baseExecutionStore,
    async claim(input: Parameters<typeof baseExecutionStore.claim>[0]) {
      claimAt = Date.now()
      return baseExecutionStore.claim(input)
    },
  }
  const loop = createNexumCodingLoop({
    model: {
      async *prompt() {
        yield { type: "text", content: "完成" }
        yield { type: "completed" }
      },
    },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    messageStore: createInMemoryMessageStore(),
    events: { async publish() {} },
    executionStore,
    promptPreparer: {
      async prepare(input) {
        await new Promise((resolve) => setTimeout(resolve, 25))
        return { text: input.text }
      },
    },
  })
  const beforeAdmission = Date.now()

  const started = loop.start!({ sessionID: session.sessionID, text: "安全任务", executionID: "exec_admission_timing" })
  expect(started.accepted).toBe(true)
  if (!started.accepted) throw new Error("任务未被受理")
  await started.promise

  const settled = await executionStore.get("exec_admission_timing")
  expect(settled?.status).toBe("completed")
  expect(typeof settled?.taskStartedAt).toBe("string")
  expect(typeof settled?.taskCompletedAt).toBe("string")
  expect(typeof settled?.taskElapsedMs).toBe("number")
  expect(Date.parse(settled?.taskStartedAt ?? "")).toBeGreaterThanOrEqual(beforeAdmission)
  expect(Date.parse(settled?.taskStartedAt ?? "")).toBeLessThanOrEqual(claimAt)
  expect(settled?.taskElapsedMs ?? -1).toBeGreaterThanOrEqual(0)
  await rm(directory, { recursive: true, force: true })
})

test("recovery keeps the original task start time across attempts", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-task-recovery-timing-"))
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const messageStore = createInMemoryMessageStore()
  await messageStore.save(session.sessionID, [{ role: "user", content: "继续任务" }])
  const baseExecutionStore = createInMemoryExecutionStore()
  let recoveryClaimInput: Parameters<typeof baseExecutionStore.claim>[0] | undefined
  const executionStore = {
    ...baseExecutionStore,
    async claim(input: Parameters<typeof baseExecutionStore.claim>[0]) {
      if (input.mode === "recovery") recoveryClaimInput = input
      return baseExecutionStore.claim(input)
    },
  }
  const taskStartedAt = "2026-01-01T00:00:00.000Z"
  await executionStore.claim({
    executionID: "exec_recovery_timing",
    sessionID: session.sessionID,
    mode: "prompt",
    maxAttempts: 3,
    taskStartedAt,
  })
  const loop = createNexumCodingLoop({
    model: {
      async *prompt() {
        yield { type: "completed" }
      },
    },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    messageStore,
    events: { async publish() {} },
    executionStore,
    maxModelRetries: 0,
  })

  await loop.recover!()
  await new Promise((resolve) => setTimeout(resolve, 10))

  const record = await executionStore.get("exec_recovery_timing")
  expect(record?.attempt).toBe(2)
  expect(record?.status).toBe("completed")
  expect(record?.taskStartedAt).toBe(taskStartedAt)
  expect(recoveryClaimInput?.taskStartedAt).toBeUndefined()
  expect(typeof record?.taskCompletedAt).toBe("string")
  expect(typeof record?.taskElapsedMs).toBe("number")
  expect(record?.taskElapsedMs ?? -1).toBeGreaterThanOrEqual(0)
  await rm(directory, { recursive: true, force: true })
})

test("settles a run timeout with the task timing summary", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-task-timeout-timing-"))
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const executionStore = createInMemoryExecutionStore()
  const loop = createNexumCodingLoop({
    model: { async *prompt() { await new Promise(() => {}) } },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    messageStore: createInMemoryMessageStore(),
    events: { async publish() {} },
    executionStore,
    runTimeoutMs: 10,
    maxModelRetries: 0,
  })

  await expect(loop.run({ sessionID: session.sessionID, text: "超时任务", executionID: "exec_timeout_timing" })).rejects.toMatchObject({ code: "timeout" })

  const record = await executionStore.get("exec_timeout_timing")
  expect(record?.status).toBe("failed")
  expect(record?.errorCode).toBe("timeout")
  expect(typeof record?.taskStartedAt).toBe("string")
  expect(typeof record?.taskCompletedAt).toBe("string")
  expect(record?.taskElapsedMs ?? -1).toBeGreaterThanOrEqual(0)
  await rm(directory, { recursive: true, force: true })
})

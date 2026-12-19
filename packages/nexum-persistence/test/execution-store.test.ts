import { expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createFileExecutionStore, createInMemoryExecutionStore } from "../src/execution-store.ts"

test("persists recoverable waiting state without terminal timing across file store instances", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-execution-store-"))
  const filePath = join(directory, "executions.json")
  const first = createFileExecutionStore({ filePath })
  await first.claim({
    executionID: "exec_file",
    sessionID: "session_file",
    mode: "prompt",
    maxAttempts: 3,
    taskStartedAt: "2026-01-01T00:00:00.000Z",
    modelBindings: {
      llm: { modelID: "llm", kind: "llm", capabilities: ["text"], configDigest: "sha256:llm" },
      multimodal: { modelID: "vision", kind: "multimodal", capabilities: ["text", "vision"], configDigest: "sha256:vision" },
    },
  })
  await first.settle("exec_file", "recovery_waiting", "not_continuable")

  const second = createFileExecutionStore({ filePath })
  expect(await second.get("exec_file")).toMatchObject({
    executionID: "exec_file",
    sessionID: "session_file",
    attempt: 1,
    status: "recovery_waiting",
    errorCode: "not_continuable",
    taskStartedAt: "2026-01-01T00:00:00.000Z",
    modelBindings: {
      llm: { modelID: "llm" },
      multimodal: { modelID: "vision" },
    },
  })
  expect(await second.get("exec_file")).not.toHaveProperty("taskCompletedAt")
  expect(await second.get("exec_file")).not.toHaveProperty("taskElapsedMs")
  const recovered = await second.claim({ executionID: "exec_file", sessionID: "session_file", mode: "recovery", maxAttempts: 3 })
  expect(recovered).toMatchObject({ status: "running", taskStartedAt: "2026-01-01T00:00:00.000Z" })
  expect(recovered).not.toHaveProperty("taskCompletedAt")
  expect(recovered).not.toHaveProperty("taskElapsedMs")
  const exhausted = await second.settle("exec_file", "recovery_exhausted", "attempt_limit")
  expect(exhausted).toMatchObject({ status: "recovery_exhausted", taskCompletedAt: expect.any(String), taskElapsedMs: expect.any(Number) })
  await second.deleteSession("session_file")
  expect(await second.list()).toEqual([])
  await rm(directory, { recursive: true, force: true })
})

test("keeps in-memory execution claims isolated and increments recovery attempts", async () => {
  const store = createInMemoryExecutionStore()
  await store.claim({
    executionID: "exec_memory",
    sessionID: "session_memory",
    mode: "prompt",
    maxAttempts: 3,
    taskStartedAt: "2026-01-01T00:00:00.000Z",
    modelBindings: { llm: { modelID: "memory-llm", kind: "llm", capabilities: ["text"], configDigest: "sha256:memory" } },
  })
  const waiting = await store.settle("exec_memory", "recovery_waiting", "not_continuable")
  expect(waiting).toMatchObject({ status: "recovery_waiting", taskStartedAt: "2026-01-01T00:00:00.000Z" })
  expect(waiting).not.toHaveProperty("taskCompletedAt")
  expect(waiting).not.toHaveProperty("taskElapsedMs")
  const recovered = await store.claim({ executionID: "exec_memory", sessionID: "session_memory", mode: "recovery", maxAttempts: 3 })

  expect(recovered).toMatchObject({ attempt: 2, mode: "recovery", status: "running", taskStartedAt: "2026-01-01T00:00:00.000Z" })
  expect(recovered.modelBindings?.llm.modelID).toBe("memory-llm")
  expect(recovered).not.toHaveProperty("taskCompletedAt")
  expect(recovered).not.toHaveProperty("taskElapsedMs")
  const exhausted = await store.settle("exec_memory", "recovery_exhausted", "attempt_limit")
  expect(exhausted).toMatchObject({ status: "recovery_exhausted", taskCompletedAt: expect.any(String), taskElapsedMs: expect.any(Number) })
})

test("allows recovery waiting to settle into the final exhausted state", async () => {
  const store = createInMemoryExecutionStore()
  await store.claim({
    executionID: "exec_recovery_exhausted",
    sessionID: "session_recovery_exhausted",
    mode: "prompt",
    maxAttempts: 1,
    taskStartedAt: "2026-01-01T00:00:00.000Z",
  })
  await store.settle("exec_recovery_exhausted", "recovery_waiting", "not_continuable")

  const exhausted = await store.settle("exec_recovery_exhausted", "recovery_exhausted", "attempt_limit")

  expect(exhausted).toMatchObject({
    status: "recovery_exhausted",
    taskStartedAt: "2026-01-01T00:00:00.000Z",
    taskCompletedAt: expect.any(String),
    taskElapsedMs: expect.any(Number),
  })
})

test("settles a task timing summary once and never overwrites a terminal settlement", async () => {
  const store = createInMemoryExecutionStore()
  await store.claim({
    executionID: "exec_timing",
    sessionID: "session_timing",
    mode: "prompt",
    maxAttempts: 3,
    taskStartedAt: "2099-01-01T00:00:00.000Z",
  })

  const first = await store.settle("exec_timing", "completed")
  const duplicate = await store.settle("exec_timing", "failed", "timeout")

  expect(first).toMatchObject({
    status: "completed",
    taskStartedAt: "2099-01-01T00:00:00.000Z",
    taskCompletedAt: expect.any(String),
    taskElapsedMs: 0,
  })
  expect(duplicate).toEqual(first)
  expect(await store.get("exec_timing")).toEqual(first)
})

test("keeps concurrent duplicate terminal settlements idempotent", async () => {
  const store = createInMemoryExecutionStore()
  await store.claim({
    executionID: "exec_concurrent_timing",
    sessionID: "session_timing",
    mode: "prompt",
    maxAttempts: 3,
    taskStartedAt: "2026-01-01T00:00:00.000Z",
  })

  const [first, duplicate] = await Promise.all([
    store.settle("exec_concurrent_timing", "completed"),
    store.settle("exec_concurrent_timing", "failed", "timeout"),
  ])

  expect(first).toEqual(duplicate)
  expect(await store.get("exec_concurrent_timing")).toEqual(first)
})

test("records a non-negative timing summary for every terminal outcome", async () => {
  const outcomes = [
    ["completed", undefined],
    ["failed", undefined],
    ["cancelled", undefined],
    ["failed", "timeout"],
  ] as const

  for (const [index, [status, errorCode]] of outcomes.entries()) {
    const store = createInMemoryExecutionStore()
    await store.claim({
      executionID: `exec_terminal_${index}`,
      sessionID: "session_terminal",
      mode: "prompt",
      maxAttempts: 3,
      taskStartedAt: "2099-01-01T00:00:00.000Z",
    })
    const settled = await store.settle(`exec_terminal_${index}`, status, errorCode)

    expect(settled).toMatchObject({
      status,
      taskStartedAt: "2099-01-01T00:00:00.000Z",
      taskCompletedAt: expect.any(String),
      taskElapsedMs: 0,
    })
    if (errorCode) expect(settled.errorCode).toBe(errorCode)
    expect(settled.taskElapsedMs).toBeGreaterThanOrEqual(0)
  }
})

test("keeps legacy file records without guessing task timing fields", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-legacy-execution-store-"))
  const filePath = join(directory, "executions.json")
  await writeFile(filePath, JSON.stringify({
    version: 1,
    executions: [{
      executionID: "exec_legacy",
      sessionID: "session_legacy",
      mode: "prompt",
      status: "running",
      attempt: 1,
      maxAttempts: 3,
      recoverable: true,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    }],
  }))

  const store = createFileExecutionStore({ filePath })
  const record = await store.get("exec_legacy")

  expect(record).not.toHaveProperty("taskStartedAt")
  expect(record).not.toHaveProperty("taskCompletedAt")
  expect(record).not.toHaveProperty("taskElapsedMs")
  await store.settle("exec_legacy", "completed")
  const settled = await store.get("exec_legacy")
  expect(settled).not.toHaveProperty("taskStartedAt")
  expect(settled).not.toHaveProperty("taskCompletedAt")
  expect(settled).not.toHaveProperty("taskElapsedMs")
  await rm(directory, { recursive: true, force: true })
})

import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { verifyNexumGoalTerminal } from "../src/goal-verification.ts"
import { createInMemoryGoalStore } from "../../nexum-persistence/src/goal-store.ts"
import { createNexumCodingLoop, createNexumSessionService } from "./test-ports.ts"
import type { ModelPort } from "../src/index.ts"

function completedModel(): ModelPort {
  return {
    async *prompt() {
      yield { type: "completed" }
    },
  }
}

test("模型自述完成但验收未通过时，Goal 保持 active 并要求继续", async () => {
  const store = createInMemoryGoalStore()
  const goal = await store.create({ sessionID: "session-incomplete", objective: "完成 Todo", successCriteria: ["测试通过"] })
  await store.update(goal.goalID, { ...goal, status: "active" })

  const decision = await verifyNexumGoalTerminal({
    goalStore: store,
    verifier: { async verify() { return { status: "incomplete", summary: "还有 1 个测试失败", evidence: ["test:failed"] } } },
    sessionID: "session-incomplete",
    executionID: "execution-incomplete",
    messages: [],
    signal: new AbortController().signal,
  })

  expect(decision).toEqual({ defer: true, summary: "还有 1 个测试失败" })
  await expect(store.get(goal.goalID)).resolves.toMatchObject({
    status: "active",
    verification: { status: "failed", summary: "还有 1 个测试失败", evidence: ["test:failed"] },
  })
})

test("没有明确成功条件时记录推断清单，并阻止未经验证的完成声明", async () => {
  const store = createInMemoryGoalStore()
  const goal = await store.create({ sessionID: "session-inferred", objective: "做一个 Todo", successCriteria: [] })
  await store.update(goal.goalID, { ...goal, status: "active" })

  await expect(verifyNexumGoalTerminal({
    goalStore: store,
    sessionID: "session-inferred",
    executionID: "execution-inferred",
    messages: [],
    signal: new AbortController().signal,
  })).rejects.toThrow("缺少业务验收器")
  await expect(store.get(goal.goalID)).resolves.toMatchObject({
    status: "blocked",
    progress: "推断验收清单：做一个 Todo",
    verification: { status: "failed" },
  })
})

test("验收通过后才允许 Coding Loop 进入 completed", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-goal-verified-"))
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const goalStore = createInMemoryGoalStore()
  const goal = await goalStore.create({ sessionID: session.sessionID, objective: "完成 Todo", successCriteria: ["测试通过"] })
  await goalStore.update(goal.goalID, { ...goal, status: "active" })
  const loop = createNexumCodingLoop({
    model: completedModel(),
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    goalStore,
    goalVerifier: { async verify() { return { status: "passed", summary: "测试已通过", evidence: ["bun test"] } } },
  })

  await expect(loop.run({ sessionID: session.sessionID, text: "完成 Todo" })).resolves.toMatchObject({ status: "completed" })
  await expect(goalStore.get(goal.goalID)).resolves.toMatchObject({
    status: "completed",
    verification: { status: "passed", summary: "测试已通过", evidence: ["bun test"] },
  })
  await rm(directory, { recursive: true, force: true })
})

test("验收失败时不会把 Session 标记为 completed", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-goal-failed-"))
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory })
  const goalStore = createInMemoryGoalStore()
  const goal = await goalStore.create({ sessionID: session.sessionID, objective: "完成 Todo", successCriteria: ["测试通过"] })
  await goalStore.update(goal.goalID, { ...goal, status: "active" })
  const loop = createNexumCodingLoop({
    model: completedModel(),
    tool: { async execute() { return { ok: true, output: "unused" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    goalStore,
    goalVerifier: { async verify() { return { status: "failed", summary: "验收命令失败", recoverable: false } } },
  })

  await expect(loop.run({ sessionID: session.sessionID, text: "完成 Todo" })).rejects.toThrow("Goal 验收失败")
  await expect(sessions.get(session.sessionID)).resolves.toMatchObject({ status: "failed" })
  await expect(goalStore.get(goal.goalID)).resolves.toMatchObject({ status: "blocked", failureCode: "goal_verification_failed" })
  await rm(directory, { recursive: true, force: true })
})

import { expect, test } from "bun:test"
import { createNexumCodingLoop, createNexumSessionService, type ModelPort } from "../src/index.ts"
import { createInMemoryExecutionJournalStore } from "../../nexum-persistence/src/execution-journal-store.ts"
import { createInMemoryGoalStore } from "../../nexum-persistence/src/goal-store.ts"
import { createInMemoryMessageStore } from "../../nexum-persistence/src/message-store.ts"
import { createInMemorySessionStore } from "../../nexum-persistence/src/session-store.ts"

async function waitForStatus(
  sessions: ReturnType<typeof createNexumSessionService>,
  sessionID: string,
  expected: "completed" | "failed" | "idle",
): Promise<void> {
  const deadline = Date.now() + 2_000
  while (Date.now() < deadline) {
    if ((await sessions.get(sessionID))?.status === expected) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error(`Session 未在限定时间内进入 ${expected}`)
}

function createGoalSupervisorLoop(input: {
  readonly sessions: ReturnType<typeof createNexumSessionService>
  readonly journal: ReturnType<typeof createInMemoryExecutionJournalStore>
  readonly goalStore: ReturnType<typeof createInMemoryGoalStore>
  readonly verify: () => Promise<{ readonly status: "passed" | "incomplete" | "failed"; readonly summary: string; readonly evidence?: readonly string[]; readonly recoverable?: boolean }>
  readonly calls: { value: number }
}) {
  return createNexumCodingLoop({
    model: {
      async *prompt() {
        input.calls.value += 1
        yield { type: "completed" }
      },
    },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions: input.sessions,
    events: { async publish() {} },
    messageStore: createInMemoryMessageStore(),
    executionJournal: input.journal,
    goalStore: input.goalStore,
    goalVerifier: { verify: input.verify },
  })
}

test("Supervisor 自动续跑直到验收通过，且只在 verified completion 后结束", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: "/tmp/nexum-goal-supervisor-complete", goalMode: true })
  const goalStore = createInMemoryGoalStore()
  const goal = await goalStore.create({ sessionID: session.sessionID, objective: "完成目标", successCriteria: ["测试通过"] })
  await goalStore.update(goal.goalID, { ...goal, status: "active" })
  const journal = createInMemoryExecutionJournalStore()
  const calls = { value: 0 }
  let verifications = 0
  const loop = createGoalSupervisorLoop({
    sessions,
    journal,
    goalStore,
    calls,
    verify: async () => {
      verifications += 1
      return verifications === 1
        ? { status: "incomplete", summary: "还有测试未通过", evidence: ["test:pending"], recoverable: true }
        : { status: "passed", summary: "测试已通过", evidence: ["bun test"] }
    },
  })

  await expect(loop.run({ sessionID: session.sessionID, executionID: "execution-supervisor-complete", text: "完成目标" })).resolves.toMatchObject({ status: "idle" })
  await waitForStatus(sessions, session.sessionID, "completed")

  const decisions = (await journal.list({ sessionID: session.sessionID })).filter((entry) => entry.type === "goal.decision")
  expect(decisions.map((entry) => entry.data?.decision)).toEqual(["continue", "completed"])
  expect(calls.value).toBe(2)
})

test("计划确认停在 assistant 末尾时，目标恢复会注入继续提示", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: "/tmp/nexum-goal-supervisor-plan-confirmation", goalMode: true })
  const goalStore = createInMemoryGoalStore()
  const goal = await goalStore.create({ sessionID: session.sessionID, objective: "完成目标", successCriteria: ["测试通过"] })
  await goalStore.update(goal.goalID, { ...goal, status: "active" })
  const journal = createInMemoryExecutionJournalStore()
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  let verifications = 0
  const loop = createNexumCodingLoop({
    model: {
      async *prompt(input) {
        prompts.push(input)
        if (prompts.length === 1) yield { type: "text", content: "计划如下，需要我开始执行吗？" }
        yield { type: "completed" }
      },
    },
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions,
    events: { async publish() {} },
    messageStore: createInMemoryMessageStore(),
    executionJournal: journal,
    goalStore,
    goalVerifier: {
      async verify() {
        verifications += 1
        return verifications === 1 ? { status: "incomplete", summary: "计划尚未执行", recoverable: true } : { status: "passed", summary: "目标已完成" }
      },
    },
  })

  await expect(loop.run({ sessionID: session.sessionID, executionID: "execution-plan-confirmation", text: "完成目标" })).resolves.toMatchObject({ status: "idle" })
  await new Promise((resolve) => setTimeout(resolve, 150))

  expect(prompts.length).toBeGreaterThanOrEqual(2)
  expect(prompts[1]?.messages).toContainEqual(expect.objectContaining({
    sourceID: "runtime:continuation-hint",
    content: expect.stringContaining("不要等待再次确认"),
  }))
})

test("重复无进展进入 needs_attention，不再无限自动续跑", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: "/tmp/nexum-goal-supervisor-attention", goalMode: true })
  const goalStore = createInMemoryGoalStore()
  const goal = await goalStore.create({ sessionID: session.sessionID, objective: "完成目标", successCriteria: ["测试通过"] })
  await goalStore.update(goal.goalID, { ...goal, status: "active" })
  const journal = createInMemoryExecutionJournalStore()
  const calls = { value: 0 }
  const loop = createGoalSupervisorLoop({
    sessions,
    journal,
    goalStore,
    calls,
    verify: async () => ({ status: "incomplete", summary: "没有新的验收证据", evidence: ["test:pending"], recoverable: true }),
  })

  await loop.run({ sessionID: session.sessionID, executionID: "execution-supervisor-attention", text: "完成目标" })
  await waitForStatus(sessions, session.sessionID, "idle")
  await new Promise((resolve) => setTimeout(resolve, 250))

  const decisions = (await journal.list({ sessionID: session.sessionID })).filter((entry) => entry.type === "goal.decision")
  expect(decisions.at(-1)?.data?.decision).toBe("needs_attention")
  expect(calls.value).toBe(5)
})

test("不可恢复验收失败进入 blocked，不会再自动续跑", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: "/tmp/nexum-goal-supervisor-blocked", goalMode: true })
  const goalStore = createInMemoryGoalStore()
  const goal = await goalStore.create({ sessionID: session.sessionID, objective: "完成目标", successCriteria: ["测试通过"] })
  await goalStore.update(goal.goalID, { ...goal, status: "active" })
  const journal = createInMemoryExecutionJournalStore()
  const calls = { value: 0 }
  const loop = createGoalSupervisorLoop({
    sessions,
    journal,
    goalStore,
    calls,
    verify: async () => ({ status: "failed", summary: "验收命令失败", evidence: ["test:failed"], recoverable: false }),
  })

  await expect(loop.run({ sessionID: session.sessionID, executionID: "execution-supervisor-blocked", text: "完成目标" })).resolves.toMatchObject({ status: "failed" })
  const decisions = (await journal.list({ sessionID: session.sessionID })).filter((entry) => entry.type === "goal.decision")
  expect(decisions.at(-1)?.data?.decision).toBe("blocked")
  expect(calls.value).toBe(1)
})

test("目标模式下的普通问答回答后直接收尾，不创建监督续跑", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: "/tmp/nexum-goal-supervisor-question", goalMode: true })
  const goalStore = createInMemoryGoalStore()
  const journal = createInMemoryExecutionJournalStore()
  const calls = { value: 0 }
  const loop = createGoalSupervisorLoop({
    sessions,
    journal,
    goalStore,
    calls,
    verify: async () => ({ status: "incomplete", summary: "普通问答不需要业务验收", recoverable: false }),
  })

  await loop.run({ sessionID: session.sessionID, executionID: "execution-question", text: "服务启动了吗？前端访问地址是多少？" })
  await waitForStatus(sessions, session.sessionID, "completed")
  await new Promise((resolve) => setTimeout(resolve, 150))

  expect(calls.value).toBe(1)
  expect((await journal.list({ sessionID: session.sessionID })).some((entry) => entry.type.startsWith("goal."))).toBe(false)
  await expect(sessions.get(session.sessionID)).resolves.toMatchObject({ status: "completed" })
})

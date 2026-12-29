import { expect, test } from "bun:test"
import type { ModelPort, NexumGoalVerifier, NexumLoopHookPort, NexumOrchestrationPlan } from "../src/index.ts"
import { createNexumCodingLoop, createNexumSessionService } from "../src/index.ts"
import { createInMemoryExecutionJournalStore } from "../../nexum-persistence/src/execution-journal-store.ts"
import { createInMemoryGoalStore } from "../../nexum-persistence/src/goal-store.ts"
import { createInMemoryMessageStore } from "../../nexum-persistence/src/message-store.ts"
import { createInMemorySessionStore } from "../../nexum-persistence/src/session-store.ts"

const plan: NexumOrchestrationPlan = {
  schemaVersion: "1",
  planID: "plan-goal-admission",
  parentExecution: { sessionID: "session-goal-admission", executionID: "execution-goal-admission" },
  strategy: "single",
  worktreePolicy: "isolated",
  state: "proposed",
  tasks: [{
    id: "task-1",
    title: "实现功能",
    description: "实现目标功能",
    dependsOn: [],
    parallelizable: true,
    inputs: [],
    outputs: ["功能"],
    acceptanceCriteria: ["集成测试通过"],
    priority: "high",
  }],
  delegations: [{
    id: "delegation-1",
    name: "实现代理",
    mission: "实现目标功能",
    taskIDs: ["task-1"],
    scope: ["功能"],
    dependsOn: [],
    deliverables: ["功能"],
    acceptanceCriteria: ["功能可验收"],
    state: "queued",
  }],
}

function createLoop(input: {
  readonly sessions: ReturnType<typeof createNexumSessionService>
  readonly journal: ReturnType<typeof createInMemoryExecutionJournalStore>
  readonly goalStore?: ReturnType<typeof createInMemoryGoalStore>
  readonly loopHooks?: NexumLoopHookPort
  readonly goalVerifier?: NexumGoalVerifier
}) {
  const model: ModelPort = {
    async *prompt() {
      yield { type: "completed" }
    },
  }
  return createNexumCodingLoop({
    model,
    tool: { async execute() { return { ok: true, output: "" } } },
    permission: { async evaluate() { return "allow" } },
    sessions: input.sessions,
    events: { async publish() {} },
    messageStore: createInMemoryMessageStore(),
    executionJournal: input.journal,
    ...(input.goalStore ? { goalStore: input.goalStore } : {}),
    ...(input.goalVerifier ? { goalVerifier: input.goalVerifier } : {}),
    ...(input.loopHooks ? { loopHooks: input.loopHooks } : {}),
  })
}

test("admission freezes the exact prompt and criteria provenance only in goal mode", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const goalSession = await sessions.create({ directory: "/tmp/nexum-goal-admission", goalMode: true })
  const normalSession = await sessions.create({ directory: "/tmp/nexum-normal-admission" })
  const journal = createInMemoryExecutionJournalStore()
  const goalStore = createInMemoryGoalStore()
  await goalStore.create({ sessionID: goalSession.sessionID, objective: "旧标题", successCriteria: ["原始条件通过"] })
  const loop = createLoop({
    sessions,
    journal,
    goalStore,
    goalVerifier: { async verify() { return { status: "incomplete", summary: "尚未验收" } } },
    loopHooks: {
      async run(input) {
        return input.phase === "prompt.received" ? { orchestrationPlan: plan } : undefined
      },
    },
  })

  await loop.run({ sessionID: goalSession.sessionID, executionID: "execution-goal-admission", text: "完成目标\n不要改写这段原始目标" })
  await loop.run({ sessionID: normalSession.sessionID, executionID: "execution-normal-admission", text: "普通任务" })

  const goalEntries = await journal.list({ sessionID: goalSession.sessionID })
  expect(goalEntries.filter((entry) => entry.type.startsWith("goal.")).map((entry) => entry.type)).toEqual([
    "goal.started",
    "goal.criteria.frozen",
    "goal.decision",
  ])
  expect(goalEntries.find((entry) => entry.type === "goal.started")?.data).toMatchObject({
    objective: "完成目标\n不要改写这段原始目标",
    promptID: expect.any(String),
  })
  expect(goalEntries.find((entry) => entry.type === "goal.criteria.frozen")?.data?.criteria).toEqual(expect.arrayContaining([
    expect.objectContaining({ text: "原始条件通过", source: "explicit" }),
    expect.objectContaining({ text: "集成测试通过", source: "plan" }),
    expect.objectContaining({ text: "功能可验收", source: "plan" }),
  ]))
  expect((await journal.list({ sessionID: normalSession.sessionID })).some((entry) => entry.type.startsWith("goal."))).toBe(false)
})

test("goal admission reuses an active GoalRun instead of replacing its original objective", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessions.create({ directory: "/tmp/nexum-goal-admission-reuse", goalMode: true })
  const journal = createInMemoryExecutionJournalStore()
  await journal.append({
    sessionID: session.sessionID,
    executionID: "execution-first",
    journalID: "goal-reuse-started",
    type: "goal.started",
    data: { goalRunID: "goal-reuse", sessionID: session.sessionID, promptID: "prompt-first", objective: "原始目标" },
  })
  const loop = createLoop({ sessions, journal })

  await loop.run({ sessionID: session.sessionID, executionID: "execution-second", promptID: "prompt-second", text: "补充说明" })

  const entries = (await journal.list({ sessionID: session.sessionID })).filter((entry) => entry.type === "goal.started")
  expect(entries).toHaveLength(1)
  expect(entries[0]?.data).toMatchObject({ promptID: "prompt-first", objective: "原始目标" })
})

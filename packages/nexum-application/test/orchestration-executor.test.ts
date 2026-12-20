import { expect, test } from "bun:test"
import type {
  NexumOrchestrationPlan,
  NexumSubagentEntry,
  NexumSubagentActivationReceipt,
  NexumSubagentCoordinator,
  NexumSubagentResult,
  NexumSubagentStartInput,
} from "@nexum/core"
import { createNexumOrchestrationExecutor } from "../src/orchestration-executor.ts"

const plan: NexumOrchestrationPlan = {
  schemaVersion: "1",
  planID: "plan-1",
  parentExecution: { sessionID: "session-1", executionID: "execution-1" },
  strategy: "parallel-by-domain",
  worktreePolicy: "isolated",
  state: "proposed",
  tasks: [{
    id: "task-1",
    title: "实现后端",
    description: "实现后端模块",
    dependsOn: [],
    parallelizable: true,
    inputs: ["需求"],
    outputs: ["后端代码"],
    acceptanceCriteria: ["测试通过"],
    priority: "high",
  }],
  delegations: [{
    id: "delegation-1",
    name: "后端 Agent",
    mission: "实现后端模块",
    taskIDs: ["task-1"],
    scope: ["packages/backend"],
    dependsOn: [],
    deliverables: ["后端代码"],
    acceptanceCriteria: ["测试通过"],
    state: "queued",
  }],
}

function createCoordinator(
  calls: NexumSubagentStartInput[],
  collect?: () => Promise<NexumSubagentResult>,
  cancel?: () => Promise<NexumSubagentEntry>,
) {
  const receipt: NexumSubagentActivationReceipt = {
    parentSessionID: "session-1",
    childSessionID: "child-1",
    name: "后端 Agent",
    mode: "one_shot",
    status: "started",
    executionID: "child-execution-1",
    idempotent: false,
  }
  const result: NexumSubagentResult = {
    resultID: "result-1",
    parentSessionID: "session-1",
    childSessionID: "child-1",
    executionID: "child-execution-1",
    status: "completed",
    completedAt: new Date().toISOString(),
    version: 1,
  }
  const collectResult = collect ?? (async () => result)
  const cancelChild = cancel ?? (async (): Promise<NexumSubagentEntry> => ({
    parentSessionID: "session-1",
    childSessionID: "child-1",
    name: "后端 Agent",
    mode: "one_shot",
    status: "cancelled",
    depth: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }))
  return {
    spawn: async (input: NexumSubagentStartInput) => {
      calls.push(input)
      return receipt
    },
    fork: async (input: NexumSubagentStartInput) => {
      calls.push(input)
      return receipt
    },
    collect: collectResult,
    cancel: cancelChild,
  } satisfies Pick<NexumSubagentCoordinator, "spawn" | "fork" | "collect" | "cancel">
}

test("submits a valid plan and starts a root delegation without a model tool call", async () => {
  const calls: NexumSubagentStartInput[] = []
  const executor = createNexumOrchestrationExecutor({ coordinator: createCoordinator(calls) })

  const result = await executor.submit(plan)

  expect(result.planID).toBe("plan-1")
  expect(calls).toHaveLength(1)
  expect(calls[0]).toMatchObject({
    parentSessionID: "session-1",
    executionID: "execution-1",
    name: "后端 Agent",
    idempotencyKey: "plan-1:delegation-1",
  })
  expect(calls[0]?.text).toContain("实现后端模块")
  expect(calls[0]?.text).toContain("packages/backend")
})

test("does not create duplicate children for an idempotent plan submission", async () => {
  const calls: NexumSubagentStartInput[] = []
  const executor = createNexumOrchestrationExecutor({ coordinator: createCoordinator(calls) })

  await executor.submit(plan)
  const repeated = await executor.submit(plan)

  expect(calls).toHaveLength(1)
  expect(repeated.idempotent).toBe(true)
  await expect(executor.submit({ ...plan, delegations: [{ ...plan.delegations[0]!, mission: "另一个任务" }] })).rejects.toMatchObject({ code: "idempotency_conflict" })
})

test("dispatches independent delegations in parallel", async () => {
  const calls: NexumSubagentStartInput[] = []
  const executor = createNexumOrchestrationExecutor({ coordinator: createCoordinator(calls) })
  const parallelPlan: NexumOrchestrationPlan = {
    ...plan,
    planID: "plan-parallel",
    delegations: [
      plan.delegations[0]!,
      { ...plan.delegations[0]!, id: "delegation-2", name: "前端 Agent", mission: "实现前端模块", scope: ["packages/frontend"] },
    ],
  }

  await executor.submit(parallelPlan)

  expect(calls).toHaveLength(2)
  expect(calls.map((call) => call.idempotencyKey)).toEqual(["plan-parallel:delegation-1", "plan-parallel:delegation-2"])
})

test("rejects an invalid plan before creating a child", async () => {
  const calls: NexumSubagentStartInput[] = []
  const executor = createNexumOrchestrationExecutor({ coordinator: createCoordinator(calls) })

  await expect(executor.submit({ ...plan, delegations: [] })).rejects.toMatchObject({ code: "invalid_plan" })
  expect(calls).toHaveLength(0)
})

test("rejects an unauthorized plan before creating a child", async () => {
  const calls: NexumSubagentStartInput[] = []
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator(calls),
    authorize: async () => { throw new Error("denied") },
  })

  await expect(executor.submit(plan)).rejects.toMatchObject({ code: "not_authorized" })
  expect(calls).toHaveLength(0)
})

test("cancels running delegations through the Coordinator", async () => {
  const calls: NexumSubagentStartInput[] = []
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator(calls, () => new Promise<NexumSubagentResult>(() => {})),
  })

  await executor.submit(plan)
  const cancelled = await executor.cancel(plan.planID)

  expect(cancelled.state).toBe("cancelled")
  expect(cancelled.delegations).toMatchObject([{ state: "cancelled", childSessionID: "child-1" }])
})

test("marks the plan failed when a delegation fails", async () => {
  const calls: NexumSubagentStartInput[] = []
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator(calls, async () => ({
      resultID: "result-1",
      parentSessionID: "session-1",
      childSessionID: "child-1",
      executionID: "child-execution-1",
      status: "failed",
      failureCode: "child_failed",
      completedAt: new Date().toISOString(),
      version: 1,
    })),
  })

  await executor.submit(plan)
  await new Promise<void>((resolve) => queueMicrotask(resolve))
  await expect(executor.get(plan.planID)).resolves.toMatchObject({
    state: "failed",
    delegations: [{ state: "failed", failureCode: "child_failed" }],
  })
})

test("keeps capacity overflow queued instead of failing it", async () => {
  const calls: NexumSubagentStartInput[] = []
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator(calls, () => new Promise<NexumSubagentResult>(() => {})),
    maxConcurrentChildren: 1,
  })
  const twoDelegations: NexumOrchestrationPlan = {
    ...plan,
    planID: "plan-capacity",
    delegations: [
      plan.delegations[0]!,
      { ...plan.delegations[0]!, id: "delegation-2", name: "前端 Agent", mission: "实现前端模块", scope: ["packages/frontend"] },
    ],
  }

  const execution = await executor.submit(twoDelegations)

  expect(calls).toHaveLength(1)
  expect(execution.delegations).toMatchObject([
    { id: "delegation-1", state: "running" },
    { id: "delegation-2", state: "queued" },
  ])
})

test("hybrid strategy runs a non-parallelizable delegation alone", async () => {
  const calls: NexumSubagentStartInput[] = []
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator(calls, () => new Promise<NexumSubagentResult>(() => {})),
  })
  const hybridPlan: NexumOrchestrationPlan = {
    ...plan,
    planID: "plan-hybrid",
    strategy: "hybrid",
    tasks: [
      plan.tasks[0]!,
      { ...plan.tasks[0]!, id: "task-2", title: "更新前端", description: "更新前端模块", parallelizable: false },
    ],
    delegations: [
      plan.delegations[0]!,
      { ...plan.delegations[0]!, id: "delegation-2", name: "前端 Agent", mission: "更新前端模块", taskIDs: ["task-2"], scope: ["packages/frontend"] },
    ],
  }

  const execution = await executor.submit(hybridPlan)

  expect(calls).toHaveLength(1)
  expect(calls[0]?.name).toBe("前端 Agent")
  expect(execution.delegations).toMatchObject([
    { id: "delegation-1", state: "queued" },
    { id: "delegation-2", state: "running" },
  ])
})

test("reports cancellation failure without pretending the plan was cancelled", async () => {
  const calls: NexumSubagentStartInput[] = []
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator(
      calls,
      () => new Promise<NexumSubagentResult>(() => {}),
      async () => { throw new Error("cancel broke") },
    ),
  })

  await executor.submit(plan)
  await expect(executor.cancel(plan.planID)).rejects.toMatchObject({ code: "cancel_failed" })
  await expect(executor.get(plan.planID)).resolves.toMatchObject({
    state: "running",
    delegations: [{ state: "running" }],
  })
})

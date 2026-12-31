import { expect, test } from "bun:test"
import type {
  NexumOrchestrationExecution,
  NexumOrchestrationPlan,
  NexumSubagentEntry,
  NexumSubagentActivationReceipt,
  NexumSubagentCoordinator,
  NexumSubagentResult,
  NexumSubagentStartInput,
  NexumOrchestrationWorkerDone,
  RuntimeEvent,
} from "@nexum/core"
import { createNexumOrchestrationExecutor } from "../src/orchestration-executor.ts"
import { createInMemoryExecutionJournalStore } from "@nexum/persistence-memory"
import { createInMemoryOrchestrationStore } from "@nexum/persistence-memory"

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
  workspaceCalls: string[] = [],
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
    integrateWorkspace: async () => {
      workspaceCalls.push("integrate")
      return {
      parentSessionID: "session-1",
      childSessionID: "child-1",
      name: "后端 Agent",
      mode: "one_shot" as const,
      status: "completed" as const,
      depth: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      workspace: {
        workspaceID: "workspace-1",
        path: "/tmp/workspace-1",
        lifecycleStatus: "integrated" as const,
        cleanupStatus: "active" as const,
        reference: "refs/heads/child-1",
      },
      }
    },
    cleanupWorkspace: async () => {
      workspaceCalls.push("cleanup")
      return {
      parentSessionID: "session-1",
      childSessionID: "child-1",
      name: "后端 Agent",
      mode: "one_shot" as const,
      status: "completed" as const,
      depth: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      workspace: {
        workspaceID: "workspace-1",
        path: "/tmp/workspace-1",
        lifecycleStatus: "cleaned" as const,
        cleanupStatus: "cleaned" as const,
        reference: "refs/heads/child-1",
      },
      }
    },
  } satisfies Pick<NexumSubagentCoordinator, "spawn" | "fork" | "collect" | "cancel" | "integrateWorkspace" | "cleanupWorkspace">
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

test("publishes a parent Session task progress event after task state changes", async () => {
  const events: RuntimeEvent[] = []
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator([]),
    events: {
      publish: async (event) => {
        events.push(event)
      },
      nextSequence: () => events.length + 1,
    },
  })

  await executor.submit(plan)

  const progress = events.find((event) => event.type === "orchestration.task.updated" && event.data?.task && (event.data.task as { status?: string }).status === "running")
  expect(progress).toMatchObject({
    sessionID: "session-1",
    type: "orchestration.task.updated",
    data: {
      planID: "plan-1",
      task: { id: "task-1", status: "running" },
      progress: { planID: "plan-1", runningTasks: 1 },
    },
  })
})

test("accepts WorkerDone only for the active dispatch and deduplicates replay", async () => {
  const deferred = Promise.withResolvers<NexumSubagentResult>()
  const journal = createInMemoryExecutionJournalStore()
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator([], () => deferred.promise),
    journal,
  })

  await executor.submit(plan)
  const running = await executor.get(plan.planID)
  const dispatch = running?.delegations[0]?.dispatch
  const workerDone: NexumOrchestrationWorkerDone = {
    planID: plan.planID,
    taskID: dispatch!.taskID,
    delegationID: "delegation-1",
    dispatchID: dispatch!.dispatchID,
    executionID: "child-execution-1",
    executionEpoch: dispatch!.executionEpoch,
    outcome: "succeeded",
    summary: "后端模块测试通过",
    completedAt: new Date().toISOString(),
  }

  await expect(executor.reportWorkerDone(workerDone)).resolves.toMatchObject({
    delegations: [{ state: "completed", dispatchState: "settled" }],
  })
  await expect(executor.reportWorkerDone(workerDone)).resolves.toMatchObject({
    delegations: [{ state: "completed", dispatchState: "settled" }],
  })
  expect((await journal.list({ executionID: "execution-1" })).filter((entry) => entry.type === "orchestration.worker_done")).toHaveLength(1)
})

test("rejects a WorkerDone from a stale dispatch without changing the active delegation", async () => {
  const deferred = Promise.withResolvers<NexumSubagentResult>()
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator([], () => deferred.promise),
  })

  await executor.submit(plan)
  const running = await executor.get(plan.planID)
  const dispatch = running?.delegations[0]?.dispatch
  await expect(executor.reportWorkerDone({
    planID: plan.planID,
    taskID: dispatch!.taskID,
    delegationID: "delegation-1",
    dispatchID: dispatch!.dispatchID + ":stale",
    executionID: "child-execution-1",
    executionEpoch: dispatch!.executionEpoch,
    outcome: "succeeded",
    completedAt: new Date().toISOString(),
  })).rejects.toMatchObject({ code: "stale_dispatch_result" })
  await expect(executor.get(plan.planID)).resolves.toMatchObject({
    state: "waiting_children",
    delegations: [{ state: "running", dispatchState: "running" }],
  })
})

test("does not integrate a workspace when WorkerDone settles", async () => {
  const deferred = Promise.withResolvers<NexumSubagentResult>()
  const calls: NexumSubagentStartInput[] = []
  const workspaceCalls: string[] = []
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator(calls, () => deferred.promise, undefined, workspaceCalls),
  })

  await executor.submit(plan)
  const running = await executor.get(plan.planID)
  const dispatch = running?.delegations[0]?.dispatch
  await executor.reportWorkerDone({
    planID: plan.planID,
    taskID: dispatch!.taskID,
    delegationID: "delegation-1",
    dispatchID: dispatch!.dispatchID,
    executionID: "child-execution-1",
    executionEpoch: dispatch!.executionEpoch,
    outcome: "succeeded",
    completedAt: new Date().toISOString(),
  })

  expect(workspaceCalls).toEqual([])
  expect(calls).toHaveLength(1)
  await expect(executor.get(plan.planID)).resolves.toMatchObject({
    state: "completed",
    delegations: [{ state: "completed" }],
  })
})

test("seeds the local version after the durable claim before scheduling", async () => {
  const calls: NexumSubagentStartInput[] = []
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator(calls),
    store: createInMemoryOrchestrationStore(),
  })

  const result = await executor.submit(plan)

  expect(result.state).toBe("waiting_children")
  expect(result.version).toBeGreaterThan(0)
  expect(calls).toHaveLength(1)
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

test("retries a failed delegation before marking the plan failed", async () => {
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
  for (let attempt = 0; attempt < 200 && (await executor.get(plan.planID))?.state !== "failed"; attempt += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 1))
  }
  await expect(executor.get(plan.planID)).resolves.toMatchObject({
    state: "failed",
    delegations: [{ state: "failed", failureCode: "child_failed" }],
  })
  expect(calls).toHaveLength(3)
  expect(calls.map((call) => call.idempotencyKey)).toEqual([
    "plan-1:delegation-1",
    "plan-1:delegation-1:attempt:2",
    "plan-1:delegation-1:attempt:3",
  ])
})

test("restarts a failed delegation and completes the plan when the retry succeeds", async () => {
  const calls: NexumSubagentStartInput[] = []
  let attempts = 0
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator(calls, async () => {
      attempts += 1
      if (attempts === 1) {
        return {
          resultID: "result-failed",
          parentSessionID: "session-1",
          childSessionID: "child-1",
          executionID: "child-execution-1",
          status: "failed",
          failureCode: "invalid_response",
          completedAt: new Date().toISOString(),
          version: 1,
        }
      }
      return {
        resultID: "result-completed",
        parentSessionID: "session-1",
        childSessionID: "child-1",
        executionID: "child-execution-1",
        status: "completed",
        completedAt: new Date().toISOString(),
        version: 1,
      }
    }),
  })

  await executor.submit(plan)
  for (let attempt = 0; attempt < 200 && (await executor.get(plan.planID))?.state !== "completed"; attempt += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 1))
  }
  await expect(executor.get(plan.planID)).resolves.toMatchObject({
    state: "completed",
    delegations: [{ state: "completed" }],
  })
  expect(calls).toHaveLength(2)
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

test("reports a pending durable orchestration until every child settles", async () => {
  const deferred = Promise.withResolvers<NexumSubagentResult>()
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator([], () => deferred.promise),
  })

  await expect(executor.submit(plan)).resolves.toMatchObject({ state: "waiting_children" })

  await expect(executor.hasPending("session-1")).resolves.toBe(true)
  await executor.cancel(plan.planID)
  await expect(executor.hasPending("session-1")).resolves.toBe(false)
})

test("keeps a real 30-task orchestration behind the completion barrier", async () => {
  const domains = [
    "需求澄清", "领域建模", "权限策略", "数据模型", "事件协议", "HTTP API", "幂等控制", "任务调度", "Worker执行", "Worker取消",
    "Worker恢复", "队列消费", "重试策略", "缓存策略", "搜索索引", "报表查询", "导出流程", "文件存储", "对象权限", "前端路由",
    "表单交互", "列表体验", "错误反馈", "可访问性", "Protocol字段", "SDK生成", "一致性验证", "文档验收", "发布检查", "运行手册",
  ]
  const largePlan: NexumOrchestrationPlan = {
    ...plan,
    planID: "plan-30-real-tasks",
    tasks: domains.map((domain, index) => ({
      id: `task-${index + 1}`,
      title: `完成${domain}`,
      description: `分析并实现${domain}，补齐代码、测试和可复核的验收证据。`,
      dependsOn: index > 0 && index % 5 === 0 ? [`task-${index}`] : [],
      parallelizable: true,
      inputs: [`${domain}现状`, "主任务验收标准"],
      outputs: [`${domain}实现`, `${domain}测试结果`, `${domain}验收证据`],
      acceptanceCriteria: [`${domain}的实现可运行`, `${domain}的测试结果可复核`],
      priority: "high" as const,
    })),
    delegations: domains.map((domain, index) => ({
      id: `delegation-${index + 1}`,
      name: `${domain} Agent`,
      mission: `独立完成${domain}，提交实现结果、测试结果和验收证据。`,
      taskIDs: [`task-${index + 1}`],
      scope: [`packages/${index % 2 === 0 ? "nexum-core" : "nexum-application"}/${domain}`],
      dependsOn: [],
      deliverables: [`${domain}实现`, `${domain}测试结果`, `${domain}验收证据`],
      acceptanceCriteria: [`${domain}实现通过验证`, `${domain}结果可被父任务复核`],
      state: "queued" as const,
    })),
  }
  const calls: NexumSubagentStartInput[] = []
  const pending = new Map<string, PromiseWithResolvers<NexumSubagentResult>>()
  let active = 0
  let maxActive = 0
  const coordinator = {
    spawn: async (input: NexumSubagentStartInput) => {
      calls.push(input)
      const index = calls.length
      const childSessionID = `child-${index}`
      const executionID = `child-execution-${index}`
      pending.set(childSessionID, Promise.withResolvers<NexumSubagentResult>())
      return {
        parentSessionID: "session-1",
        childSessionID,
        name: input.name ?? `worker-${index}`,
        mode: "one_shot" as const,
        status: "started" as const,
        executionID,
        idempotent: false,
      }
    },
    fork: async (input: NexumSubagentStartInput) => coordinator.spawn(input),
    collect: async (input: { readonly childSessionID: string }) => {
      active += 1
      maxActive = Math.max(maxActive, active)
      const result = await pending.get(input.childSessionID)!.promise
      active -= 1
      return result
    },
    cancel: async (childSessionID: string) => ({
      parentSessionID: "session-1",
      childSessionID,
      name: "worker",
      mode: "one_shot" as const,
      status: "cancelled" as const,
      depth: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    integrateWorkspace: async () => ({} as NexumSubagentEntry),
    cleanupWorkspace: async () => ({} as NexumSubagentEntry),
  }
  const executor = createNexumOrchestrationExecutor({ coordinator, maxConcurrentChildren: 8 })

  const execution = await executor.submit(largePlan)

  expect(calls).toHaveLength(8)
  expect(execution.state).toBe("waiting_children")
  expect(execution.delegations.filter((delegation) => delegation.state === "queued")).toHaveLength(22)

  for (let index = 1; index <= 29; index += 1) {
    const childSessionID = `child-${index}`
    await waitForOrchestration(() => pending.has(childSessionID))
    const child = pending.get(childSessionID)!
    child.resolve({
      resultID: `result-${index}`,
      parentSessionID: "session-1",
      childSessionID,
      executionID: `child-execution-${index}`,
      taskID: `task-${index}`,
      dispatchID: `plan-30-real-tasks:delegation-${index}:dispatch:1`,
      executionEpoch: 1,
      status: "completed",
      completedAt: new Date().toISOString(),
      version: 1,
      summary: `${domains[index - 1]}已完成并提交验收证据`,
    })
    await waitForOrchestration(async () => (await executor.get(largePlan.planID))?.delegations.filter((delegation) => delegation.state === "completed").length === index)
  }

  await expect(executor.get(largePlan.planID)).resolves.toMatchObject({ state: "waiting_children" })
  expect((await executor.get(largePlan.planID))?.delegations.filter((delegation) => delegation.state === "completed")).toHaveLength(29)
  expect((await executor.get(largePlan.planID))?.delegations.filter((delegation) => delegation.state === "running")).toHaveLength(1)
  expect(maxActive).toBeLessThanOrEqual(8)

  pending.get("child-30")!.resolve({
    resultID: "result-30",
    parentSessionID: "session-1",
    childSessionID: "child-30",
    executionID: "child-execution-30",
    taskID: "task-30",
    dispatchID: "plan-30-real-tasks:delegation-30:dispatch:1",
    executionEpoch: 1,
    status: "completed",
    completedAt: new Date().toISOString(),
    version: 1,
    summary: "运行手册已完成并提交验收证据",
  })

  await waitForOrchestration(async () => (await executor.get(largePlan.planID))?.state === "completed")
  await expect(executor.hasPending("session-1")).resolves.toBe(false)
})

async function waitForOrchestration(condition: () => boolean | Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await condition()) return
    await new Promise<void>((resolve) => setTimeout(resolve, 1))
  }
  throw new Error("orchestration test condition timed out")
}

test("replays a parent resume message after delivery failure", async () => {
  const deferred = Promise.withResolvers<NexumSubagentResult>()
  const messages: string[] = []
  let failDelivery = true
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator([], () => deferred.promise),
    onParentResumeRequired: async (message) => {
      messages.push(message.messageID)
      if (failDelivery) throw new Error("parent offline")
    },
  })

  await executor.submit(plan)
  deferred.resolve({
    resultID: "result-1",
    parentSessionID: "session-1",
    childSessionID: "child-1",
    executionID: "child-execution-1",
    status: "completed",
    completedAt: new Date().toISOString(),
    version: 1,
  })
  for (let attempt = 0; attempt < 20 && !(await executor.get(plan.planID))?.outbox?.length; attempt += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 1))
  }
  const waiting = await executor.get(plan.planID)
  expect(waiting?.outbox?.[0]?.deliveredAt).toBeUndefined()
  expect(waiting?.outbox?.[0]).toMatchObject({
    deliveryAttempts: 1,
    lastDeliveryError: "parent offline",
  })

  failDelivery = false
  await executor.recover()

  await expect(executor.get(plan.planID)).resolves.toMatchObject({
    outbox: [{ deliveredAt: expect.any(String), deliveryAttempts: 2, lastDeliveryError: undefined }],
  })
  expect(messages).toHaveLength(2)
})

test("keeps a parent resume message pending until the parent accepts continuation", async () => {
  const deferred = Promise.withResolvers<NexumSubagentResult>()
  const messages: string[] = []
  let accepted = false
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator([], () => deferred.promise),
    onParentResumeRequired: async (message) => {
      messages.push(message.messageID)
      return accepted
    },
  })

  await executor.submit(plan)
  deferred.resolve({
    resultID: "result-1",
    parentSessionID: "session-1",
    childSessionID: "child-1",
    executionID: "child-execution-1",
    status: "completed",
    completedAt: new Date().toISOString(),
    version: 1,
  })
  for (let attempt = 0; attempt < 20 && !(await executor.get(plan.planID))?.outbox?.length; attempt += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 1))
  }

  expect((await executor.get(plan.planID))?.outbox?.[0]?.deliveredAt).toBeUndefined()

  accepted = true
  await executor.recover()

  await expect(executor.get(plan.planID)).resolves.toMatchObject({ outbox: [{ deliveredAt: expect.any(String), deliveryAttempts: 2 }] })
  expect(messages).toHaveLength(2)
})

test("does not accept a result from a stale dispatch attempt", async () => {
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator([], async () => ({
      resultID: "stale-result",
      parentSessionID: "session-1",
      childSessionID: "child-1",
      executionID: "old-execution",
      status: "completed",
      completedAt: new Date().toISOString(),
      version: 1,
    })),
  })

  await executor.submit(plan)
  for (let attempt = 0; attempt < 200 && (await executor.get(plan.planID))?.state !== "failed"; attempt += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 1))
  }

  await expect(executor.get(plan.planID)).resolves.toMatchObject({
    state: "failed",
    delegations: [{ state: "failed", failureCode: "stale_dispatch_result", dispatchState: "lost" }],
  })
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
    state: "cancelling",
    delegations: [{ state: "running" }],
  })
})

test("exposes explicit workspace integration and cleanup lifecycle actions", async () => {
  const calls: NexumSubagentStartInput[] = []
  const workspaceCalls: string[] = []
  const executor = createNexumOrchestrationExecutor({ coordinator: createCoordinator(calls, undefined, undefined, workspaceCalls) })

  await executor.submit(plan)
  const integrated = await executor.integrate(plan.planID, "delegation-1")
  const cleaned = await executor.cleanup(plan.planID, "delegation-1")

  expect(workspaceCalls).toEqual(["integrate", "cleanup"])
  expect(integrated.delegations[0]).toMatchObject({ workspaceID: "workspace-1", workspaceStatus: "integrated" })
  expect(cleaned.delegations[0]).toMatchObject({ workspaceID: "workspace-1", workspaceStatus: "cleaned" })
})

test("restores a durable plan and observes an accepted child after executor restart", async () => {
  const journal = createInMemoryExecutionJournalStore()
  const store = createInMemoryOrchestrationStore()
  const firstCalls: NexumSubagentStartInput[] = []
  const first = createNexumOrchestrationExecutor({
    coordinator: createCoordinator(firstCalls, () => new Promise<NexumSubagentResult>(() => {})),
    journal,
    store,
  })

  await first.submit(plan)

  const secondCalls: NexumSubagentStartInput[] = []
  const second = createNexumOrchestrationExecutor({
    coordinator: createCoordinator(secondCalls),
    journal,
    store,
  })
  await second.recover()

  await expect(second.get(plan.planID)).resolves.toMatchObject({
    planID: plan.planID,
    delegations: [{ childSessionID: "child-1" }],
  })
  expect(secondCalls).toHaveLength(0)
  await second.close()
})

test("startup recovery reattaches a live child without waiting for its final result", async () => {
  const store = createInMemoryOrchestrationStore()
  const firstCalls: NexumSubagentStartInput[] = []
  const deferred = Promise.withResolvers<NexumSubagentResult>()
  const first = createNexumOrchestrationExecutor({
    coordinator: createCoordinator(firstCalls, () => deferred.promise),
    store,
  })
  await first.submit(plan)

  const second = createNexumOrchestrationExecutor({
    coordinator: {
      ...createCoordinator([], () => deferred.promise),
      get: async () => ({
        parentSessionID: "session-1",
        childSessionID: "child-1",
        executionID: "child-execution-1",
        status: "running",
        name: "后端 Agent",
        mode: "one_shot",
        depth: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as NexumSubagentEntry),
    },
    store,
  })

  const recovered = await Promise.race([
    second.recover(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("startup recovery blocked on child settlement")), 100)),
  ])

  expect(recovered).toHaveLength(1)
  await expect(second.get(plan.planID)).resolves.toMatchObject({
    state: "waiting_children",
    delegations: [{ childSessionID: "child-1", state: "running" }],
  })
})

test("retries a running delegation without a child receipt using the same idempotency key", async () => {
  const store = createInMemoryOrchestrationStore()
  const execution: NexumOrchestrationExecution = {
    planID: plan.planID,
    parentExecution: plan.parentExecution,
    strategy: plan.strategy,
    state: "running",
    plan,
    delegations: [{ id: "delegation-1", state: "running", idempotencyKey: "plan-1:delegation-1" }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  await store.claim({ planID: plan.planID, fingerprint: JSON.stringify(plan), execution })
  const calls: NexumSubagentStartInput[] = []
  const executor = createNexumOrchestrationExecutor({ coordinator: createCoordinator(calls), store })

  await executor.recover()

  expect(calls).toHaveLength(1)
  expect(calls[0]?.idempotencyKey).toBe("plan-1:delegation-1")
})

test("ignores a late child result after the parent plan was cancelled", async () => {
  const deferred = Promise.withResolvers<NexumSubagentResult>()
  const calls: NexumSubagentStartInput[] = []
  const executor = createNexumOrchestrationExecutor({
    coordinator: createCoordinator(calls, () => deferred.promise),
  })

  await executor.submit(plan)
  await executor.cancel(plan.planID)
  deferred.resolve({
    resultID: "late-result",
    parentSessionID: "session-1",
    childSessionID: "child-1",
    executionID: "child-execution-1",
    status: "completed",
    completedAt: new Date().toISOString(),
    version: 1,
  })
  await new Promise<void>((resolve) => queueMicrotask(resolve))

  await expect(executor.get(plan.planID)).resolves.toMatchObject({
    state: "cancelled",
    delegations: [{ state: "cancelled" }],
  })
})

test("restores workspace lifecycle state from the durable execution snapshot", async () => {
  const store = createInMemoryOrchestrationStore()
  const calls: NexumSubagentStartInput[] = []
  const first = createNexumOrchestrationExecutor({ coordinator: createCoordinator(calls), store })
  await first.submit(plan)
  await first.integrate(plan.planID, "delegation-1")

  const second = createNexumOrchestrationExecutor({ coordinator: createCoordinator([]), store })
  await expect(second.get(plan.planID)).resolves.toMatchObject({
    delegations: [{ workspaceID: "workspace-1", workspaceStatus: "integrated", workspaceReference: "refs/heads/child-1" }],
  })
})

test("removes a Session's orchestration snapshot and journal without reviving it", async () => {
  const store = createInMemoryOrchestrationStore()
  const journal = createInMemoryExecutionJournalStore()
  const executor = createNexumOrchestrationExecutor({ coordinator: createCoordinator([]), store, journal })
  await executor.submit(plan)
  await executor.deleteSession("session-1")

  await expect(store.list()).resolves.toHaveLength(0)
  await expect(journal.list({ sessionID: "session-1" })).resolves.toHaveLength(0)
  await expect(executor.get(plan.planID)).resolves.toBeUndefined()
})

test("single-flights concurrent recovery calls per executor", async () => {
  const store = createInMemoryOrchestrationStore()
  const execution: NexumOrchestrationExecution = {
    planID: plan.planID,
    parentExecution: plan.parentExecution,
    strategy: plan.strategy,
    state: "validated",
    plan,
    delegations: [{ id: "delegation-1", state: "queued", idempotencyKey: "plan-1:delegation-1" }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  await store.claim({ planID: plan.planID, fingerprint: JSON.stringify(plan), execution })
  const calls: NexumSubagentStartInput[] = []
  const executor = createNexumOrchestrationExecutor({ coordinator: createCoordinator(calls), store })

  await Promise.all([executor.recover(), executor.recover()])

  expect(calls).toHaveLength(1)
})

test("recovery sweep retries only an expired lost dispatch with a new epoch", async () => {
  const store = createInMemoryOrchestrationStore()
  const execution: NexumOrchestrationExecution = {
    planID: plan.planID,
    parentExecution: plan.parentExecution,
    strategy: plan.strategy,
    state: "waiting_children",
    plan,
    delegations: [{
      id: "delegation-1",
      state: "running",
      idempotencyKey: "plan-1:delegation-1",
      childSessionID: "missing-child",
      executionID: "old-execution",
      dispatch: {
        taskID: "task-1",
        delegationID: "delegation-1",
        dispatchID: "plan-1:delegation-1:dispatch:1",
        attempt: 1,
        executionEpoch: 1,
        startedAt: new Date(Date.now() - 10_000).toISOString(),
        lastObservedAt: new Date(Date.now() - 10_000).toISOString(),
      },
      dispatchState: "running",
    }],
    createdAt: new Date(Date.now() - 10_000).toISOString(),
    updatedAt: new Date(Date.now() - 10_000).toISOString(),
  }
  await store.claim({ planID: plan.planID, fingerprint: JSON.stringify(plan), execution })
  const calls: NexumSubagentStartInput[] = []
  const coordinator = {
    ...createCoordinator(calls),
    get: async () => undefined,
  }
  const executor = createNexumOrchestrationExecutor({
    coordinator,
    store,
    dispatchLeaseMs: 1_000,
    maxDispatchAttempts: 3,
  })

  await executor.sweep()

  expect(calls).toHaveLength(1)
  expect(calls[0]).toMatchObject({
    dispatchID: "plan-1:delegation-1:dispatch:2",
    executionEpoch: 2,
  })
  await expect(executor.get(plan.planID)).resolves.toMatchObject({
    state: "waiting_children",
    delegations: [{ dispatch: { attempt: 2, executionEpoch: 2 } }],
  })
})

test("recovery sweep does not duplicate a live child", async () => {
  const store = createInMemoryOrchestrationStore()
  const execution: NexumOrchestrationExecution = {
    planID: plan.planID,
    parentExecution: plan.parentExecution,
    strategy: plan.strategy,
    state: "waiting_children",
    plan,
    delegations: [{
      id: "delegation-1",
      state: "running",
      idempotencyKey: "plan-1:delegation-1",
      childSessionID: "live-child",
      executionID: "live-execution",
      dispatch: {
        taskID: "task-1",
        delegationID: "delegation-1",
        dispatchID: "plan-1:delegation-1:dispatch:1",
        attempt: 1,
        executionEpoch: 1,
        startedAt: new Date(Date.now() - 10_000).toISOString(),
        lastObservedAt: new Date(Date.now() - 10_000).toISOString(),
      },
      dispatchState: "running",
    }],
    createdAt: new Date(Date.now() - 10_000).toISOString(),
    updatedAt: new Date(Date.now() - 10_000).toISOString(),
  }
  await store.claim({ planID: plan.planID, fingerprint: JSON.stringify(plan), execution })
  const calls: NexumSubagentStartInput[] = []
  const deferred = Promise.withResolvers<NexumSubagentResult>()
  const executor = createNexumOrchestrationExecutor({
    coordinator: {
      ...createCoordinator(calls, () => deferred.promise),
      get: async () => ({
        parentSessionID: "session-1",
        childSessionID: "live-child",
        executionID: "live-execution",
        status: "running",
        name: "后端 Agent",
        mode: "one_shot",
        depth: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as NexumSubagentEntry),
    },
    store,
    dispatchLeaseMs: 1_000,
  })

  await executor.sweep()

  expect(calls).toHaveLength(0)
  await expect(executor.get(plan.planID)).resolves.toMatchObject({
    delegations: [{ childSessionID: "live-child", state: "running" }],
  })
})

test("recovery sweep makes exhausted dispatch attempts terminal", async () => {
  const store = createInMemoryOrchestrationStore()
  const execution: NexumOrchestrationExecution = {
    planID: plan.planID,
    parentExecution: plan.parentExecution,
    strategy: plan.strategy,
    state: "waiting_children",
    plan,
    delegations: [{
      id: "delegation-1",
      state: "running",
      idempotencyKey: "plan-1:delegation-1",
      childSessionID: "missing-child",
      executionID: "old-execution",
      dispatch: {
        taskID: "task-1",
        delegationID: "delegation-1",
        dispatchID: "plan-1:delegation-1:dispatch:3",
        attempt: 3,
        executionEpoch: 3,
        startedAt: new Date(Date.now() - 10_000).toISOString(),
        lastObservedAt: new Date(Date.now() - 10_000).toISOString(),
      },
      dispatchState: "running",
    }],
    createdAt: new Date(Date.now() - 10_000).toISOString(),
    updatedAt: new Date(Date.now() - 10_000).toISOString(),
  }
  await store.claim({ planID: plan.planID, fingerprint: JSON.stringify(plan), execution })
  const calls: NexumSubagentStartInput[] = []
  const executor = createNexumOrchestrationExecutor({
    coordinator: {
      ...createCoordinator(calls),
      get: async () => undefined,
    },
    store,
    dispatchLeaseMs: 1_000,
    maxDispatchAttempts: 3,
  })

  await executor.sweep()

  expect(calls).toHaveLength(0)
  await expect(executor.get(plan.planID)).resolves.toMatchObject({
    state: "failed",
    delegations: [{ state: "failed", failureCode: "recovery_exhausted" }],
  })
})

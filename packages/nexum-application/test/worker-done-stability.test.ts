import { expect, test } from "bun:test"
import type {
  NexumOrchestrationPlan,
  NexumSubagentCoordinator,
  NexumSubagentEntry,
  NexumSubagentResult,
  NexumSubagentStartInput,
} from "@nexum/core"
import { createNexumOrchestrationExecutor } from "../src/orchestration-executor.ts"
import { createInMemoryExecutionJournalStore } from "@nexum/persistence-memory"

test("settles thirty independent workers across ten complete rounds", async () => {
  const rounds = Array.from({ length: 10 }, (_, index) => index + 1)
  const evidence = await Promise.all(rounds.map((round) => runStabilityRound(round)))

  expect(evidence).toHaveLength(10)
  expect(evidence.every((round) => round.completedTasks === 30)).toBe(true)
  expect(evidence.every((round) => round.workerDoneFacts === 30)).toBe(true)
  expect(evidence.every((round) => round.resumeDeliveries === 30)).toBe(true)
  expect(evidence.every((round) => round.outboxPending === 0)).toBe(true)
  expect(evidence.every((round) => round.maxActiveChildren <= 8)).toBe(true)
  expect(evidence.every((round) => round.duplicateTaskIDs === 0)).toBe(true)
})

async function runStabilityRound(round: number) {
  const plan = createStabilityPlan(round)
  const calls: NexumSubagentStartInput[] = []
  const journal = createInMemoryExecutionJournalStore()
  let activeChildren = 0
  let maxActiveChildren = 0
  let resumeDeliveries = 0
  const coordinator: Pick<NexumSubagentCoordinator, "spawn" | "fork" | "cancel" | "collect" | "integrateWorkspace" | "cleanupWorkspace"> = {
    spawn: async (input) => createReceipt(input, calls),
    fork: async (input) => createReceipt(input, calls),
    collect: async ({ childSessionID }) => {
      activeChildren += 1
      maxActiveChildren = Math.max(maxActiveChildren, activeChildren)
      await Bun.sleep(1)
      activeChildren -= 1
      const index = Number(childSessionID.slice("child-".length))
      return createResult(plan.planID, index)
    },
    cancel: async (childSessionID) => createEntry(childSessionID, "cancelled"),
    integrateWorkspace: async () => createEntry("workspace", "completed"),
    cleanupWorkspace: async () => createEntry("workspace", "completed"),
  }
  const executor = createNexumOrchestrationExecutor({
    coordinator,
    journal,
    maxConcurrentChildren: 8,
    onParentResumeRequired: async () => { resumeDeliveries += 1 },
  })

  try {
    await executor.submit(plan)
    await waitForCompleted(executor, plan.planID)
    const execution = await executor.get(plan.planID)
    const facts = await journal.list({ executionID: plan.parentExecution.executionID })
    const taskIDs = execution?.delegations.flatMap((delegation) => delegation.dispatch?.taskID ? [delegation.dispatch.taskID] : []) ?? []
    return {
      completedTasks: execution?.delegations.filter((delegation) => delegation.state === "completed").length ?? 0,
      workerDoneFacts: facts.filter((fact) => fact.type === "orchestration.worker_done").length,
      resumeDeliveries,
      outboxPending: execution?.outbox?.filter((message) => !message.deliveredAt).length ?? 0,
      maxActiveChildren,
      duplicateTaskIDs: taskIDs.length - new Set(taskIDs).size,
    }
  } finally {
    await executor.close()
  }
}

function createStabilityPlan(round: number): NexumOrchestrationPlan {
  const tasks = Array.from({ length: 30 }, (_, index) => ({
    id: `stability-${round}-task-${index + 1}`,
    title: `稳定性任务 ${index + 1}`,
    description: "执行独立的可验收文本工作并返回结算事实。",
    dependsOn: [],
    parallelizable: true,
    inputs: ["稳定性测试需求"],
    outputs: [`任务 ${index + 1} 结果`],
    acceptanceCriteria: [`任务 ${index + 1} 已完成并可复核`],
    priority: "high" as const,
  }))
  return {
    schemaVersion: "1",
    planID: `stability-round-${round}`,
    parentExecution: { sessionID: `stability-session-${round}`, executionID: `stability-execution-${round}` },
    strategy: "parallel-by-domain",
    worktreePolicy: "isolated",
    state: "proposed",
    tasks,
    delegations: tasks.map((task, index) => ({
      id: `stability-${round}-delegation-${index + 1}`,
      name: `稳定性 Worker ${index + 1}`,
      mission: "完成一个独立的可验收文本任务。",
      taskIDs: [task.id],
      scope: ["test/stability"],
      dependsOn: [],
      deliverables: [`任务 ${index + 1} 结果`],
      acceptanceCriteria: [`任务 ${index + 1} 已完成并可复核`],
      state: "queued" as const,
    })),
  }
}

function createReceipt(input: NexumSubagentStartInput, calls: NexumSubagentStartInput[]) {
  calls.push(input)
  const index = calls.length
  return Promise.resolve({
    parentSessionID: input.parentSessionID,
    childSessionID: `child-${index}`,
    name: input.name ?? `worker-${index}`,
    mode: "one_shot" as const,
    status: "started" as const,
    executionID: `child-execution-${index}`,
    idempotent: false,
  })
}

function createResult(planID: string, index: number): NexumSubagentResult {
  return {
    resultID: `${planID}:result:${index}`,
    parentSessionID: planID,
    childSessionID: `child-${index}`,
    executionID: `child-execution-${index}`,
    taskID: `${planID.replace("stability-round-", "stability-")}-task-${index}`,
    dispatchID: `${planID}:${planID.replace("stability-round-", "stability-")}-delegation-${index}:dispatch:1`,
    executionEpoch: 1,
    status: "completed",
    completedAt: new Date().toISOString(),
    version: 1,
  }
}

function createEntry(childSessionID: string, status: "completed" | "cancelled"): NexumSubagentEntry {
  return {
    parentSessionID: "stability-parent",
    childSessionID,
    name: "stability-worker",
    mode: "one_shot",
    status,
    depth: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

async function waitForCompleted(executor: ReturnType<typeof createNexumOrchestrationExecutor>, planID: string): Promise<void> {
  for (let attempt = 0; attempt < 2_000; attempt += 1) {
    if ((await executor.get(planID))?.state === "completed") return
    await Bun.sleep(1)
  }
  throw new Error(`stability round did not complete: ${planID}`)
}

import { expect, test } from "bun:test"
import type { NexumOrchestrationExecution } from "@nexum/core"
import { toNexumTaskProgress } from "@nexum/application"

const execution: NexumOrchestrationExecution = {
  planID: "plan-1",
  parentExecution: { sessionID: "session-1", executionID: "execution-1" },
  strategy: "parallel-by-domain",
  state: "waiting_children",
  plan: {
    schemaVersion: "1",
    planID: "plan-1",
    parentExecution: { sessionID: "session-1", executionID: "execution-1" },
    strategy: "parallel-by-domain",
    worktreePolicy: "isolated",
    state: "running",
    tasks: [
      { id: "task-1", title: "分析需求", description: "", dependsOn: [], parallelizable: true, inputs: [], outputs: [], acceptanceCriteria: [], priority: "high" },
      { id: "task-2", title: "实现模块", description: "", dependsOn: ["task-1"], parallelizable: false, inputs: [], outputs: [], acceptanceCriteria: [], priority: "medium" },
      { id: "task-3", title: "编写测试", description: "", dependsOn: ["task-2"], parallelizable: false, inputs: [], outputs: [], acceptanceCriteria: [], priority: "low" },
    ],
    delegations: [
      { id: "delegation-1", name: "分析 Agent", mission: "", taskIDs: ["task-1"], scope: [], dependsOn: [], deliverables: [], acceptanceCriteria: [], state: "running" },
      { id: "delegation-2", name: "重复分析 Agent", mission: "", taskIDs: ["task-1"], scope: [], dependsOn: [], deliverables: [], acceptanceCriteria: [], state: "completed" },
      { id: "delegation-3", name: "实现 Agent", mission: "", taskIDs: ["task-2"], scope: [], dependsOn: [], deliverables: [], acceptanceCriteria: [], state: "queued" },
      { id: "delegation-4", name: "测试 Agent", mission: "", taskIDs: ["task-3"], scope: [], dependsOn: [], deliverables: [], acceptanceCriteria: [], state: "failed" },
    ],
  },
  delegations: [
    { id: "delegation-1", state: "running", idempotencyKey: "d1", dispatch: { taskID: "task-1", delegationID: "delegation-1", dispatchID: "dispatch-1", attempt: 1, executionEpoch: 1 } },
    { id: "delegation-2", state: "completed", idempotencyKey: "d2", dispatch: { taskID: "task-1", delegationID: "delegation-2", dispatchID: "dispatch-2", attempt: 1, executionEpoch: 1 } },
    { id: "delegation-3", state: "queued", idempotencyKey: "d3" },
    { id: "delegation-4", state: "failed", idempotencyKey: "d4", failureCode: "test_failed" },
  ],
  createdAt: "2026-12-31T00:00:00.000Z",
  updatedAt: "2026-12-31T00:01:00.000Z",
}

test("按任务 ID 聚合 delegation 状态并只计算一次完成任务", () => {
  const progress = toNexumTaskProgress(execution)

  expect(progress.planID).toBe("plan-1")
  expect(progress.totalTasks).toBe(3)
  expect(progress.completedTasks).toBe(0)
  expect(progress.runningTasks).toBe(1)
  expect(progress.failedTasks).toBe(1)
  expect(progress.queuedTasks).toBe(1)
  expect(progress.tasks).toEqual([
    expect.objectContaining({ id: "task-1", status: "running" }),
    expect.objectContaining({ id: "task-2", status: "queued" }),
    expect.objectContaining({ id: "task-3", status: "failed", failureCode: "test_failed" }),
  ])
})

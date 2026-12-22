import { expect, test } from "bun:test"
import { validateNexumOrchestrationPlan, validateNexumWorkerDone } from "../src/index.ts"

const plan = {
  schemaVersion: "1" as const,
  planID: "plan-1",
  parentExecution: {
    sessionID: "session-1",
    executionID: "execution-1",
  },
  strategy: "parallel-by-domain" as const,
  worktreePolicy: "isolated" as const,
  state: "proposed" as const,
  tasks: [{
    id: "task-1",
    title: "实现核心模块",
    description: "实现核心模块",
    dependsOn: [],
    parallelizable: true,
    inputs: ["需求"],
    outputs: ["模块"],
    acceptanceCriteria: ["测试通过"],
    priority: "high" as const,
  }],
  delegations: [{
    id: "delegation-1",
    name: "核心模块 Agent",
    mission: "实现核心模块",
    taskIDs: ["task-1"],
    scope: ["packages/core"],
    dependsOn: [],
    deliverables: ["代码"],
    acceptanceCriteria: ["测试通过"],
    state: "queued" as const,
  }],
}

test("accepts a typed orchestration plan with stable execution identity", () => {
  expect(validateNexumOrchestrationPlan(plan)).toEqual(plan)
})

test("accepts a WorkerDone report with stable dispatch identity", () => {
  expect(validateNexumWorkerDone({
    planID: "plan-1",
    taskID: "task-1",
    delegationID: "delegation-1",
    dispatchID: "dispatch-1",
    executionID: "child-execution-1",
    executionEpoch: 1,
    outcome: "succeeded",
    summary: "测试通过",
    completedAt: new Date().toISOString(),
  })).toMatchObject({
    taskID: "task-1",
    dispatchID: "dispatch-1",
    outcome: "succeeded",
  })
})

test("rejects an invalid WorkerDone outcome", () => {
  expect(() => validateNexumWorkerDone({
    planID: "plan-1",
    taskID: "task-1",
    delegationID: "delegation-1",
    dispatchID: "dispatch-1",
    executionID: "child-execution-1",
    executionEpoch: 1,
    outcome: "unknown",
    completedAt: new Date().toISOString(),
  })).toThrow("outcome")
})

test("rejects unsupported strategy", () => {
  expect(() => validateNexumOrchestrationPlan({ ...plan, strategy: "unknown" })).toThrow("strategy")
})

test("rejects unsupported protocol fields", () => {
  expect(() => validateNexumOrchestrationPlan({ ...plan, schemaVersion: "2" })).toThrow("schemaVersion")
  expect(() => validateNexumOrchestrationPlan({ ...plan, worktreePolicy: "shared" })).toThrow("worktreePolicy")
  expect(() => validateNexumOrchestrationPlan({ ...plan, state: "unknown" })).toThrow("state")
  expect(() => validateNexumOrchestrationPlan({
    ...plan,
    parentExecution: { sessionID: "session-1" },
  })).toThrow("parentExecution.executionID")
})

test("rejects oversized plans at the protocol boundary", () => {
  expect(() => validateNexumOrchestrationPlan({
    ...plan,
    tasks: Array.from({ length: 31 }, (_, index) => ({ ...plan.tasks[0], id: `task-${index}` })),
  })).toThrow("exceed the limit")
  expect(() => validateNexumOrchestrationPlan({
    ...plan,
    tasks: [{ ...plan.tasks[0], description: "x".repeat(4_001) }],
  })).toThrow("task.description")
})

test("accepts exactly thirty actionable tasks and delegations", () => {
  const tasks = Array.from({ length: 30 }, (_, index) => ({
    ...plan.tasks[0],
    id: `task-${index + 1}`,
    title: `跨包实现任务 ${index + 1}`,
    description: `完成第 ${index + 1} 个跨包实现、测试与验收闭环`,
  }))
  const delegations = tasks.map((task, index) => ({
    ...plan.delegations[0],
    id: `delegation-${index + 1}`,
    name: `领域子代理 ${index + 1}`,
    mission: `独立完成第 ${index + 1} 个领域的实现与验证`,
    taskIDs: [task.id],
    scope: [`packages/domain-${index + 1}`],
    deliverables: [`领域 ${index + 1} 的代码与测试`],
    acceptanceCriteria: [`领域 ${index + 1} 的测试和类型检查通过`],
  }))

  expect(validateNexumOrchestrationPlan({ ...plan, tasks, delegations })).toMatchObject({
    tasks: { length: 30 },
    delegations: { length: 30 },
  })
})

test("rejects a decomposed plan without actionable deliverables", () => {
  expect(() => validateNexumOrchestrationPlan({
    ...plan,
    tasks: Array.from({ length: 30 }, (_, index) => ({
      ...plan.tasks[0],
      id: `task-${index + 1}`,
      outputs: index === 0 ? [] : [`输出-${index + 1}`],
    })),
    delegations: Array.from({ length: 30 }, (_, index) => ({
      ...plan.delegations[0],
      id: `delegation-${index + 1}`,
      taskIDs: [`task-${index + 1}`],
      scope: [`packages/domain-${index + 1}`],
      deliverables: [`交付物-${index + 1}`],
      acceptanceCriteria: [`验收-${index + 1}`],
    })),
  })).toThrow("task outputs")
  expect(() => validateNexumOrchestrationPlan({
    ...plan,
    tasks: Array.from({ length: 30 }, (_, index) => ({
      ...plan.tasks[0],
      id: `task-${index + 1}`,
      outputs: [`输出-${index + 1}`],
    })),
    delegations: Array.from({ length: 30 }, (_, index) => ({
      ...plan.delegations[0],
      id: `delegation-${index + 1}`,
      taskIDs: [`task-${index + 1}`],
      scope: [`packages/domain-${index + 1}`],
      deliverables: index === 0 ? [] : [`交付物-${index + 1}`],
      acceptanceCriteria: [`验收-${index + 1}`],
    })),
  })).toThrow("delegation scope, deliverables and acceptance criteria")
})

test("rejects a thirty-task plan with an uncovered task", () => {
  const tasks = Array.from({ length: 30 }, (_, index) => ({
    ...plan.tasks[0],
    id: `task-${index + 1}`,
    title: `跨包实现任务 ${index + 1}`,
    description: `完成第 ${index + 1} 个跨包实现、测试与验收闭环`,
  }))
  const delegations = tasks.slice(0, 29).map((task, index) => ({
    ...plan.delegations[0],
    id: `delegation-${index + 1}`,
    name: `领域子代理 ${index + 1}`,
    mission: `独立完成第 ${index + 1} 个领域的实现与验证`,
    taskIDs: [task.id],
    scope: [`packages/domain-${index + 1}`],
    deliverables: [`领域 ${index + 1} 的代码与测试`],
    acceptanceCriteria: [`领域 ${index + 1} 的测试和类型检查通过`],
  }))

  expect(() => validateNexumOrchestrationPlan({ ...plan, tasks, delegations })).toThrow("uncovered tasks")
})

test("rejects an invalid parent execution identity", () => {
  expect(() => validateNexumOrchestrationPlan({
    ...plan,
    parentExecution: { sessionID: "", executionID: "execution-1" },
  })).toThrow("parentExecution.sessionID")
})

test("rejects duplicate task and delegation IDs", () => {
  expect(() => validateNexumOrchestrationPlan({
    ...plan,
    tasks: [plan.tasks[0], { ...plan.tasks[0] }],
  })).toThrow("task id")
  expect(() => validateNexumOrchestrationPlan({
    ...plan,
    delegations: [plan.delegations[0], { ...plan.delegations[0] }],
  })).toThrow("delegation id")
})

test("rejects empty delegations and dangling dependencies", () => {
  expect(() => validateNexumOrchestrationPlan({
    ...plan,
    delegations: [{ ...plan.delegations[0], taskIDs: [] }],
  })).toThrow("delegation")
  expect(() => validateNexumOrchestrationPlan({
    ...plan,
    delegations: [{ ...plan.delegations[0], dependsOn: ["missing-delegation"] }],
  })).toThrow("delegation dependency")
})

test("rejects cyclic task and delegation dependencies", () => {
  expect(() => validateNexumOrchestrationPlan({
    ...plan,
    tasks: [
      { ...plan.tasks[0], dependsOn: ["task-2"] },
      { ...plan.tasks[0], id: "task-2", dependsOn: ["task-1"] },
    ],
  })).toThrow("task dependency cycle")
  expect(() => validateNexumOrchestrationPlan({
    ...plan,
    delegations: [
      { ...plan.delegations[0], dependsOn: ["delegation-2"] },
      { ...plan.delegations[0], id: "delegation-2", dependsOn: ["delegation-1"] },
    ],
  })).toThrow("delegation dependency cycle")
})

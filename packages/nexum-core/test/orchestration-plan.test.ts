import { expect, test } from "bun:test"
import { validateNexumOrchestrationPlan } from "../src/index.ts"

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
    tasks: Array.from({ length: 25 }, (_, index) => ({ ...plan.tasks[0], id: `task-${index}` })),
  })).toThrow("exceed the limit")
  expect(() => validateNexumOrchestrationPlan({
    ...plan,
    tasks: [{ ...plan.tasks[0], description: "x".repeat(4_001) }],
  })).toThrow("task.description")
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

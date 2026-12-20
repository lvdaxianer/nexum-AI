import { expect, test } from "bun:test"
import { createNexumAgentTaskGraph, NexumAgentTaskGraphError } from "../src/agent-task-graph.ts"

const createdAt = "2026-12-20T00:00:00.000Z"

function task(id: string, dependencyTaskIDs: readonly string[] = [], strategy: "single" | "race" | "ensemble" = "single") {
  return {
    id,
    description: id,
    input: id,
    role: "coder" as const,
    requirements: { requiredCapabilities: ["text"] as const },
    dependencyTaskIDs,
    strategy,
    createdAt,
  }
}

test("依赖未完成时下游保持 pending，全部完成后才进入 ready", () => {
  const graph = createNexumAgentTaskGraph()
  graph.addTask(task("task-a"))
  graph.addTask(task("task-b", ["task-a"]))

  expect(graph.promoteReady().map((item) => item.id)).toEqual(["task-a"])
  expect(graph.getTask("task-b")?.status).toBe("pending")

  graph.transitionTask("task-a", "running")
  graph.transitionTask("task-a", "completed")
  expect(graph.promoteReady().map((item) => item.id)).toEqual(["task-b"])
  expect(graph.getTask("task-b")?.status).toBe("ready")
})

test("失败的上游会阻塞下游，循环依赖在注册时被拒绝", () => {
  const graph = createNexumAgentTaskGraph()
  graph.addTask(task("task-a"))
  graph.addTask(task("task-b", ["task-a"]))
  graph.promoteReady()
  graph.transitionTask("task-a", "running")
  graph.transitionTask("task-a", "failed")

  expect(graph.promoteReady().map((item) => item.id)).toEqual(["task-b"])
  expect(graph.getTask("task-b")?.status).toBe("blocked")

  const cyclic = createNexumAgentTaskGraph()
  expect(() => cyclic.addTasks([task("task-a", ["task-b"]), task("task-b", ["task-a"])]))
    .toThrow(NexumAgentTaskGraphError)
})

test("状态机拒绝跳过 ready 和重复覆盖终态", () => {
  const graph = createNexumAgentTaskGraph()
  graph.addTask(task("task-a"))

  expect(() => graph.transitionTask("task-a", "running")).toThrow(NexumAgentTaskGraphError)
  graph.promoteReady()
  graph.transitionTask("task-a", "running")
  graph.transitionTask("task-a", "completed")
  expect(() => graph.transitionTask("task-a", "failed")).toThrow(NexumAgentTaskGraphError)
})

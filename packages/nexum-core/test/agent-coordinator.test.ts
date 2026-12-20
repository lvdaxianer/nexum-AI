import { expect, test } from "bun:test"
import {
  createNexumAgentCoordinator,
  NexumAgentCoordinatorError,
} from "../src/agent-coordinator.ts"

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

test("成功结算先保存 Artifact，再推进下游并写入 dependency-ready Inbox", async () => {
  const coordinator = createNexumAgentCoordinator()
  coordinator.addTask(task("task-a"))
  coordinator.addTask(task("task-b", ["task-a"]))
  const [dispatch] = await coordinator.dispatch("task-a", ["codex"])
  expect(dispatch?.status).toBe("running")

  const result = await coordinator.settleDispatch({
    dispatchID: dispatch!.id,
    attempt: 1,
    status: "completed",
    artifacts: [{
      id: "artifact-a",
      taskID: "task-a",
      dispatchID: dispatch!.id,
      kind: "text",
      mediaType: "text/markdown",
      contentRef: "artifact://a",
      createdAt,
    }],
    summary: "A done",
  })

  expect(result.accepted).toBe(true)
  expect(result.artifacts.map((item) => item.id)).toEqual(["artifact-a"])
  expect(result.parentSummary).toEqual({
    taskID: "task-a",
    dispatchID: dispatch!.id,
    status: "completed",
    artifactIDs: ["artifact-a"],
  })
  expect(coordinator.getTask("task-b")?.status).toBe("ready")
  expect((await coordinator.inbox.read("task-b")).map((item) => item.type)).toEqual(["dependency-ready"])
})

test("重复结算和过期 attempt 不会覆盖既有终态", async () => {
  const coordinator = createNexumAgentCoordinator()
  coordinator.addTask(task("task-a"))
  const [dispatch] = await coordinator.dispatch("task-a", ["codex"])
  await coordinator.settleDispatch({ dispatchID: dispatch!.id, attempt: 1, status: "failed", failureCode: "upstream_failed" })
  const duplicate = await coordinator.settleDispatch({ dispatchID: dispatch!.id, attempt: 1, status: "completed" })
  expect(duplicate.accepted).toBe(false)
  expect(coordinator.getDispatch(dispatch!.id)?.status).toBe("failed")

  const second = await coordinator.dispatch("task-a", ["codex"], { retry: true })
  expect(second).toHaveLength(1)
  await expect(coordinator.settleDispatch({ dispatchID: second[0]!.id, attempt: 1, status: "completed" })).rejects.toThrow(NexumAgentCoordinatorError)
})

test("默认 single 只创建一个 Dispatch，race 为候选分别创建 Dispatch 并以首个成功者结算", async () => {
  const coordinator = createNexumAgentCoordinator()
  coordinator.addTask(task("single"))
  expect(await coordinator.dispatch("single", ["codex", "claude"])).toHaveLength(1)

  coordinator.addTask(task("race", [], "race"))
  const dispatches = await coordinator.dispatch("race", ["codex", "claude"])
  expect(dispatches).toHaveLength(2)
  await coordinator.settleDispatch({ dispatchID: dispatches[0]!.id, attempt: 1, status: "completed", summary: "winner" })
  expect(coordinator.getTask("race")?.status).toBe("completed")
  expect(coordinator.getDispatch(dispatches[1]!.id)?.status).toBe("cancelled")
})

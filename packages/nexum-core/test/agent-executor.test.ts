import { expect, test } from "bun:test"
import {
  createNexumAgentCoordinator,
  createNexumAgentExecutor,
  createNexumAgentRegistry,
  createNexumAgentSession,
  type RuntimeEvent,
  type NexumAgentAdapter,
} from "../src/index.ts"
import type { AgentRuntimeSession } from "@nexum/protocol"

const createdAt = "2026-12-20T00:00:00.000Z"

test("统一执行桥把 Codex 兼容事件投影到 child/parent EventSink 并结算下游", async () => {
  const coordinator = createNexumAgentCoordinator()
  coordinator.addTask({
    id: "task-a",
    description: "A",
    input: "实现 A",
    role: "coder",
    requirements: { requiredCapabilities: ["text"] },
    createdAt,
  })
  coordinator.addTask({
    id: "task-b",
    description: "B",
    input: "继续 B",
    role: "tester",
    requirements: { requiredCapabilities: ["text"] },
    dependencyTaskIDs: ["task-a"],
    createdAt,
  })
  const [dispatch] = await coordinator.dispatch("task-a", ["codex-local"])
  const runtimeEvents: RuntimeEvent[] = []
  const adapter = createFakeAdapter()
  const executor = createNexumAgentExecutor({
    registry: createNexumAgentRegistry({ adapters: [adapter] }),
    coordinator,
    events: {
      publish: async (event) => {
        runtimeEvents.push(event)
      },
      nextSequence: (sessionID) => runtimeEvents.filter((item) => item.sessionID === sessionID).length + 1,
    },
  })

  const result = await executor.run({
    sessionID: "child-session",
    parentSessionID: "parent-session",
    childSessionID: "child-session",
    taskID: "task-a",
    dispatchID: dispatch!.id,
    agentID: "codex-local",
    text: "实现 A",
    attempt: 1,
    name: "codex",
    mode: "one_shot",
    depth: 1,
  })

  expect(result.eventCount).toBe(3)
  expect(runtimeEvents.map((event) => [event.sessionID, event.type])).toEqual([
    ["child-session", "run.started"],
    ["parent-session", "subagent.started"],
    ["child-session", "assistant.text"],
    ["child-session", "run.settled"],
    ["parent-session", "subagent.completed"],
    ["parent-session", "subagent.result.ready"],
  ])
  expect(runtimeEvents.find((event) => event.type === "assistant.text")?.data).toMatchObject({ content: "已完成 A" })
  expect(coordinator.getTask("task-a")?.status).toBe("completed")
  expect(coordinator.getTask("task-b")?.status).toBe("ready")
  expect((await coordinator.inbox.read("task-b")).map((message) => message.type)).toEqual(["dependency-ready"])
})

test("多个 Dispatch 通过统一执行桥并发运行并分别结算", async () => {
  const coordinator = createNexumAgentCoordinator()
  const tasks = ["task-c", "task-d"].map((id) => ({
    id,
    description: id,
    input: id,
    role: "coder" as const,
    requirements: { requiredCapabilities: ["text"] as const },
    createdAt,
  }))
  tasks.forEach((task) => coordinator.addTask(task))
  const dispatches = [
    ...(await coordinator.dispatch("task-c", ["codex-local"])),
    ...(await coordinator.dispatch("task-d", ["codex-local"])),
  ]
  const executor = createNexumAgentExecutor({
    registry: createNexumAgentRegistry({ adapters: [createFakeAdapter()] }),
    coordinator,
    events: { publish: async () => undefined },
  })

  const results = await executor.runConcurrent(dispatches.map((dispatch) => ({
    sessionID: `${dispatch.taskID}-session`,
    taskID: dispatch.taskID,
    dispatchID: dispatch.id,
    agentID: dispatch.agentID,
    text: dispatch.taskID,
    attempt: dispatch.attempt,
  })))

  expect(results).toHaveLength(2)
  expect(results.every((result) => result.settlement.accepted)).toBe(true)
  expect(coordinator.getTask("task-c")?.status).toBe("completed")
  expect(coordinator.getTask("task-d")?.status).toBe("completed")
})

function createFakeAdapter(): NexumAgentAdapter & { start: (input: { taskID: string; dispatchID: string; agentID: string; text: string; attempt?: number }) => Promise<AgentRuntimeSession> } {
  return {
    descriptor: {
      id: "codex-local",
      displayName: "Codex Local",
      adapterID: "codex-app-server",
      protocolVersion: "nexum.agent.v1",
      roles: ["coder"],
      capabilities: ["text", "streaming", "structured_events"],
      status: "available",
      transport: "local_process",
    },
    async start(input) {
      const session = createNexumAgentSession({
        taskID: input.taskID,
        dispatchID: input.dispatchID,
        agentID: input.agentID,
        providerSessionID: "thread-a",
      })
      const events = [
        session.accept({ type: "agent.started", data: { attempt: input.attempt ?? 1 } }),
        session.accept({ type: "agent.message.delta", data: { messageID: "message-a", delta: "已完成 A", format: "markdown" } }),
        session.accept({ type: "agent.completed", data: { result: "completed", summary: "A done" } }),
      ].filter((event) => event !== undefined)
      return {
        providerSessionID: "thread-a",
        binding: {
          taskID: input.taskID,
          dispatchID: input.dispatchID,
          agentID: input.agentID,
          providerSessionID: "thread-a",
          status: "closed",
          updatedAt: createdAt,
        },
        events: (async function* () {
          yield* events
        })(),
        resolvePermission: async () => undefined,
        resolveQuestion: async () => undefined,
        interrupt: async () => undefined,
        close: async () => undefined,
      }
    },
  }
}

import { expect, test } from "bun:test"
import {
  classifyNexumAgentError,
  createNexumAgentSession,
} from "../src/index.ts"
import type { AgentEventInput } from "@nexum/protocol"

const identity = {
  taskID: "task_001",
  dispatchID: "dispatch_001",
  agentID: "codex-local",
  providerSessionID: "thread_001",
  correlationID: "trace_001",
} as const

test("AgentSession 为事件注入安全关联字段并保持单调序号", () => {
  const session = createNexumAgentSession(identity)

  const started = session.accept({
    type: "agent.started",
    data: { attempt: 1 },
  })
  const delta = session.accept({
    type: "agent.message.delta",
    sourceEventID: "provider_event_2",
    data: { messageID: "message_001", delta: "hello", format: "markdown" },
  })

  expect(started).toMatchObject({
    eventID: "dispatch_001:1",
    sequence: 1,
    taskID: "task_001",
    dispatchID: "dispatch_001",
    agentID: "codex-local",
    providerSessionID: "thread_001",
    correlationID: "trace_001",
  })
  expect(delta).toMatchObject({ eventID: "provider_event_2", sequence: 2 })
  expect(session.status).toBe("active")
})

test("终态唯一，完成后拒绝迟到事件和重复终态", () => {
  const session = createNexumAgentSession(identity)

  session.accept({ type: "agent.started", data: { attempt: 1 } })
  const completed = session.accept({
    type: "agent.completed",
    data: { result: "completed", summary: "done" },
  })

  expect(completed?.sequence).toBe(2)
  expect(session.status).toBe("completed")
  expect(session.accept({
    type: "agent.message.delta",
    data: { messageID: "late", delta: "ignored", format: "plain" },
  })).toBeUndefined()
  expect(session.accept({
    type: "agent.failed",
    data: {
      result: "failed",
      error: { code: "upstream_failed", message: "failed", retryable: true },
    },
  })).toBeUndefined()
  expect(session.sequence).toBe(2)
})

test("FakeAdapter 的文本、工具、计划、问题和审批事件按输入顺序归一化", () => {
  const session = createNexumAgentSession(identity)
  const inputs: readonly AgentEventInput[] = [
    { type: "agent.started", data: { attempt: 1 } },
    { type: "agent.message.delta", data: { messageID: "message_001", delta: "hi", format: "plain" } },
    { type: "agent.tool.started", data: { toolCallID: "tool_001", name: "read" } },
    { type: "agent.plan.updated", data: { revision: 1, summary: "plan", steps: ["read"] } },
    { type: "agent.question.requested", data: { questionID: "question_001", prompt: "继续吗？" } },
    { type: "agent.permission.requested", data: { requestID: "permission_001", scope: "file", description: "read" } },
    { type: "agent.completed", data: { result: "completed", summary: "done" } },
  ]

  const events = inputs.map((input) => session.accept(input))

  expect(events.map((event) => event?.type)).toEqual(inputs.map((input) => input.type))
  expect(events.map((event) => event?.sequence)).toEqual([1, 2, 3, 4, 5, 6, 7])
  expect(events.every((event) => event?.taskID === identity.taskID)).toBe(true)
})

test("Runtime 关联字段覆盖不可信的上游字段", () => {
  const session = createNexumAgentSession(identity)
  const input = {
    type: "agent.message.delta",
    taskID: "attacker-task",
    dispatchID: "attacker-dispatch",
    agentID: "attacker-agent",
    data: { messageID: "message_001", delta: "safe", format: "plain" },
  } as unknown as AgentEventInput

  expect(session.accept(input)).toMatchObject(identity)
})

test("事件 ID 和时间字段经过安全归一化", () => {
  const session = createNexumAgentSession(identity)
  const event = session.accept({
    type: "agent.heartbeat",
    sourceEventID: "secret token",
    occurredAt: "not-a-date",
    data: { activity: "working" },
  })

  expect(event?.eventID).toBe("dispatch_001:1")
  expect(event?.occurredAt).not.toBe("not-a-date")
  expect(Number.isNaN(Date.parse(event?.occurredAt ?? ""))).toBe(false)
})

test("上游错误被分类为稳定代码且不泄漏原始异常", () => {
  const timeout = classifyNexumAgentError(new Error("secret token timed out"))
  const auth = classifyNexumAgentError({ code: "AUTH_FAILED", message: "private credential" })

  expect(timeout).toMatchObject({ code: "upstream_timeout", retryable: true })
  expect(timeout.message).not.toContain("secret")
  expect(auth).toMatchObject({ code: "authentication_failed", retryable: false })
  expect(auth.message).not.toContain("private")
})

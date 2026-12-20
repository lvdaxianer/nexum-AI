import { expect, test } from "bun:test"
import { createNexumAgentEventBuffer } from "../src/index.ts"
import type { AgentEvent, AgentMessageDeltaEvent } from "@nexum/protocol"

function delta(eventID: string, sequence: number, value: string): AgentMessageDeltaEvent {
  return {
    type: "agent.message.delta",
    eventID,
    sequence,
    occurredAt: `2026-12-20T00:00:${String(sequence).padStart(2, "0")}.000Z`,
    taskID: "task_001",
    dispatchID: "dispatch_001",
    agentID: "agent_001",
    data: { messageID: "message_001", delta: value, format: "plain" },
  }
}

test("连续文本增量只在 flush 边界合并，内容完整且合并结果有界", () => {
  const buffer = createNexumAgentEventBuffer({ maxDeltaLength: 16 })
  const emitted = [
    ...buffer.push(delta("event_1", 1, "hello")),
    ...buffer.push(delta("event_2", 2, " world")),
    ...buffer.push(delta("event_3", 3, " from")),
    ...buffer.push(delta("event_4", 4, " codex")),
    ...buffer.flush(),
  ]

  expect(emitted).toHaveLength(2)
  expect(emitted.every((event) => event.type === "agent.message.delta" && event.data.delta.length <= 16)).toBe(true)
  expect(emitted.map((event) => event.type === "agent.message.delta" ? event.data.delta : "").join(""))
    .toBe("hello world from codex")
})

test("重复 eventID 不产生重复事件，终态之后不再接受任何事件", () => {
  const buffer = createNexumAgentEventBuffer()
  const started: AgentEvent = {
    type: "agent.started",
    eventID: "event_started",
    sequence: 1,
    occurredAt: "2026-12-20T00:00:01.000Z",
    taskID: "task_001",
    dispatchID: "dispatch_001",
    agentID: "agent_001",
    data: { attempt: 1 },
  }
  const completed: AgentEvent = {
    type: "agent.completed",
    eventID: "event_completed",
    sequence: 2,
    occurredAt: "2026-12-20T00:00:02.000Z",
    taskID: "task_001",
    dispatchID: "dispatch_001",
    agentID: "agent_001",
    data: { result: "completed" },
  }
  const failed: AgentEvent = {
    ...completed,
    eventID: "event_failed",
    type: "agent.failed",
    data: { result: "failed", error: { code: "upstream_failed", message: "failed", retryable: true } },
  }

  expect(buffer.push(started)).toEqual([started])
  expect(buffer.push(started)).toEqual([])
  expect(buffer.push(completed)).toEqual([completed])
  expect(buffer.push(failed)).toEqual([])
  expect(buffer.pendingCount).toBe(0)
})

test("不同消息或非增量事件会先结算待合并增量，形成可持久化批次", () => {
  const buffer = createNexumAgentEventBuffer()
  const first = delta("event_1", 1, "one")
  const second = {
    ...delta("event_2", 2, "two"),
    data: { messageID: "message_002", delta: "two", format: "plain" as const },
  } satisfies AgentEvent

  expect(buffer.push(first)).toEqual([])
  expect(buffer.push(second)).toHaveLength(1)
  expect(buffer.flush()).toHaveLength(1)
  expect(buffer.flush()).toEqual([])
})

import { expect, test } from "bun:test"
import {
  projectNexumAgentEvent,
  type NexumAgentEventProjectionContext,
  type RuntimeEventInput,
} from "../src/index.ts"
import type { AgentEvent } from "@nexum/protocol"

const context: NexumAgentEventProjectionContext = {
  sessionID: "child_001",
  parentSessionID: "parent_001",
  childSessionID: "child_001",
  name: "codex",
  label: "Codex",
  mode: "one_shot",
  depth: 1,
  executionID: "execution_001",
  requestId: "request_001",
  traceId: "trace_001",
}

function event(input: Partial<AgentEvent> & Pick<AgentEvent, "type" | "data">): AgentEvent {
  return {
    eventID: "agent_event_001",
    sequence: 1,
    occurredAt: "2026-12-20T00:00:00.000Z",
    taskID: "task_001",
    dispatchID: "dispatch_001",
    agentID: "codex",
    ...input,
  } as AgentEvent
}

function data(runtimeEvent: RuntimeEventInput): Record<string, unknown> {
  return runtimeEvent.data ?? {}
}

test("文本增量投影为现有 assistant.text 事件，保留消息展示所需字段", () => {
  const projected = projectNexumAgentEvent(event({
    type: "agent.message.delta",
    data: { messageID: "message_001", delta: "你好", format: "markdown" },
  }), context)

  expect(projected).toHaveLength(1)
  expect(projected[0]).toMatchObject({ type: "assistant.text", sessionID: "child_001", runID: "dispatch_001" })
  expect(data(projected[0]!)).toEqual({ content: "你好", messageID: "message_001", format: "markdown" })
})

test("权限事件同时投影到 child 展示和 parent 安全摘要", () => {
  const projected = projectNexumAgentEvent(event({
    type: "agent.permission.requested",
    data: { requestID: "permission_001", scope: "file.read", description: "读取工作区" },
  }), context)

  expect(projected.map((item) => [item.sessionID, item.type])).toEqual([
    ["child_001", "permission.requested"],
    ["parent_001", "subagent.progress"],
  ])
  expect(data(projected[0]!)).toMatchObject({
    requestID: "permission_001",
    action: "file.read",
    reason: "读取工作区",
  })
  expect(data(projected[1]!)).toMatchObject({
    parentSessionID: "parent_001",
    childSessionID: "child_001",
    status: "running",
    activityState: "waiting_permission",
  })
})

test("完成事件投影为 child 终态和 parent result.ready，且只带安全摘要", () => {
  const projected = projectNexumAgentEvent(event({
    type: "agent.completed",
    data: { result: "completed", summary: "已完成", artifactIDs: ["artifact_001"] },
  }), context)

  expect(projected.map((item) => [item.sessionID, item.type])).toEqual([
    ["child_001", "run.settled"],
    ["parent_001", "subagent.completed"],
    ["parent_001", "subagent.result.ready"],
  ])
  expect(data(projected[0]!)).toMatchObject({ result: "completed", executionID: "execution_001", summary: "已完成" })
  expect(data(projected[1]!)).toMatchObject({ status: "completed", executionID: "execution_001" })
  expect(data(projected[2]!)).toMatchObject({ status: "completed", resultID: "task_001:dispatch_001" })
  expect(JSON.stringify(projected)).not.toContain("artifact_001")
})

test("失败事件映射稳定 failureCode，不把上游异常详情投影到 UI", () => {
  const projected = projectNexumAgentEvent(event({
    type: "agent.failed",
    data: {
      result: "failed",
      error: { code: "upstream_timeout", message: "Agent provider timed out", retryable: true },
    },
  }), context)

  expect(data(projected[0]!)).toMatchObject({ result: "failed", failureCode: "upstream_timeout" })
  expect(JSON.stringify(projected)).not.toContain("Agent provider timed out")
})

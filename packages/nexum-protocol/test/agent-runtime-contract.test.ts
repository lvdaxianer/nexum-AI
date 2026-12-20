import { expect, test } from "bun:test"
import {
  NEXUM_AGENT_DISPATCH_STRATEGIES,
  NEXUM_AGENT_EVENT_TYPES,
  NEXUM_AGENT_INBOX_MESSAGE_STATUSES,
  NEXUM_AGENT_INBOX_MESSAGE_TYPES,
  NEXUM_AGENT_PROTOCOL_VERSION,
  NEXUM_AGENT_TASK_STATUSES,
} from "../src/index.ts"
import type {
  AgentAdapterError,
  AgentArtifact,
  AgentBinding,
  AgentDescriptor,
  AgentDispatch,
  AgentEvent,
  AgentTask,
} from "../src/index.ts"

test("描述 Agent 能力但不携带凭证值", () => {
  const descriptor: AgentDescriptor = {
    id: "codex-local",
    displayName: "Codex Local",
    adapterID: "codex",
    protocolVersion: NEXUM_AGENT_PROTOCOL_VERSION,
    roles: ["coder", "reviewer"],
    capabilities: ["text", "streaming", "tool_calling", "code_edit"],
    status: "available",
    authRef: "secret://codex/default",
  }

  expect(descriptor).not.toHaveProperty("credential")
  expect(descriptor.protocolVersion).toBe("nexum.agent.v1")
  expect(NEXUM_AGENT_EVENT_TYPES).toContain("agent.message.delta")
})

test("将逻辑 Task、一次 Dispatch 和 Provider Session binding 分开", () => {
  const task: AgentTask = {
    id: "task_001",
    description: "实现协议契约",
    input: "定义统一 Agent 事件",
    role: "coder",
    requirements: {
      requiredCapabilities: ["streaming", "code_edit"],
    },
    createdAt: "2026-12-20T00:00:00.000Z",
  }
  const dispatch: AgentDispatch = {
    id: "dispatch_001",
    taskID: task.id,
    agentID: "codex-local",
    attempt: 1,
    status: "running",
    createdAt: task.createdAt,
  }
  const binding: AgentBinding = {
    dispatchID: dispatch.id,
    taskID: task.id,
    agentID: dispatch.agentID,
    providerSessionID: "thread_codex_001",
    status: "active",
    lastAcceptedInputID: "input_001",
    lastSettledTurnID: "turn_001",
    updatedAt: task.createdAt,
  }

  expect(binding.providerSessionID).not.toBe(task.id)
  expect(dispatch.taskID).toBe(task.id)
})

test("结构化 Agent 事件支持消息增量、工具和终态", () => {
  const delta: AgentEvent = {
    type: "agent.message.delta",
    eventID: "event_001",
    sequence: 1,
    occurredAt: "2026-12-20T00:00:01.000Z",
    taskID: "task_001",
    dispatchID: "dispatch_001",
    agentID: "codex-local",
    data: {
      messageID: "message_001",
      delta: "协议",
      format: "markdown",
    },
  }
  const completed: AgentEvent = {
    type: "agent.completed",
    eventID: "event_002",
    sequence: 2,
    occurredAt: "2026-12-20T00:00:02.000Z",
    taskID: "task_001",
    dispatchID: "dispatch_001",
    agentID: "codex-local",
    data: {
      result: "completed",
      summary: "协议契约已完成",
    },
  }

  expect(delta.data.delta).toBe("协议")
  expect(completed.type).toBe("agent.completed")
})

test("Artifact 只表达结果引用，错误携带稳定且可重试的分类", () => {
  const artifact: AgentArtifact = {
    id: "artifact_001",
    taskID: "task_001",
    kind: "text",
    mediaType: "text/markdown",
    contentRef: "artifact://task_001/result",
    digest: "sha256:result",
    createdAt: "2026-12-20T00:00:03.000Z",
  }
  const error: AgentAdapterError = {
    code: "upstream_timeout",
    message: "Agent provider timed out",
    retryable: true,
  }

  expect(artifact).not.toHaveProperty("credential")
  expect(error.retryable).toBe(true)
  expect(error.code).toBe("upstream_timeout")
})

test("exports task coordination states, strategies and inbox message states", () => {
  expect(NEXUM_AGENT_TASK_STATUSES).toEqual([
    "pending",
    "ready",
    "running",
    "waiting",
    "completed",
    "failed",
    "blocked",
    "cancelled",
  ])
  expect(NEXUM_AGENT_DISPATCH_STRATEGIES).toEqual(["single", "race", "ensemble"])
  expect(NEXUM_AGENT_INBOX_MESSAGE_TYPES).toEqual(["ask", "reply", "dependency-ready", "control", "review-feedback"])
  expect(NEXUM_AGENT_INBOX_MESSAGE_STATUSES).toEqual(["pending", "processing", "acked", "failed"])
})

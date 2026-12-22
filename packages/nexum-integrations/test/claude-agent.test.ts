import { expect, test } from "bun:test"
import { createClaudeAgentAdapter, createClaudeStreamJsonStdioTransport } from "../src/index.ts"
import type {
  ClaudeAgentTransport,
  ClaudeAgentTransportFactory,
} from "../src/claude-agent.ts"

function transport(messages: readonly Record<string, unknown>[]) {
  const sent: Record<string, unknown>[] = []
  let interrupted = false
  const value: ClaudeAgentTransport = {
    async send(message) {
      sent.push(message)
    },
    notifications() {
      return {
        async *[Symbol.asyncIterator]() {
          yield* messages
        },
      }
    },
    async interrupt() {
      interrupted = true
    },
    async close() {
      interrupted = true
    },
  }
  return { value, sent, wasInterrupted: () => interrupted }
}

const input = {
  taskID: "task_001",
  dispatchID: "dispatch_001",
  agentID: "claude-local",
  text: "检查代码",
  workingDirectory: "/workspace/demo",
  attempt: 1,
} as const

test("Claude stream-json 发送 user 消息并归一化文本、工具和完成事件", async () => {
  const scripted = transport([
    { type: "system", subtype: "init", session_id: "claude_session_001" },
    { type: "stream_event", event: { type: "content_block_start", index: 0, content_block: { type: "text", text: "" }, message: { id: "msg_001" } } },
    { type: "stream_event", event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "结果" }, message: { id: "msg_001" } } },
    { type: "stream_event", event: { type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "tool_001", name: "Bash", input: {} } } },
    { type: "assistant", message: { id: "msg_001", content: [{ type: "text", text: "完整结果" }] } },
    { type: "result", subtype: "success", session_id: "claude_session_001", result: "完成" },
  ])
  const adapter = createClaudeAgentAdapter({ transportFactory: () => scripted.value })
  const session = await adapter.start(input)
  const events = []
  for await (const event of session.events) events.push(event)

  expect(scripted.sent).toEqual([{ type: "user", message: { role: "user", content: "检查代码" } }])
  expect(events.map((event) => event.type)).toEqual([
    "agent.started", "agent.message.delta", "agent.tool.started", "agent.completed",
  ])
  expect(session.binding).toMatchObject({
    providerSessionID: "claude_session_001",
    status: "closed",
    checkpoint: { format: "claude.session.v1" },
  })
})

test("Claude permission 和 AskUserQuestion 使用 control_response 回复", async () => {
  const scripted = transport([
    { type: "control_request", request_id: "permission_001", request: { subtype: "can_use_tool", tool_name: "Bash", input: { command: "git push" } } },
    { type: "control_request", request_id: "question_001", request: { subtype: "can_use_tool", tool_name: "AskUserQuestion", input: { questions: [{ question: "选择方案", options: [{ label: "A" }] }] } } },
    { type: "result", subtype: "success", result: "完成" },
  ])
  const session = await createClaudeAgentAdapter({ transportFactory: () => scripted.value }).start(input)
  const events = []
  for await (const event of session.events) {
    events.push(event)
    if (event.type === "agent.permission.requested") await session.resolvePermission(event.data.requestID, "allow")
    if (event.type === "agent.question.requested") await session.resolveQuestion(event.data.questionID, "A")
  }

  expect(events.map((event) => event.type)).toEqual([
    "agent.started", "agent.permission.requested", "agent.question.requested", "agent.completed",
  ])
  expect(scripted.sent.slice(1)).toEqual([
    { type: "control_response", response: { request_id: "permission_001", subtype: "success", response: { behavior: "allow" } } },
    { type: "control_response", response: { request_id: "question_001", subtype: "success", response: { behavior: "allow", answer: "A" } } },
  ])
})

test("Claude subagent 生命周期映射为统一工具状态事件", async () => {
  const scripted = transport([
    { type: "system", subtype: "task_started", task_id: "subagent_001" },
    { type: "system", subtype: "task_progress", task_id: "subagent_001", description: "正在检查测试" },
    { type: "system", subtype: "task_notification", task_id: "subagent_001", status: "completed" },
    { type: "result", subtype: "success" },
  ])
  const session = await createClaudeAgentAdapter({ transportFactory: () => scripted.value }).start(input)
  const events = []
  for await (const event of session.events) events.push(event)

  expect(events.map((event) => event.type)).toEqual([
    "agent.started", "agent.tool.started", "agent.tool.updated", "agent.tool.completed", "agent.completed",
  ])
  expect(events[2]).toMatchObject({ data: { toolCallID: "subagent_001", outputDelta: "正在检查测试" } })
})

test("Claude resume 使用 --resume 会话并支持取消", async () => {
  const scripted = transport([
    { type: "result", subtype: "cancelled", session_id: "claude_session_old" },
  ])
  const calls: Array<{ readonly providerSessionID?: string }> = []
  const transportFactory: ClaudeAgentTransportFactory = (options) => {
    calls.push({ ...(options.providerSessionID ? { providerSessionID: options.providerSessionID } : {}) })
    return scripted.value
  }
  const adapter = createClaudeAgentAdapter({ transportFactory })
  const session = await adapter.resume({ ...input, providerSessionID: "claude_session_old" })
  const events = []
  for await (const event of session.events) events.push(event)

  expect(calls).toEqual([{ providerSessionID: "claude_session_old" }])
  expect(events.at(-1)?.type).toBe("agent.cancelled")
  await session.interrupt()
  expect(scripted.wasInterrupted()).toBe(true)
})

test("Claude stream 断开时产生失败终态，不伪装成成功", async () => {
  const scripted = transport([{ type: "system", subtype: "init", session_id: "claude_session_001" }])
  const session = await createClaudeAgentAdapter({ transportFactory: () => scripted.value }).start(input)
  const events = []
  for await (const event of session.events) events.push(event)

  expect(events.at(-1)).toMatchObject({ type: "agent.failed", data: { result: "failed" } })
})

test("Claude stdio transport 启动受管进程并读取 JSONL 输出", async () => {
  const script = [
    "const readline = require('readline')",
    "const input = readline.createInterface({ input: process.stdin })",
    "input.on('line', (line) => {",
    "  const message = JSON.parse(line)",
    "  if (message.type === 'user') {",
    "    process.stdout.write(JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'ok' } } }) + '\\n')",
    "    process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', result: '完成' }) + '\\n')",
    "  }",
    "})",
  ].join("\n")
  const stdio = createClaudeStreamJsonStdioTransport({ binary: process.execPath, args: ["-e", script] })
  const session = await createClaudeAgentAdapter({ transportFactory: () => stdio }).start(input)
  const events = []
  for await (const event of session.events) events.push(event)

  expect(events.map((event) => event.type)).toEqual(["agent.started", "agent.message.delta", "agent.completed"])
})

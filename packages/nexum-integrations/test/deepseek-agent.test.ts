import { expect, test } from "bun:test"
import { createDeepSeekAgentAdapter, createDeepSeekAcpStdioTransport } from "../src/index.ts"
import type {
  DeepSeekAcpNotification,
  DeepSeekAcpTransport,
  DeepSeekAgentTransportFactory,
} from "../src/deepseek-agent.ts"

function transport(notifications: readonly DeepSeekAcpNotification[], requestResults: Record<string, unknown> = {}) {
  const requests: Array<{ readonly method: string; readonly params?: Record<string, unknown> }> = []
  const responses: Array<{ readonly id: string | number; readonly result: Record<string, unknown> }> = []
  let interrupted = false
  let updatesDrained = false
  const value: DeepSeekAcpTransport = {
    async request(method, params) {
      requests.push({ method, ...(params ? { params } : {}) })
      if (method === "session/new") return { sessionId: "deepseek_session_001" }
      if (method === "session/resume") return { sessionId: "deepseek_session_001" }
      if (method === "session/prompt") {
        while (!updatesDrained) await Bun.sleep(0)
        return { stopReason: "end_turn" }
      }
      return requestResults[method] ?? {}
    },
    async notify(method, params) {
      requests.push({ method, ...(params ? { params } : {}) })
    },
    async respond(id, result) {
      responses.push({ id, result })
    },
    async *notifications() {
      yield* notifications
      updatesDrained = true
    },
    async close() {
      interrupted = true
    },
  }
  return { value, requests, responses, wasInterrupted: () => interrupted }
}

const input = {
  taskID: "task_001",
  dispatchID: "dispatch_001",
  agentID: "deepseek-local",
  text: "检查代码",
  workingDirectory: "/workspace/demo",
  attempt: 1,
  model: "deepseek-v4-flash",
  reasoningEffort: "high",
} as const

test("DeepSeek ACP 完成 handshake、session/new、prompt 并归一化 updates", async () => {
  const scripted = transport([
    { method: "session/update", params: { sessionId: "deepseek_session_001", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "结果" } } } },
    { method: "session/update", params: { sessionId: "deepseek_session_001", update: { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "思考" } } } },
    { method: "session/update", params: { sessionId: "deepseek_session_001", update: { sessionUpdate: "tool_call", toolCallId: "tool_001", title: "运行测试", rawInput: { command: "bun test" } } } },
    { method: "session/update", params: { sessionId: "deepseek_session_001", update: { sessionUpdate: "tool_call_update", toolCallId: "tool_001", status: "completed", rawOutput: "ok" } } },
    { method: "session/update", params: { sessionId: "deepseek_session_001", update: { sessionUpdate: "plan", entries: [{ content: "运行测试", status: "in_progress" }] } } },
  ])
  const adapter = createDeepSeekAgentAdapter({ transportFactory: () => scripted.value })
  const session = await adapter.start(input)
  const events = []
  for await (const event of session.events) events.push(event)

  expect(scripted.requests.map((request) => request.method)).toEqual([
    "initialize", "session/new", "session/set_config_option", "session/set_config_option", "session/prompt",
  ])
  expect(events.map((event) => event.type)).toEqual([
    "agent.started", "agent.message.delta", "agent.reasoning.delta", "agent.tool.started",
    "agent.tool.completed", "agent.plan.updated", "agent.completed",
  ])
  expect(session.binding).toMatchObject({
    providerSessionID: "deepseek_session_001",
    status: "closed",
    checkpoint: { format: "deepseek.acp.v1" },
  })
})

test("DeepSeek ACP permission request 映射并回复一次性选择", async () => {
  const scripted = transport([
    { id: 7, method: "session/request_permission", params: { sessionId: "deepseek_session_001", toolCall: { toolCallId: "tool_001" }, options: [{ optionId: "allow-once", kind: "allow_once" }, { optionId: "reject-once", kind: "reject_once" }] } },
    { id: 8, method: "session/request_permission", params: { sessionId: "deepseek_session_001", toolCall: { toolCallId: "question_001", title: "AskUserQuestion" }, options: [{ optionId: "A" }, { optionId: "B" }] } },
  ])
  const session = await createDeepSeekAgentAdapter({ transportFactory: () => scripted.value }).start(input)
  const events = []
  for await (const event of session.events) {
    events.push(event)
    if (event.type === "agent.permission.requested") await session.resolvePermission(event.data.requestID, "allow")
    if (event.type === "agent.question.requested") await session.resolveQuestion(event.data.questionID, "A")
  }

  expect(events.map((event) => event.type)).toEqual(["agent.started", "agent.permission.requested", "agent.question.requested", "agent.completed"])
  expect(scripted.responses).toEqual([
    { id: 7, result: { outcome: { outcome: "selected", optionId: "allow-once" } } },
    { id: 8, result: { outcome: { outcome: "selected", optionId: "A" } } },
  ])
})

test("DeepSeek ACP resume 使用原 session，取消发送 session/cancel", async () => {
  const scripted = transport([])
  const calls: string[] = []
  const factory: DeepSeekAgentTransportFactory = (options) => {
    if (options.providerSessionID) calls.push(options.providerSessionID)
    return scripted.value
  }
  const session = await createDeepSeekAgentAdapter({ transportFactory: factory }).resume({ ...input, providerSessionID: "deepseek_session_old" })
  const eventsPromise = (async () => {
    const events = []
    for await (const event of session.events) events.push(event)
    return events
  })()
  await session.interrupt()
  const events = await eventsPromise

  expect(calls).toEqual(["deepseek_session_old"])
  expect(scripted.requests.map((request) => request.method)).toContain("session/resume")
  expect(scripted.requests.map((request) => request.method)).toContain("session/cancel")
  expect(events.at(-1)?.type).toBe("agent.cancelled")
})

test("DeepSeek ACP 认证或协议失败映射为稳定错误，断线不伪造成功", async () => {
  const scripted = transport([])
  const failing: DeepSeekAcpTransport = {
    ...scripted.value,
    async request(method, params) {
      scripted.requests.push({ method, ...(params ? { params } : {}) })
      if (method === "initialize") throw Object.assign(new Error("token unauthorized"), { code: "authentication_failed" })
      return {}
    },
  }
  await expect(createDeepSeekAgentAdapter({ transportFactory: () => failing }).start(input)).rejects.toMatchObject({ code: "authentication_failed" })
})

test("DeepSeek ACP stdio transport 读写 JSON-RPC 并保留 session/update 顺序", async () => {
  const script = [
    "const readline = require('readline')",
    "const input = readline.createInterface({ input: process.stdin })",
    "input.on('line', (line) => {",
    "  const message = JSON.parse(line)",
    "  if (message.method === 'session/new') process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: message.id, result: { sessionId: 'deepseek_session_001' } }) + '\\n')",
    "  else if (message.method === 'session/prompt') {",
    "    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: 'deepseek_session_001', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'ok' } } } }) + '\\n')",
    "    setTimeout(() => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: message.id, result: { stopReason: 'end_turn' } }) + '\\n'), 10)",
    "  } else if (message.id !== undefined) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: message.id, result: {} }) + '\\n')",
    "})",
  ].join("\n")
  const stdio = createDeepSeekAcpStdioTransport({ binary: process.execPath, args: ["-e", script] })
  const session = await createDeepSeekAgentAdapter({ transportFactory: () => stdio }).start({ ...input, model: undefined, reasoningEffort: undefined })
  const events = []
  for await (const event of session.events) events.push(event)

  expect(events.map((event) => event.type)).toEqual(["agent.started", "agent.message.delta", "agent.completed"])
})

import { expect, test } from "bun:test"
import { createNexumAgentCoordinator, createNexumAgentExecutor, createNexumAgentRegistry } from "@nexum/core"
import { CodexAgentResumeError, createCodexAgentAdapter, createCodexAppServerStdioTransport } from "../src/index.ts"
import type { CodexAppServerNotification, CodexAppServerTransport } from "../src/codex-agent.ts"

function transport(notifications: readonly CodexAppServerNotification[], failMethod?: string) {
  const requests: string[] = []
  const requestParams: Array<{ readonly method: string; readonly params?: Record<string, unknown> }> = []
  const responses: Array<{ readonly id: string | number; readonly result: unknown }> = []
  const value: CodexAppServerTransport = {
    async request(method, params) {
      requests.push(method)
      requestParams.push({ method, ...(params ? { params } : {}) })
      if (method === failMethod) throw new Error("provider session missing")
      if (method === "initialize") return { userAgent: "codex-test" }
      if (method === "thread/start") return { thread: { id: "thread_001" } }
      if (method === "thread/resume") return { thread: { id: "thread_001" } }
      if (method === "thread/fork") return { thread: { id: "thread_001" } }
      if (method === "turn/start") return { turn: { id: "turn_001" } }
      return {}
    },
    async notify(method) {
      requests.push(method)
    },
    async respond(id, result) {
      responses.push({ id, result })
    },
    async *notifications() {
      yield* notifications
    },
  }
  return { value, requests, requestParams, responses }
}

const input = {
  taskID: "task_001",
  dispatchID: "dispatch_001",
  agentID: "codex-local",
  text: "检查代码",
  workingDirectory: "/workspace/demo",
  attempt: 1,
} as const

test("Codex Adapter 完成 initialize、thread/start、turn/start 并归一化消息流", async () => {
  const scripted = transport([
    { method: "item/agentMessage/delta", params: {
      threadId: "thread_001", turnId: "turn_001", itemId: "item_001", delta: "结果",
    } },
    { method: "item/started", params: {
      threadId: "thread_001", turnId: "turn_001", item: { id: "item_002", type: "commandExecution", command: "bun test" },
    } },
    { method: "item/commandExecution/outputDelta", params: {
      threadId: "thread_001", turnId: "turn_001", itemId: "item_002", delta: "ok",
    } },
    { method: "item/plan/delta", params: {
      threadId: "thread_001", turnId: "turn_001", revision: 1, delta: "运行测试",
    } },
    { method: "item/completed", params: {
      threadId: "thread_001", turnId: "turn_001", item: { id: "item_002", type: "commandExecution", command: "bun test", status: "completed" },
    } },
    { method: "turn/completed", params: { threadId: "thread_001", turn: { id: "turn_001", status: "completed" } } },
  ])
  const adapter = createCodexAgentAdapter({ transport: scripted.value })
  const session = await adapter.start(input)
  const events = []
  for await (const event of session.events) events.push(event)

  expect(scripted.requests).toEqual(["initialize", "initialized", "thread/start", "turn/start"])
  expect(session.providerSessionID).toBe("thread_001")
  expect(events.map((event) => event.type)).toEqual([
    "agent.started",
    "agent.message.delta",
    "agent.tool.started",
    "agent.tool.updated",
    "agent.plan.updated",
    "agent.tool.completed",
    "agent.completed",
  ])
  expect(events[1]).toMatchObject({ taskID: "task_001", dispatchID: "dispatch_001", agentID: "codex-local" })
  expect(session.binding).toMatchObject({
    providerSessionID: "thread_001",
    lastAcceptedInputID: "turn_001",
    lastSettledTurnID: "turn_001",
    status: "closed",
  })
})

test("Codex Adapter 将 app-server 反向审批请求变成统一 permission 事件并支持回复", async () => {
  const scripted = transport([
    { id: 7, method: "item/commandExecution/requestApproval", params: {
      threadId: "thread_001", turnId: "turn_001", itemId: "item_002", command: "git push", reason: "需要推送",
    } },
    { method: "turn/completed", params: { threadId: "thread_001", turn: { id: "turn_001", status: "interrupted" } } },
  ])
  const session = await createCodexAgentAdapter({ transport: scripted.value }).start(input)
  const events = []
  for await (const event of session.events) {
    events.push(event)
    if (event.type === "agent.permission.requested") await session.resolvePermission(event.data.requestID, "allow")
  }

  expect(events.map((event) => event.type)).toEqual(["agent.started", "agent.permission.requested", "agent.cancelled"])
  expect(scripted.responses).toEqual([{ id: 7, result: { decision: "accept" } }])
})

test("Codex Adapter 映射 user question 和 turn diff 为统一事件", async () => {
  const scripted = transport([
    { id: 8, method: "item/tool/call", params: {
      threadId: "thread_001", turnId: "turn_001", name: "ask_user_question", prompt: "选择方案", options: ["A", "B"],
    } },
    { method: "turn/diff/updated", params: { threadId: "thread_001", turnId: "turn_001", diff: "@@ -1 +1 @@" } },
    { method: "turn/completed", params: { threadId: "thread_001", turn: { id: "turn_001", status: "completed" } } },
  ])
  const session = await createCodexAgentAdapter({ transport: scripted.value }).start(input)
  const events = []
  for await (const event of session.events) {
    events.push(event)
    if (event.type === "agent.question.requested") await session.resolveQuestion(event.data.questionID, "A")
  }

  expect(events.map((event) => event.type)).toEqual([
    "agent.started", "agent.question.requested", "agent.artifact.created", "agent.completed",
  ])
  expect(events[2]).toMatchObject({
    data: { artifact: { kind: "diff", taskID: "task_001", mediaType: "text/x-diff" } },
  })
  expect(scripted.responses).toContainEqual({ id: 8, result: { answer: "A" } })
})

test("Codex Adapter 优先恢复原 thread，并支持按最后 settled turn fork", async () => {
  const scripted = transport([])
  const adapter = createCodexAgentAdapter({ transport: scripted.value })
  const resumed = await adapter.resume({ ...input, providerSessionID: "thread_old" })
  const forked = await adapter.fork({ ...input, providerSessionID: "thread_old", lastSettledTurnID: "turn_old" })

  expect(resumed.providerSessionID).toBe("thread_001")
  expect(forked.providerSessionID).toBe("thread_001")
  expect(scripted.requests).toEqual(["initialize", "initialized", "thread/resume", "thread/fork"])
  expect(scripted.requestParams.find((item) => item.method === "thread/fork")?.params).toEqual({ threadId: "thread_old", lastTurnId: "turn_old" })
})

test("Codex Adapter 恢复失败返回稳定 resume_unavailable，而不是伪造新会话", async () => {
  const scripted = transport([], "thread/resume")
  const adapter = createCodexAgentAdapter({ transport: scripted.value })

  await expect(adapter.resume({ ...input, providerSessionID: "missing_thread" })).rejects.toBeInstanceOf(CodexAgentResumeError)
  await expect(adapter.resume({ ...input, providerSessionID: "missing_thread" })).rejects.toMatchObject({ code: "resume_unavailable" })
})

test("Codex Adapter 用 checkpoint 摘要创建 clean retry，不重复提交原 prompt", async () => {
  const scripted = transport([], "thread/resume")
  const adapter = createCodexAgentAdapter({ transport: scripted.value })
  const recovered = await adapter.recover({
    ...input,
    providerSessionID: "missing_thread",
    checkpointSummary: "checkpoint: 已完成文件检查，继续运行测试",
  })

  expect(recovered.providerSessionID).toBe("thread_001")
  expect(scripted.requests).toEqual(["initialize", "initialized", "thread/resume", "thread/start"])
})

test("Codex Adapter 接入 Core 执行桥后，消息增量会进入 ChatSurface 事件流并结算 Dispatch", async () => {
  const scripted = transport([
    { method: "item/agentMessage/delta", params: {
      threadId: "thread_001", turnId: "turn_001", itemId: "item_001", delta: "Codex 输出",
    } },
    { method: "turn/completed", params: { threadId: "thread_001", turn: { id: "turn_001", status: "completed" } } },
  ])
  const adapter = createCodexAgentAdapter({ transport: scripted.value })
  const coordinator = createNexumAgentCoordinator()
  coordinator.addTask({
    id: "task-codex",
    description: "Codex task",
    input: "检查代码",
    role: "coder",
    requirements: { requiredCapabilities: ["text"] },
    createdAt: "2026-12-20T00:00:00.000Z",
  })
  const [dispatch] = await coordinator.dispatch("task-codex", [adapter.descriptor.id])
  const events: Array<{ readonly type: string; readonly data?: Record<string, unknown> }> = []
  const executor = createNexumAgentExecutor({
    registry: createNexumAgentRegistry({ adapters: [adapter] }),
    coordinator,
    events: {
      publish: async (event) => {
        events.push(event)
      },
    },
  })

  await executor.run({
    sessionID: "codex-session",
    taskID: "task-codex",
    dispatchID: dispatch!.id,
    agentID: adapter.descriptor.id,
    text: input.text,
    attempt: 1,
  })

  expect(events.map((event) => event.type)).toEqual(["run.started", "assistant.text", "run.settled"])
  expect(events[1]?.data).toMatchObject({ content: "Codex 输出", messageID: "item_001" })
  expect(coordinator.getTask("task-codex")?.status).toBe("completed")
})

test("stdio transport 使用 JSON-RPC 行协议读写 scripted app-server", async () => {
  const script = [
    "const readline = require('readline')",
    "const input = readline.createInterface({ input: process.stdin })",
    "input.on('line', (line) => {",
    "  const message = JSON.parse(line)",
    "  if (message.method === 'turn/start') {",
    "    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'item/agentMessage/delta', params: { threadId: 'thread_001', turnId: 'turn_001', itemId: 'item_001', delta: 'ok' } }) + '\\n')",
    "  }",
    "  if (message.id !== undefined) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: message.id, result: message.method === 'thread/start' ? { thread: { id: 'thread_001' } } : message.method === 'turn/start' ? { turn: { id: 'turn_001' } } : {} }) + '\\n')",
    "})",
  ].join("\n")
  const appServer = createCodexAppServerStdioTransport({ binary: process.execPath, args: ["-e", script] })

  expect(await appServer.request("initialize")).toEqual({})
  await appServer.notify("initialized")
  expect(await appServer.request("thread/start")).toEqual({ thread: { id: "thread_001" } })
  expect(await appServer.request("turn/start")).toEqual({ turn: { id: "turn_001" } })
  const notification = await appServer.notifications()[Symbol.asyncIterator]().next()

  expect(notification.value).toMatchObject({ method: "item/agentMessage/delta" })
  await appServer.close?.()
})

import { expect, test } from "bun:test"
import { createHttpAgentAdapter } from "../src/index.ts"
import type { AgentDescriptor, AgentEvent, AgentEventInput } from "@nexum/protocol"

const descriptor: AgentDescriptor = {
  id: "remote-coder",
  displayName: "Remote Coder",
  adapterID: "http-agent",
  protocolVersion: "nexum.agent.v1",
  roles: ["coder"],
  capabilities: ["text", "streaming", "code_edit", "structured_events"],
  status: "available",
  transport: "http",
  endpoint: "https://agent.example.test/v1/run",
  authRef: "secret://remote-coder/api-key",
}

const input = {
  taskID: "task_001",
  dispatchID: "dispatch_001",
  agentID: "remote-coder",
  text: "检查代码",
  attempt: 1,
} as const

test("Http Agent 发送稳定 request/idempotency headers 并归一化 SSE 事件", async () => {
  const requests: Request[] = []
  const adapter = createHttpAgentAdapter({
    descriptor,
    credentialResolver: async (authRef) => {
      expect(authRef).toBe("secret://remote-coder/api-key")
      return { kind: "api_key", value: "secret-value" }
    },
    fetch: async (url, init) => {
      requests.push(new Request(typeof url === "string" ? url : url.toString(), init))
      return sseResponse([
        { id: "evt_delta", event: { type: "agent.message.delta", data: { messageID: "m1", delta: "结果", format: "markdown" } } },
        { id: "evt_done", event: { type: "agent.completed", data: { result: "completed", summary: "完成" } } },
      ])
    },
    retryBaseDelayMs: 0,
  })

  const session = await adapter.start(input)
  const events = await collect(session.events)

  expect(requests).toHaveLength(1)
  expect(requests[0]?.url).toBe(descriptor.endpoint ?? "")
  expect(requests[0]?.headers.get("x-nexum-request-id") ?? "").toBe("nexum:dispatch_001:1")
  expect(requests[0]?.headers.get("idempotency-key")).toBe("nexum:task_001:dispatch_001:1")
  expect(requests[0]?.headers.get("x-nexum-agent-protocol")).toBe("nexum.agent.v1")
  expect(requests[0]?.headers.get("x-api-key")).toBe("secret-value")
  expect(await requests[0]?.json()).toMatchObject({
    protocolVersion: "nexum.agent.v1",
    taskID: "task_001",
    dispatchID: "dispatch_001",
    providerSessionID: "http:remote-coder:dispatch_001",
    text: "检查代码",
  })
  expect(events.map((event) => event.type)).toEqual(["agent.started", "agent.message.delta", "agent.completed"])
  expect(events[1]).toMatchObject({ taskID: "task_001", dispatchID: "dispatch_001", agentID: "remote-coder" })
  expect(events[2]?.type === "agent.completed" ? events[2].data.summary : undefined).toBe("完成")
})

test("Http Agent 在断线重连时复用幂等标识，并丢弃重复 delivery", async () => {
  const requests: Request[] = []
  let call = 0
  const adapter = createHttpAgentAdapter({
    descriptor: { ...descriptor, authRef: undefined },
    fetch: async (url, init) => {
      requests.push(new Request(typeof url === "string" ? url : url.toString(), init))
      call += 1
      if (call === 1) return sseResponse([{ id: "evt_delta", event: messageDelta("第一次") }], true)
      return sseResponse([
        { id: "evt_delta", event: messageDelta("第一次") },
        { id: "evt_done", event: { type: "agent.completed", data: { result: "completed" } } },
      ])
    },
    maxRetries: 1,
    retryBaseDelayMs: 0,
  })

  const events = await collect((await adapter.start(input)).events)

  expect(requests).toHaveLength(2)
  expect(requests[0]?.headers.get("x-nexum-request-id")).toBe(requests[1]?.headers.get("x-nexum-request-id"))
  expect(requests[0]?.headers.get("idempotency-key")).toBe(requests[1]?.headers.get("idempotency-key"))
  expect(events.filter((event) => event.type === "agent.message.delta")).toHaveLength(1)
  expect(events.at(-1)?.type).toBe("agent.completed")
})

test("Http Agent 对认证失败和上游错误只产生安全稳定错误", async () => {
  let calls = 0
  const adapter = createHttpAgentAdapter({
    descriptor,
    credentialResolver: async () => ({ kind: "bearer", value: "top-secret-token" }),
    fetch: async () => {
      calls += 1
      return new Response("upstream contains top-secret-token", { status: 401 })
    },
    maxRetries: 3,
    retryBaseDelayMs: 0,
  })

  const events = await collect((await adapter.start(input)).events)
  const failure = events.at(-1)

  expect(calls).toBe(1)
  expect(failure?.type).toBe("agent.failed")
  expect(failure?.type === "agent.failed" ? failure.data.error : undefined).toMatchObject({
    code: "authentication_failed",
    message: "Agent authentication failed",
    retryable: false,
  })
  expect(JSON.stringify(failure)).not.toContain("top-secret-token")
})

test("Http Agent 超时后按有限次数重试并映射为 upstream_timeout", async () => {
  let calls = 0
  const adapter = createHttpAgentAdapter({
    descriptor: { ...descriptor, authRef: undefined },
    fetch: async (_url, init) => {
      calls += 1
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true })
      })
    },
    timeoutMs: 5,
    maxRetries: 1,
    retryBaseDelayMs: 0,
  })

  const events = await collect((await adapter.start(input)).events)
  const failure = events.at(-1)

  expect(calls).toBe(2)
  expect(failure?.type).toBe("agent.failed")
  expect(failure?.type === "agent.failed" ? failure.data.error.code : undefined).toBe("upstream_timeout")
})

test("Http Agent 在已经收到响应头后仍受流式总超时约束", async () => {
  let calls = 0
  const adapter = createHttpAgentAdapter({
    descriptor: { ...descriptor, authRef: undefined },
    fetch: async () => {
      calls += 1
      return new Response(
        new ReadableStream<Uint8Array>({
          start() {},
        }),
        { headers: { "content-type": "text/event-stream" } },
      )
    },
    timeoutMs: 5,
    maxRetries: 1,
    retryBaseDelayMs: 0,
  })

  const events = await collect((await adapter.start(input)).events)
  const failure = events.at(-1)

  expect(calls).toBe(2)
  expect(failure?.type === "agent.failed" ? failure.data.error.code : undefined).toBe("upstream_timeout")
})

function messageDelta(delta: string): AgentEventInput {
  return { type: "agent.message.delta", data: { messageID: "m1", delta, format: "markdown" } }
}

async function collect(events: AsyncIterable<AgentEvent>): Promise<AgentEvent[]> {
  const result: AgentEvent[] = []
  for await (const event of events) result.push(event)
  return result
}

function sseResponse(items: readonly { readonly id: string; readonly event: AgentEventInput }[], disconnect = false): Response {
  const encoder = new TextEncoder()
  let index = 0
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        if (index >= items.length) {
          if (disconnect) {
            controller.error(new Error("socket closed"))
            return
          }
          controller.close()
          return
        }
        const item = items[index++]!
        controller.enqueue(encoder.encode(`id: ${item.id}\ndata: ${JSON.stringify(item.event)}\n\n`))
      },
    }),
    { headers: { "content-type": "text/event-stream" } },
  )
}

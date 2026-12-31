import { expect, test } from "bun:test"
import { createNexumModelConfigStore } from "../../nexum-persistence/src/model-config.ts"
import { createResponsesModelPort, createResponsesProtocol } from "../src/model-adapters/responses.ts"

test("maps neutral messages and Responses output items", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ protocol: "responses", baseUrl: "https://api.openai.com/v1", model: "gpt-5" })
  let request: Request | undefined
  const model = createResponsesModelPort({
    config,
    fetch: async (input, init) => {
      request = new Request(String(input), init)
      return Response.json({
        status: "completed",
        output: [
          { type: "reasoning", summary: [{ type: "summary_text", text: "先思考" }] },
          { type: "message", content: [{ type: "output_text", text: "答案" }] },
          { type: "function_call", call_id: "call_001", name: "read", arguments: '{"path":"a.txt"}' },
        ],
        id: "resp_001",
        usage: { input_tokens: 4, output_tokens: 6, total_tokens: 10 },
      })
    },
  })
  const chunks = []
  for await (const chunk of model.prompt({
    sessionID: "session",
    text: "继续",
    messages: [
      { role: "system", content: "系统规则" },
      { role: "assistant", reasoningContent: "之前的思考", content: "之前的回答", replayState: { responseID: "resp_previous" } },
      { role: "tool", toolCallID: "call_previous", content: "工具结果" },
    ],
    tools: [{ name: "read", description: "读取文件", parameters: { type: "object" } }],
  })) chunks.push(chunk)

  const body = JSON.parse(await request!.clone().text()) as Record<string, unknown>
  expect(request?.url).toBe("https://api.openai.com/v1/responses")
  expect(body.model).toBe("gpt-5")
  expect(body.stream).toBe(true)
  expect(body.tools).toEqual([{ type: "function", name: "read", description: "读取文件", parameters: { type: "object" } }])
  expect(chunks).toEqual([
    { type: "reasoning", reasoningContent: "先思考" },
    { type: "text", content: "答案" },
    { type: "tool-call", toolCallID: "call_001", toolName: "read", toolInput: { path: "a.txt" } },
    { type: "completed", finishReason: "completed", usage: { promptTokens: 4, completionTokens: 6, totalTokens: 10 }, replayState: { responseID: "resp_001" } },
  ])
})

test("preserves Responses SSE ordering and usage before completion", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ protocol: "responses", baseUrl: "https://api.openai.com/v1", model: "gpt-5" })
  const stream = [
    ["response.output_text.delta", { delta: "你" }],
    ["response.reasoning_summary_text.delta", { delta: "思考" }],
    ["response.output_text.delta", { delta: "好" }],
    ["response.output_item.added", { item: { id: "fc_item_1", type: "function_call", call_id: "call_1", name: "read", arguments: "" } }],
    ["response.function_call_arguments.delta", { item_id: "fc_item_1", delta: '{"path":' }],
    ["response.function_call_arguments.done", { item_id: "fc_item_1", arguments: '{"path":"a.txt"}' }],
    ["response.completed", { response: { id: "resp_stream", status: "completed", usage: { input_tokens: 1, output_tokens: 2, total_tokens: 3 } } }],
  ].map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join("")
  const model = createResponsesModelPort({ config, fetch: async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }) })
  const chunks = []
  for await (const chunk of model.prompt({ sessionID: "session", text: "你好" })) chunks.push(chunk)

  expect(chunks).toEqual([
    { type: "text", content: "你" },
    { type: "reasoning", reasoningContent: "思考" },
    { type: "text", content: "好" },
    { type: "tool-call", toolCallID: "call_1", toolName: "read", toolInput: { path: "a.txt" } },
    { type: "completed", finishReason: "completed", usage: { promptTokens: 1, completionTokens: 2, totalTokens: 3 }, replayState: { responseID: "resp_stream" } },
  ])
})

test("forwards cancellation and classifies bounded Responses errors", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ protocol: "responses", baseUrl: "https://api.openai.com/v1", model: "gpt-5", credential: "secret-token" })
  const controller = new AbortController()
  let signal: AbortSignal | null | undefined
  const model = createResponsesModelPort({
    config,
    fetch: async (_input, init) => {
      signal = init?.signal
      return new Response(JSON.stringify({ error: { message: "secret-token leaked" } }), { status: 429, headers: { "content-type": "application/json", "retry-after": "2" } })
    },
  })
  const collect = async () => {
    for await (const _chunk of model.prompt({ sessionID: "session", text: "你好", signal: controller.signal })) {}
  }
  await expect(collect()).rejects.toMatchObject({ code: "rate_limited", message: "模型服务请求受到限流", details: { retryAfterMs: 2000 } })
  expect(signal).toBe(controller.signal)
})

test("preserves safe Responses fetch diagnostics", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ protocol: "responses", baseUrl: "https://api.openai.com/v1", model: "gpt-5" })
  const model = createResponsesModelPort({
    config,
    fetch: async () => {
      throw new TypeError("fetch failed")
    },
  })

  const collect = async () => {
    for await (const _chunk of model.prompt({ sessionID: "session", text: "你好" })) {}
  }
  await expect(collect()).rejects.toMatchObject({
    code: "network_error",
    message: "模型服务不可达",
    details: { phase: "fetch", errorName: "TypeError", requestBytes: expect.any(Number) },
  })
})

test("keeps Responses authentication diagnostics stable", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ protocol: "responses", baseUrl: "https://api.openai.com/v1", model: "gpt-5" })
  const model = createResponsesModelPort({
    config,
    fetch: async () => new Response(JSON.stringify({ error: { message: "private auth response" } }), {
      status: 401,
      headers: { "content-type": "application/json", "x-request-id": "responses-auth-123" },
    }),
  })

  const collect = async () => {
    for await (const _chunk of model.prompt({ sessionID: "session", text: "你好" })) {}
  }
  await expect(collect()).rejects.toMatchObject({
    code: "authentication_failed",
    message: "模型认证失败",
    details: { status: 401, providerRequestID: "responses-auth-123" },
  })
})

test("classifies malformed Responses JSON with response diagnostics", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ protocol: "responses", baseUrl: "https://api.openai.com/v1", model: "gpt-5" })
  const model = createResponsesModelPort({
    config,
    fetch: async () => new Response("not-json", {
      headers: { "content-type": "application/json", "x-request-id": "responses-response-123" },
    }),
  })

  const collect = async () => {
    for await (const _chunk of model.prompt({ sessionID: "session", text: "你好" })) {}
  }
  await expect(collect()).rejects.toMatchObject({
    code: "invalid_response",
    message: "模型响应格式无效",
    details: { phase: "response", errorName: "SyntaxError", providerRequestID: "responses-response-123" },
  })
})

test("rejects malformed Responses payloads instead of treating them as empty output", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ protocol: "responses", baseUrl: "https://api.openai.com/v1", model: "gpt-5" })
  const model = createResponsesModelPort({
    config,
    fetch: async () => Response.json({ status: "completed" }),
  })

  const collect = async () => {
    for await (const _chunk of model.prompt({ sessionID: "session", text: "你好" })) {}
  }
  await expect(collect()).rejects.toMatchObject({ code: "invalid_response", message: "模型响应格式无效", details: { phase: "response" } })
})

test("classifies Responses context overflow with a stable message", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ protocol: "responses", baseUrl: "https://api.openai.com/v1", model: "gpt-5" })
  const model = createResponsesModelPort({
    config,
    fetch: async () => new Response(JSON.stringify({ error: { code: "context_limit", message: "private prompt content exceeded" } }), {
      status: 400,
      headers: { "content-type": "application/json" },
    }),
  })

  const collect = async () => {
    for await (const _chunk of model.prompt({ sessionID: "session", text: "你好" })) {}
  }
  await expect(collect()).rejects.toMatchObject({
    code: "context_overflow",
    message: "模型上下文已超出限制",
    details: { status: 400, providerCode: "context_limit" },
  })
})

test("maps an aborted Responses stream to a cancellation error", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ protocol: "responses", baseUrl: "https://api.openai.com/v1", model: "gpt-5" })
  const controller = new AbortController()
  const body = new ReadableStream<Uint8Array>({
    start(stream) {
      stream.error(new DOMException("aborted", "AbortError"))
    },
  })
  const model = createResponsesModelPort({
    config,
    fetch: async () => {
      controller.abort()
      return new Response(body, { headers: { "content-type": "text/event-stream" } })
    },
  })
  const collect = async () => {
    for await (const _chunk of model.prompt({ sessionID: "session", text: "你好", signal: controller.signal })) {}
  }
  await expect(collect()).rejects.toMatchObject({ code: "timeout" })
})

test("exposes Responses as a reusable protocol", () => {
  expect(createResponsesProtocol().id).toBe("responses")
})

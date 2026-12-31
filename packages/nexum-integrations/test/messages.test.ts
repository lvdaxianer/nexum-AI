import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import type { ModelPort, ModelPrompt } from "@nexum/core"
import { createNexumModelConfigStore } from "../../nexum-persistence/src/model-config.ts"
import {
  createDeepSeekMessagesProfile,
  createMessagesModelPort,
  createMessagesProtocol,
} from "../src/messages.ts"

async function collect(model: ModelPort, input: ModelPrompt = { sessionID: "session", text: "你好" }) {
  const chunks = []
  for await (const chunk of model.prompt(input)) chunks.push(chunk)
  return chunks
}

test("accepts the current adapter-aware Messages snapshot digest", async () => {
  const config = createNexumModelConfigStore()
  await config.update({
    adapterID: "deepseek",
    presetID: "deepseek-chat",
    baseUrl: "https://api.deepseek.com/anthropic",
    model: "deepseek-chat",
    protocol: "messages",
    capabilities: ["text", "reasoning", "streaming"],
  })
  const model = createMessagesModelPort({
    config,
    profile: createDeepSeekMessagesProfile(),
    fetch: async () => Response.json({ id: "message_001", stop_reason: "end_turn", content: [{ type: "text", text: "回答" }] }),
  })
  const snapshot = {
    modelID: "default",
    adapterID: "deepseek",
    presetID: "deepseek-chat",
    protocol: "messages",
    kind: "llm" as const,
    modelType: "text-generation" as const,
    inputModalities: ["text" as const],
    outputModalities: ["text" as const],
    capabilities: ["text" as const, "reasoning" as const, "streaming" as const],
    configDigest: `sha256:${createHash("sha256").update(JSON.stringify({
      id: "default",
      adapterID: "deepseek",
      presetID: "deepseek-chat",
      protocol: "messages",
      kind: "llm",
      modelType: "text-generation",
      inputModalities: ["text"],
      outputModalities: ["text"],
      capabilities: ["reasoning", "streaming", "text"],
      baseUrl: "https://api.deepseek.com/anthropic",
      model: "deepseek-chat",
    })).digest("hex")}`,
  }

  await expect(collect(model, { sessionID: "session", text: "你好", modelSnapshot: snapshot })).resolves.toEqual([
    { type: "text", content: "回答" },
    { type: "completed", finishReason: "end_turn" },
  ])
})

test("maps neutral messages to DeepSeek Messages content blocks", async () => {
  const config = createNexumModelConfigStore()
  await config.update({
    baseUrl: "https://api.deepseek.com/anthropic",
    model: "deepseek-chat",
    protocol: "messages",
    credential: "deepseek-secret",
  })
  let request: { url: string; init?: RequestInit } | undefined
  const model = createMessagesModelPort({
    config,
    profile: createDeepSeekMessagesProfile({ reasoningEffort: "high" }),
    fetch: async (url, init) => {
      request = { url: String(url), init }
      return Response.json({
        id: "message_001",
        stop_reason: "tool_use",
        usage: { input_tokens: 12, output_tokens: 8 },
        content: [
          { type: "thinking", thinking: "先检查文件", signature: "sig_001" },
          { type: "text", text: "我来检查" },
          { type: "tool_use", id: "call_001", name: "read", input: { path: "README.md" } },
        ],
      })
    },
  })

  const chunks = await collect(model, {
    sessionID: "session",
    text: "你好",
    messages: [
      { role: "system", content: "系统约束" },
      { role: "user", content: "之前的问题" },
      {
        role: "assistant",
        reasoningContent: "之前的思考",
        content: "之前的回答",
        replayState: { signature: "sig_previous" },
        toolCalls: [{ id: "call_previous", name: "read", input: { path: "a.txt" } }],
      },
      { role: "tool", toolCallID: "call_previous", content: "文件内容" },
    ],
    tools: [{ name: "read", description: "读取文件", parameters: { type: "object" } }],
  })
  const body = JSON.parse(String(request?.init?.body)) as Record<string, unknown>
  const messages = body.messages as readonly Record<string, unknown>[]
  const assistant = messages.find((message) => message.role === "assistant")
  const toolResult = messages.find((message) => message.role === "user" && JSON.stringify(message).includes("tool_result"))

  expect(request?.url).toBe("https://api.deepseek.com/anthropic/v1/messages")
  expect(request?.init?.headers).toMatchObject({
    "x-api-key": "deepseek-secret",
    "anthropic-version": "2023-10-01",
  })
  expect(body.system).toEqual([{ type: "text", text: "系统约束" }])
  expect(body.output_config).toEqual({ effort: "high" })
  expect(assistant).toMatchObject({
    role: "assistant",
    content: [
      { type: "thinking", thinking: "之前的思考", signature: "sig_previous" },
      { type: "text", text: "之前的回答" },
      { type: "tool_use", id: "call_previous", name: "read", input: { path: "a.txt" } },
    ],
  })
  expect(toolResult).toMatchObject({ role: "user", content: [{ type: "tool_result", tool_use_id: "call_previous" }] })
  expect(chunks).toEqual([
    { type: "reasoning", reasoningContent: "先检查文件", replayState: { signature: "sig_001", messageID: "message_001" } },
    { type: "text", content: "我来检查" },
    {
      type: "tool-call",
      toolCalls: [{ id: "call_001", name: "read", input: { path: "README.md" } }],
      toolCallID: "call_001",
      toolName: "read",
      toolInput: { path: "README.md" },
      usage: { promptTokens: 12, completionTokens: 8, totalTokens: 20 },
      replayState: { signature: "sig_001", messageID: "message_001" },
    },
  ])
})

test("preserves Messages stream ordering, raw tool arguments, and usage before completion", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://messages.example.com", model: "messages-model", protocol: "messages" })
  const body = [
    `event: message_start\ndata: ${JSON.stringify({ message: { id: "message_stream", usage: { input_tokens: 3 } } })}\n\n`,
    `event: content_block_start\ndata: ${JSON.stringify({ index: 0, content_block: { type: "text" } })}\n\n`,
    `event: content_block_delta\ndata: ${JSON.stringify({ index: 0, delta: { type: "text_delta", text: "回答" } })}\n\n`,
    `event: content_block_start\ndata: ${JSON.stringify({ index: 1, content_block: { type: "thinking" } })}\n\n`,
    `event: content_block_delta\ndata: ${JSON.stringify({ index: 1, delta: { type: "thinking_delta", thinking: "思考" } })}\n\n`,
    `event: content_block_start\ndata: ${JSON.stringify({ index: 2, content_block: { type: "tool_use", id: "call_stream", name: "write" } })}\n\n`,
    `event: content_block_delta\ndata: ${JSON.stringify({ index: 2, delta: { type: "input_json_delta", partial_json: '{"path":"a' } })}\n\n`,
    `event: content_block_delta\ndata: ${JSON.stringify({ index: 2, delta: { type: "input_json_delta", partial_json: '.txt"}' } })}\n\n`,
    `event: message_delta\ndata: ${JSON.stringify({ delta: { stop_reason: "tool_use" }, usage: { output_tokens: 5 } })}\n\n`,
    `event: message_stop\ndata: {}\n\n`,
  ].join("")
  const model = createMessagesModelPort({
    config,
    profile: createDeepSeekMessagesProfile(),
    fetch: async () => new Response(body, { headers: { "content-type": "text/event-stream" } }),
  })

  expect(await collect(model)).toEqual([
    { type: "text", content: "回答" },
    { type: "reasoning", reasoningContent: "思考" },
    {
      type: "tool-call",
      toolCalls: [{ id: "call_stream", name: "write", input: { path: "a.txt" } }],
      toolCallID: "call_stream",
      toolName: "write",
      toolInput: { path: "a.txt" },
      usage: { promptTokens: 3, completionTokens: 5, totalTokens: 8 },
      replayState: { messageID: "message_stream" },
    },
  ])
})

test("does not fall back from Messages to another configured protocol", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://chat.example.com", model: "chat-model", protocol: "chat-completions" })
  const model = createMessagesModelPort({
    config,
    profile: createDeepSeekMessagesProfile(),
    fetch: async () => {
      throw new Error("fetch should not be called")
    },
  })

  await expect(collect(model)).rejects.toMatchObject({ code: "unavailable" })
  expect(createMessagesProtocol(createDeepSeekMessagesProfile()).id).toBe("messages")
})

test("classifies Messages upstream rate limits without exposing credentials", async () => {
  const config = createNexumModelConfigStore()
  await config.update({
    baseUrl: "https://messages.example.com",
    model: "messages-model",
    protocol: "messages",
    credential: "secret-token",
  })
  const model = createMessagesModelPort({
    config,
    profile: createDeepSeekMessagesProfile(),
    fetch: async () => new Response(JSON.stringify({ error: { code: "rate_limit", message: "secret-token exceeded" } }), {
      status: 429,
      headers: { "retry-after": "2", "content-type": "application/json" },
    }),
  })

  await expect(collect(model)).rejects.toMatchObject({
    code: "rate_limited",
    message: "模型服务请求受到限流",
    details: { retryAfterMs: 2_000, providerCode: "rate_limit" },
  })
  await expect(collect(model)).rejects.not.toMatchObject({ message: expect.stringContaining("secret-token") })
})

test("preserves safe Messages fetch diagnostics", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://messages.example.com", model: "messages-model", protocol: "messages" })
  const model = createMessagesModelPort({
    config,
    profile: createDeepSeekMessagesProfile(),
    fetch: async () => {
      throw new TypeError("fetch failed")
    },
  })

  await expect(collect(model)).rejects.toMatchObject({
    code: "network_error",
    message: "模型服务不可达",
    details: { phase: "fetch", errorName: "TypeError", requestBytes: expect.any(Number) },
  })
})

test("keeps Messages authentication diagnostics stable", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://messages.example.com", model: "messages-model", protocol: "messages" })
  const model = createMessagesModelPort({
    config,
    profile: createDeepSeekMessagesProfile(),
    fetch: async () => new Response(JSON.stringify({ error: { message: "private auth response" } }), {
      status: 403,
      headers: { "content-type": "application/json", "x-request-id": "messages-auth-123" },
    }),
  })

  await expect(collect(model)).rejects.toMatchObject({
    code: "authentication_failed",
    message: "模型认证失败",
    details: { status: 403, providerRequestID: "messages-auth-123" },
  })
})

test("classifies malformed Messages responses with response diagnostics", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://messages.example.com", model: "messages-model", protocol: "messages" })
  const model = createMessagesModelPort({
    config,
    profile: createDeepSeekMessagesProfile(),
    fetch: async () => new Response("not-json", {
      headers: { "content-type": "application/json", "x-request-id": "messages-response-123" },
    }),
  })

  await expect(collect(model)).rejects.toMatchObject({
    code: "invalid_response",
    message: "模型响应格式无效",
    details: { phase: "response", providerRequestID: "messages-response-123" },
  })
})

test("classifies Messages context overflow with a stable message", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://messages.example.com", model: "messages-model", protocol: "messages" })
  const model = createMessagesModelPort({
    config,
    profile: createDeepSeekMessagesProfile(),
    fetch: async () => new Response(JSON.stringify({ error: { code: "context_limit", message: "private prompt content exceeded" } }), {
      status: 422,
      headers: { "content-type": "application/json" },
    }),
  })

  await expect(collect(model)).rejects.toMatchObject({
    code: "context_overflow",
    message: "模型上下文已超出限制",
    details: { status: 422, providerCode: "context_limit" },
  })
})

test("forwards the caller AbortSignal to Messages transport", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://messages.example.com", model: "messages-model", protocol: "messages" })
  const controller = new AbortController()
  controller.abort()
  let signal: AbortSignal | null | undefined
  const model = createMessagesModelPort({
    config,
    profile: createDeepSeekMessagesProfile(),
    fetch: async (_url, init) => {
      signal = init?.signal
      return Response.json({ content: [{ type: "text", text: "响应" }] })
    },
  })

  await collect(model, { sessionID: "session", text: "测试", signal: controller.signal })

  expect(signal).toBe(controller.signal)
})

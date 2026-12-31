import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { createNexumModelConfigStore } from "../../nexum-persistence/src/model-config.ts"
import {
  createChatCompletionsModelPort,
  createChatCompletionsProtocol,
} from "../src/chat-completions.ts"

async function collect(source: AsyncIterable<unknown>): Promise<unknown[]> {
  const chunks: unknown[] = []
  for await (const chunk of source) chunks.push(chunk)
  return chunks
}

function createConfiguredModel(fetcher: Parameters<typeof createChatCompletionsModelPort>[0]["fetch"]) {
  const config = createNexumModelConfigStore()
  return config.update({ baseUrl: "https://model.example.com/v1", model: "coding-model" }).then(() =>
    createChatCompletionsModelPort({ config, fetch: fetcher }),
  )
}

test("exposes Chat Completions as a reusable protocol implementation", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://model.example.com/v1", model: "coding-model" })
  const protocol = createChatCompletionsProtocol()
  const model = protocol.createModelPort({
    config,
    fetch: async () => Response.json({ choices: [{ message: { content: "回答" } }] }),
  })
  const chunks = []
  for await (const chunk of model.prompt({ sessionID: "session", text: "你好" })) chunks.push(chunk)

  expect(protocol.id).toBe("chat-completions")
  expect(chunks).toEqual([{ type: "text", content: "回答" }, { type: "completed" }])
  expect(createChatCompletionsModelPort).toBeFunction()
})

test("does not send a Chat Completions request for another configured protocol", async () => {
  const config = createNexumModelConfigStore()
  await config.update({
    baseUrl: "https://model.example.com/v1",
    model: "messages-model",
    protocol: "messages",
  })
  const model = createChatCompletionsModelPort({
    config,
    fetch: async () => {
      throw new Error("fetch should not be called")
    },
  })

  const collect = async () => {
    for await (const _chunk of model.prompt({ sessionID: "session", text: "你好" })) {}
  }
  await expect(collect()).rejects.toMatchObject({ code: "unavailable" })
})

test("accepts the current adapter-aware model snapshot digest", async () => {
  const config = createNexumModelConfigStore()
  await config.update({
    adapterID: "openai-compatible",
    presetID: "coding-default",
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
  })
  const model = createChatCompletionsModelPort({
    config,
    fetch: async () => Response.json({ choices: [{ message: { content: "回答" } }] }),
  })
  const snapshot = {
    modelID: "default",
    adapterID: "openai-compatible",
    presetID: "coding-default",
    protocol: "chat-completions",
    kind: "llm" as const,
    modelType: "text-generation" as const,
    inputModalities: ["text" as const],
    outputModalities: ["text" as const],
    capabilities: ["text" as const, "streaming" as const, "tool_calling" as const],
    configDigest: `sha256:${createHash("sha256").update(JSON.stringify({
      id: "default",
      adapterID: "openai-compatible",
      presetID: "coding-default",
      protocol: "chat-completions",
      kind: "llm",
      modelType: "text-generation",
      inputModalities: ["text"],
      outputModalities: ["text"],
      capabilities: ["streaming", "text", "tool_calling"],
      baseUrl: "https://model.example.com/v1",
      model: "coding-model",
    })).digest("hex")}`,
  }
  const chunks = []
  for await (const chunk of model.prompt({ sessionID: "session", text: "你好", modelSnapshot: snapshot })) chunks.push(chunk)

  expect(chunks).toEqual([{ type: "text", content: "回答" }, { type: "completed" }])
})

test("preserves safe diagnostics when the model fetch rejects", async () => {
  const model = await createConfiguredModel(async () => {
    throw new TypeError("fetch failed")
  })

  await expect(collect(model.prompt({ sessionID: "session", text: "你好" }))).rejects.toMatchObject({
    code: "network_error",
    message: "模型服务不可达",
    details: { phase: "fetch", errorName: "TypeError", requestBytes: expect.any(Number) },
  })
})

test("keeps authentication diagnostics stable without exposing provider responses", async () => {
  const model = await createConfiguredModel(async () => new Response(JSON.stringify({ error: { message: "secret-token rejected" } }), {
    status: 401,
    headers: { "content-type": "application/json", "x-request-id": "provider-auth-123" },
  }))

  await expect(collect(model.prompt({ sessionID: "session", text: "你好" }))).rejects.toMatchObject({
    code: "authentication_failed",
    message: "模型认证失败",
    details: { status: 401, providerRequestID: "provider-auth-123" },
  })
  await expect(collect(model.prompt({ sessionID: "session", text: "你好" }))).rejects.not.toMatchObject({
    message: expect.stringContaining("secret-token"),
  })
})

test("classifies malformed Chat Completions responses with response diagnostics", async () => {
  const model = await createConfiguredModel(async () => new Response("not-json", {
    headers: { "content-type": "application/json", "x-request-id": "provider-response-123" },
  }))

  await expect(collect(model.prompt({ sessionID: "session", text: "你好" }))).rejects.toMatchObject({
    code: "invalid_response",
    message: "模型响应格式无效",
    details: { phase: "response", errorName: "SyntaxError", providerRequestID: "provider-response-123" },
  })
})

test("classifies Chat Completions context overflow without using provider text as the error message", async () => {
  const model = await createConfiguredModel(async () => new Response(JSON.stringify({ error: { code: "context_length_exceeded", message: "private prompt content exceeded" } }), {
    status: 400,
    headers: { "content-type": "application/json" },
  }))

  await expect(collect(model.prompt({ sessionID: "session", text: "你好" }))).rejects.toMatchObject({
    code: "context_overflow",
    message: "模型上下文已超出限制",
    details: { status: 400, providerCode: "context_length_exceeded" },
  })
  await expect(collect(model.prompt({ sessionID: "session", text: "你好" }))).rejects.not.toMatchObject({
    message: expect.stringContaining("private prompt content"),
  })
})

test("preserves safe diagnostics when the SSE reader rejects", async () => {
  const model = await createConfiguredModel(async () => {
    const stream = new ReadableStream<Uint8Array>({
      pull() {
        throw new TypeError("stream failed")
      },
    })
    return new Response(stream, {
      headers: {
        "content-type": "text/event-stream",
        "x-request-id": "provider-request-123",
      },
    })
  })

  await expect(collect(model.prompt({ sessionID: "session", text: "你好" }))).rejects.toMatchObject({
    code: "network_error",
    details: {
      phase: "stream",
      errorName: "TypeError",
      providerRequestID: "provider-request-123",
    },
  })
})

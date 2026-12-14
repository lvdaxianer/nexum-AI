import { expect, test } from "bun:test"
import { createNexumModelConfigStore } from "../../nexum-persistence/src/model-config.ts"
import { createChatCompletionsModelPort } from "../src/chat-completions.ts"
import { createResponsesModelPort } from "../src/model-adapters/responses.ts"

function pendingBody(onCancel: () => void): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    cancel: onCancel,
    pull: () => new Promise<void>(() => {}),
  })
}

function withTimeout<T>(promise: Promise<T>, timeoutMs = 100): Promise<T | "timed_out"> {
  return Promise.race([promise, new Promise<"timed_out">((resolve) => setTimeout(() => resolve("timed_out"), timeoutMs))])
}

test("Chat Completions streams incremental text and completes on clean EOF", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://model.example.com/v1", model: "coding-model" })
  const stream = [
    `data: ${JSON.stringify({ choices: [{ delta: { content: "你" } }] })}\n\n`,
    `data: ${JSON.stringify({ choices: [{ delta: { content: "好" }, finish_reason: "stop" }] })}\n`,
  ].join("")
  const model = createChatCompletionsModelPort({
    config,
    fetch: async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }),
  })

  const chunks = []
  for await (const chunk of model.prompt({ sessionID: "session", text: "你好" })) chunks.push(chunk)

  expect(chunks).toEqual([
    { type: "text", content: "你" },
    { type: "text", content: "好" },
    { type: "completed", finishReason: "stop" },
  ])
})

test("Responses streams incremental text and completes on clean EOF", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ protocol: "responses", baseUrl: "https://api.openai.com/v1", model: "gpt-5" })
  const stream = `event: response.output_text.delta\ndata: {"delta":"答案"}\n`
  const model = createResponsesModelPort({
    config,
    fetch: async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }),
  })

  const chunks = []
  for await (const chunk of model.prompt({ sessionID: "session", text: "你好" })) chunks.push(chunk)

  expect(chunks).toEqual([
    { type: "text", content: "答案" },
    { type: "completed", finishReason: "completed" },
  ])
})

test("Chat Completions emits exactly one completion for an explicit stream terminator", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://model.example.com/v1", model: "coding-model" })
  const stream = `data: ${JSON.stringify({ choices: [{ delta: { content: "完成" } }] })}\n\ndata: [DONE]\n\n`
  const model = createChatCompletionsModelPort({
    config,
    fetch: async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }),
  })

  const chunks = []
  for await (const chunk of model.prompt({ sessionID: "session", text: "你好" })) chunks.push(chunk)

  expect(chunks.filter((chunk) => chunk.type === "completed")).toHaveLength(1)
})

test("rejects an empty Responses stream instead of treating EOF as a successful answer", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ protocol: "responses", baseUrl: "https://api.openai.com/v1", model: "gpt-5" })
  const model = createResponsesModelPort({
    config,
    fetch: async () => new Response("", { headers: { "content-type": "text/event-stream" } }),
  })

  const collect = async () => {
    for await (const _chunk of model.prompt({ sessionID: "session", text: "你好" })) {}
  }
  await expect(collect()).rejects.toMatchObject({ code: "invalid_response" })
})

test("Chat Completions cancels the body reader when the prompt signal aborts", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://model.example.com/v1", model: "coding-model" })
  const controller = new AbortController()
  let cancelled = false
  const model = createChatCompletionsModelPort({
    config,
    fetch: async () => new Response(pendingBody(() => { cancelled = true }), { headers: { "content-type": "text/event-stream" } }),
  })
  const iterator = model.prompt({ sessionID: "session", text: "你好", signal: controller.signal })[Symbol.asyncIterator]()
  const pending = iterator.next()
  controller.abort()
  const result = await withTimeout(pending.catch((error: unknown) => error))

  expect(result).not.toBe("timed_out")
  expect(result).toMatchObject({ code: "timeout" })
  expect(cancelled).toBe(true)
})

test("Chat Completions classifies an aborted request before headers as cancellation", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://model.example.com/v1", model: "coding-model" })
  const controller = new AbortController()
  const model = createChatCompletionsModelPort({
    config,
    fetch: async (_input, init) => new Promise<Response>((_, reject) => {
      if (init?.signal?.aborted) {
        reject(new DOMException("aborted", "AbortError"))
        return
      }
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true })
    }),
  })
  const pending = model.prompt({ sessionID: "session", text: "你好", signal: controller.signal })[Symbol.asyncIterator]().next()
  controller.abort()

  await expect(pending).rejects.toMatchObject({ code: "timeout" })
})

test("Responses cancels the body reader when the prompt signal aborts", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ protocol: "responses", baseUrl: "https://api.openai.com/v1", model: "gpt-5" })
  const controller = new AbortController()
  let cancelled = false
  const model = createResponsesModelPort({
    config,
    fetch: async () => new Response(pendingBody(() => { cancelled = true }), { headers: { "content-type": "text/event-stream" } }),
  })
  const iterator = model.prompt({ sessionID: "session", text: "你好", signal: controller.signal })[Symbol.asyncIterator]()
  const pending = iterator.next()
  controller.abort()
  const result = await withTimeout(pending.catch((error: unknown) => error))

  expect(result).not.toBe("timed_out")
  expect(result).toMatchObject({ code: "timeout" })
  expect(cancelled).toBe(true)
})

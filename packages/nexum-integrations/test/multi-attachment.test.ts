import { expect, test } from "bun:test"
import type { ModelAttachment, ModelPort, ModelPrompt } from "@nexum/core"
import { createNexumModelConfigStore } from "../../nexum-persistence/src/model-config.ts"
import { createChatCompletionsModelPort } from "../src/chat-completions.ts"
import { createDeepSeekMessagesProfile, createMessagesModelPort } from "../src/messages.ts"
import { createResponsesModelPort } from "../src/model-adapters/responses.ts"

const attachments: readonly ModelAttachment[] = [
  { name: "first.png", mime: "image/png", base64: "AQIDBA==" },
  { name: "second.webp", mime: "image/webp", base64: "BQYHCA==" },
]

async function collect(model: ModelPort, input: ModelPrompt): Promise<unknown[]> {
  const chunks: unknown[] = []
  for await (const chunk of model.prompt(input)) chunks.push(chunk)
  return chunks
}

test("lowers multiple images in input order for Chat Completions", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://model.example.com/v1", model: "coding-model" })
  let request: Request | undefined
  const model = createChatCompletionsModelPort({
    config,
    fetch: async (input, init) => {
      request = new Request(String(input), init)
      return Response.json({ choices: [{ message: { content: "回答" } }] })
    },
  })

  await collect(model, { sessionID: "session", text: "按顺序看图", attachments })

  const body = JSON.parse(await request!.clone().text()) as { messages: readonly { content: readonly Record<string, unknown>[] }[] }
  expect(body.messages[0]?.content).toEqual([
    { type: "text", text: "按顺序看图" },
    { type: "image_url", image_url: { url: "data:image/png;base64,AQIDBA==" } },
    { type: "image_url", image_url: { url: "data:image/webp;base64,BQYHCA==" } },
  ])
})

test("lowers multiple images in input order for Messages and Responses", async () => {
  const messagesConfig = createNexumModelConfigStore()
  await messagesConfig.update({ baseUrl: "https://messages.example.com", model: "messages-model", protocol: "messages" })
  let messagesRequest: Request | undefined
  const messages = createMessagesModelPort({
    config: messagesConfig,
    profile: createDeepSeekMessagesProfile(),
    fetch: async (input, init) => {
      messagesRequest = new Request(String(input), init)
      return Response.json({ content: [{ type: "text", text: "回答" }] })
    },
  })
  await collect(messages, { sessionID: "session", text: "按顺序看图", attachments })

  const messagesBody = JSON.parse(await messagesRequest!.clone().text()) as { messages: readonly { content: readonly Record<string, unknown>[] }[] }
  expect(messagesBody.messages[0]?.content).toEqual([
    { type: "text", text: "按顺序看图" },
    { type: "image", source: { type: "base64", media_type: "image/png", data: "AQIDBA==" } },
    { type: "image", source: { type: "base64", media_type: "image/webp", data: "BQYHCA==" } },
  ])

  const responsesConfig = createNexumModelConfigStore()
  await responsesConfig.update({ baseUrl: "https://api.openai.com/v1", model: "gpt-5", protocol: "responses" })
  let responsesRequest: Request | undefined
  const responses = createResponsesModelPort({
    config: responsesConfig,
    fetch: async (input, init) => {
      responsesRequest = new Request(String(input), init)
      return Response.json({ output: [{ type: "message", content: [{ type: "output_text", text: "回答" }] }] })
    },
  })
  await collect(responses, { sessionID: "session", text: "按顺序看图", attachments })

  const responsesBody = JSON.parse(await responsesRequest!.clone().text()) as { input: readonly { content: readonly Record<string, unknown>[] }[] }
  expect(responsesBody.input[0]?.content).toEqual([
    { type: "input_text", text: "按顺序看图" },
    { type: "input_image", image_url: "data:image/png;base64,AQIDBA==" },
    { type: "input_image", image_url: "data:image/webp;base64,BQYHCA==" },
  ])
})

test("rejects a generic file before any Provider request", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://model.example.com/v1", model: "coding-model" })
  let fetchCalls = 0
  const model = createChatCompletionsModelPort({
    config,
    fetch: async () => {
      fetchCalls += 1
      return Response.json({ choices: [{ message: { content: "不应到达" } }] })
    },
  })

  await expect(collect(model, {
    sessionID: "session",
    text: "读取文件",
    attachments: [{ name: "archive.bin", mime: "application/octet-stream", base64: "AQIDBA==" }],
  })).rejects.toMatchObject({ code: "multimodal_unsupported" })
  expect(fetchCalls).toBe(0)
})

test("uses the same stable capability error for generic files in Messages and Responses", async () => {
  const attachment = { name: "archive.bin", mime: "application/octet-stream", base64: "AQIDBA==" }

  const messagesConfig = createNexumModelConfigStore()
  await messagesConfig.update({ baseUrl: "https://messages.example.com", model: "messages-model", protocol: "messages" })
  const messages = createMessagesModelPort({
    config: messagesConfig,
    profile: createDeepSeekMessagesProfile(),
    fetch: async () => Response.json({ content: [{ type: "text", text: "不应到达" }] }),
  })
  await expect(collect(messages, { sessionID: "session", text: "读取文件", attachments: [attachment] })).rejects.toMatchObject({ code: "multimodal_unsupported" })

  const responsesConfig = createNexumModelConfigStore()
  await responsesConfig.update({ baseUrl: "https://api.openai.com/v1", model: "gpt-5", protocol: "responses" })
  const responses = createResponsesModelPort({
    config: responsesConfig,
    fetch: async () => Response.json({ output: [] }),
  })
  await expect(collect(responses, { sessionID: "session", text: "读取文件", attachments: [attachment] })).rejects.toMatchObject({ code: "multimodal_unsupported" })
})

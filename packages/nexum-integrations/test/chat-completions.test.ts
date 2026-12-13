import { expect, test } from "bun:test"
import { createNexumModelConfigStore } from "../../nexum-persistence/src/model-config.ts"
import {
  createChatCompletionsModelPort,
  createChatCompletionsProtocol,
} from "../src/chat-completions.ts"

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

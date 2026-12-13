import { expect, test } from "bun:test"
import { createNexumModelConfigStore } from "../../nexum-persistence/src/model-config.ts"
import { createNexumProtocolProviderCatalog, createOpenAICompatibleProviderCatalog } from "../src/provider-catalog.ts"

test("lists a safe configured OpenAI-compatible model catalog", async () => {
  const config = createNexumModelConfigStore()
  await config.update({
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
    credential: "super-secret-value",
  })
  const catalog = await createOpenAICompatibleProviderCatalog({ config }).list()

  expect(catalog.providers).toEqual([
    {
      providerID: "openai-compatible",
      displayName: "OpenAI-compatible",
      status: "available",
      models: [
        {
          providerID: "openai-compatible",
          adapterID: "default",
          presetID: "default",
          protocol: "chat-completions",
          modelID: "coding-model",
          displayName: "coding-model",
          kind: "llm",
          modelType: "text-generation",
          inputModalities: ["text"],
          outputModalities: ["text"],
          capabilities: ["text", "streaming", "tool_calling"],
        },
      ],
    },
  ])
  expect(JSON.stringify(catalog)).not.toContain("super-secret-value")
  expect(JSON.stringify(catalog)).not.toContain("model.example.com")
})

test("returns an empty catalog before a model is configured", async () => {
  const config = createNexumModelConfigStore()
  expect((await createOpenAICompatibleProviderCatalog({ config }).list()).providers).toEqual([])
})

test("groups configured models by their protocol profile", async () => {
  const config = createNexumModelConfigStore()
  await config.upsert({
    id: "deepseek-chat",
    kind: "llm",
    capabilities: ["text", "reasoning", "streaming"],
    protocol: "messages",
    baseUrl: "https://api.deepseek.com/anthropic",
    model: "deepseek-chat",
  })

  const catalog = await createNexumProtocolProviderCatalog({ config }).list()

  expect(catalog.providers).toMatchObject([{
    providerID: "deepseek",
    displayName: "DeepSeek",
    models: [{ protocol: "messages", modelID: "deepseek-chat", adapterID: "default", presetID: "default", modelType: "text-generation", inputModalities: ["text"], outputModalities: ["text"] }],
  }])
})

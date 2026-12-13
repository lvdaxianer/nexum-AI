import { expect, test } from "bun:test"
import { createNexumModelConfigStore } from "../../nexum-persistence/src/model-config.ts"
import { createNexumOfficialProviderCatalog, createNexumProtocolProviderCatalog, createOpenAICompatibleProviderCatalog } from "../src/provider-catalog.ts"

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

test("publishes official presets before credentials are configured", async () => {
  const config = createNexumModelConfigStore()
  const catalog = await createNexumOfficialProviderCatalog({ config }).list()

  expect(catalog.providers.map((provider) => provider.providerID)).toEqual(["openai", "anthropic", "deepseek", "moonshot", "qwen", "glm", "minimax", "mistral", "gemini"])
  expect(catalog.providers.flatMap((provider) => provider.models).map((model) => model.presetSource)).toEqual([
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
    "built-in",
  ])
  expect(catalog.providers.flatMap((provider) => provider.models).every((model) => !("baseUrl" in model))).toBe(true)
})

test("keeps the built-in preset and marks a matching user configuration as overridden", async () => {
  const config = createNexumModelConfigStore()
  await config.upsert({
    id: "custom-openai",
    adapterID: "openai",
    presetID: "openai-gpt-6.3-astra",
    kind: "multimodal",
    modelType: "multimodal-generation",
    inputModalities: ["text", "image"],
    outputModalities: ["text"],
    capabilities: ["text", "vision", "streaming"],
    protocol: "responses",
    baseUrl: "https://gateway.example.com/v1",
    model: "gateway-model",
    credential: "super-secret-value",
  })

  const catalog = await createNexumOfficialProviderCatalog({ config }).list()
  const models = catalog.providers.find((provider) => provider.providerID === "openai")?.models ?? []

  expect(models).toContainEqual(expect.objectContaining({ presetID: "openai-gpt-6.3-astra", modelID: "gpt-6.3-astra", presetSource: "built-in" }))
  expect(models).toContainEqual(expect.objectContaining({ presetID: "openai-gpt-6.3-astra", modelID: "custom-openai", presetSource: "overridden" }))
  expect(JSON.stringify(catalog)).not.toContain("super-secret-value")
  expect(JSON.stringify(catalog)).not.toContain("gateway.example.com")
})

test("marks a custom adapter configuration as user-defined", async () => {
  const config = createNexumModelConfigStore()
  await config.update({
    adapterID: "custom-adapter",
    presetID: "custom-preset",
    protocol: "chat-completions",
    baseUrl: "https://gateway.example.com/v1",
    model: "custom-model",
    credential: "super-secret-value",
  })

  const catalog = await createNexumOfficialProviderCatalog({ config }).list()
  const custom = catalog.providers.find((provider) => provider.providerID === "openai-compatible")?.models[0]

  expect(custom).toMatchObject({ adapterID: "custom-adapter", presetID: "custom-preset", presetSource: "user-defined" })
})

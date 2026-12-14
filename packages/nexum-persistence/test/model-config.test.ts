import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  createFileModelConfigStore,
  createNexumModelConfigStore,
  createNexumModelDefinition,
  serializeNexumModelConfigState,
} from "../src/model-config.ts"
import { NexumModelConfigError } from "@nexum/core"

const CUSTOM_MODEL_CAPACITY = { contextWindow: 128_000, maxOutputTokens: 32_000 }

test("stores one safe OpenAI-compatible model configuration", async () => {
  const store = createNexumModelConfigStore()

  const saved = await store.update({
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
    ...CUSTOM_MODEL_CAPACITY,
    credential: "super-secret-value",
  })

  expect(saved).toEqual({
    adapterID: "default",
    presetID: "default",
    protocol: "chat-completions",
    modelType: "text-generation",
    inputModalities: ["text"],
    outputModalities: ["text"],
    capabilities: ["text", "streaming", "tool_calling"],
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
    ...CUSTOM_MODEL_CAPACITY,
    credentialConfigured: true,
  })
  expect(JSON.stringify(saved)).not.toContain("super-secret-value")
  expect(await store.get()).toEqual(saved)
  expect(await store.list()).toEqual([
    {
      ...saved,
      id: "default",
      kind: "llm",
      adapterID: "default",
      presetID: "default",
      modelType: "text-generation",
      inputModalities: ["text"],
      outputModalities: ["text"],
      capabilities: ["text", "streaming", "tool_calling"],
    },
  ])
})

test("rejects invalid updates and preserves the last valid configuration", async () => {
  const store = createNexumModelConfigStore()
  const valid = await store.update({
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
    ...CUSTOM_MODEL_CAPACITY,
    credentialRef: "MODEL_API_KEY",
  })

  await expect(store.update({ baseUrl: "not-a-url", model: "next-model", ...CUSTOM_MODEL_CAPACITY })).rejects.toBeInstanceOf(
    NexumModelConfigError,
  )
  await expect(store.update({ baseUrl: "https://model.example.com/v1", model: "   ", ...CUSTOM_MODEL_CAPACITY })).rejects.toMatchObject({
    code: "invalid_model",
  })
  expect(await store.get()).toEqual(valid)
})

test("allows an anonymous model endpoint", async () => {
  const store = createNexumModelConfigStore()

  await expect(store.update({
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
    ...CUSTOM_MODEL_CAPACITY,
  })).resolves.toEqual({
    adapterID: "default",
    presetID: "default",
    protocol: "chat-completions",
    modelType: "text-generation",
    inputModalities: ["text"],
    outputModalities: ["text"],
    capabilities: ["text", "streaming", "tool_calling"],
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
    ...CUSTOM_MODEL_CAPACITY,
    credentialConfigured: false,
  })
})

test("restores a file-backed model configuration after the store is recreated", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-model-config-"))
  try {
    const filePath = join(directory, "model-config.json")
    const firstStore = createFileModelConfigStore({ filePath })
    const saved = await firstStore.update({
      baseUrl: "https://model.example.com/v1",
      model: "coding-model",
      ...CUSTOM_MODEL_CAPACITY,
      credential: "super-secret-value",
    })

    const secondStore = createFileModelConfigStore({ filePath })
    expect(await secondStore.get()).toEqual(saved)
    expect(await secondStore.resolveCredential()).toBe("super-secret-value")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("registers multiple model kinds without exposing credentials", async () => {
  const store = createNexumModelConfigStore()
  await store.upsert({
    id: "vision",
    kind: "multimodal",
    capabilities: ["text", "vision"],
    baseUrl: "https://vision.example.com/v1",
    model: "vision-model",
    ...CUSTOM_MODEL_CAPACITY,
    credential: "vision-secret",
  })
  await store.upsert({
    id: "coding",
    kind: "llm",
    capabilities: ["text", "tool_calling"],
    baseUrl: "https://coding.example.com/v1",
    model: "coding-model",
    ...CUSTOM_MODEL_CAPACITY,
    credentialRef: "CODING_API_KEY",
  })

  expect(await store.list()).toEqual([
    {
      id: "vision",
      kind: "multimodal",
      adapterID: "default",
      presetID: "default",
      modelType: "multimodal-generation",
      inputModalities: ["text", "image"],
      outputModalities: ["text"],
      capabilities: ["text", "vision"],
      protocol: "chat-completions",
      baseUrl: "https://vision.example.com/v1",
      model: "vision-model",
      ...CUSTOM_MODEL_CAPACITY,
      credentialConfigured: true,
    },
    {
      id: "coding",
      kind: "llm",
      adapterID: "default",
      presetID: "default",
      modelType: "text-generation",
      inputModalities: ["text"],
      outputModalities: ["text"],
      capabilities: ["text", "tool_calling"],
      protocol: "chat-completions",
      baseUrl: "https://coding.example.com/v1",
      model: "coding-model",
      ...CUSTOM_MODEL_CAPACITY,
      credentialConfigured: true,
      credentialRef: "CODING_API_KEY",
    },
  ])
  expect(JSON.stringify(await store.list())).not.toContain("vision-secret")
  expect(await store.getById("vision")).toMatchObject({ id: "vision", kind: "multimodal" })
  expect(await store.resolveCredential("vision")).toBe("vision-secret")
  await store.setDefault("coding")
  expect(await store.get()).toMatchObject({ model: "coding-model" })
  await expect(store.setDefault("missing")).rejects.toMatchObject({ code: "model_not_found" })
})

test("reads v1 file configuration and writes the v2 registry envelope", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-model-config-v1-"))
  try {
    const filePath = join(directory, "model-config.json")
    await Bun.write(filePath, JSON.stringify({
      version: 1,
      baseUrl: "https://legacy.example.com/v1",
      model: "legacy-model",
      credential: "legacy-secret",
    }))

    const store = createFileModelConfigStore({ filePath })
    expect(await store.get()).toEqual({
      adapterID: "default",
      presetID: "default",
      protocol: "chat-completions",
      modelType: "text-generation",
      inputModalities: ["text"],
      outputModalities: ["text"],
      capabilities: ["text", "streaming", "tool_calling"],
      baseUrl: "https://legacy.example.com/v1",
      model: "legacy-model",
      credentialConfigured: true,
    })
    await store.update({
      baseUrl: "https://next.example.com/v1",
      model: "next-model",
      ...CUSTOM_MODEL_CAPACITY,
      credential: "next-secret",
    })

    const payload = await Bun.file(filePath).json()
    expect(payload).toMatchObject({ version: 2, defaultModelID: "default" })
    expect(payload.models).toHaveLength(1)
    expect(payload.models[0]).toMatchObject({
      id: "default",
      kind: "llm",
      adapterID: "default",
      presetID: "default",
      modelType: "text-generation",
      inputModalities: ["text"],
      outputModalities: ["text"],
      capabilities: ["text", "streaming", "tool_calling"],
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("serializes concurrent file registry writes without losing models", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-model-config-concurrency-"))
  try {
    const store = createFileModelConfigStore({ filePath: join(directory, "model-config.json") })
    await Promise.all(["one", "two", "three"].map((id) => store.upsert({
      id,
      kind: "llm",
      capabilities: ["text"],
      baseUrl: "https://model.example.com/v1",
      model: `${id}-model`,
      ...CUSTOM_MODEL_CAPACITY,
      credential: `${id}-secret`,
    })))
    expect((await store.list()).map((model) => model.id)).toEqual(["one", "two", "three"])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test("persists an explicit model protocol and defaults legacy input to Chat Completions", async () => {
  const store = createNexumModelConfigStore()
  await store.update({
    baseUrl: "https://messages.example.com",
    model: "reasoning-model",
    ...CUSTOM_MODEL_CAPACITY,
    protocol: "messages",
  })

  expect(await store.get()).toMatchObject({ protocol: "messages" })
  expect(await store.list()).toMatchObject([{ protocol: "messages" }])

  const legacy = createNexumModelConfigStore()
  await legacy.update({ baseUrl: "https://legacy.example.com", model: "legacy-model", ...CUSTOM_MODEL_CAPACITY })
  expect(await legacy.get()).toMatchObject({ protocol: "chat-completions" })
})

test("persists adapter preset and typed modality metadata without credentials", async () => {
  const store = createNexumModelConfigStore()

  const saved = await store.upsert({
    id: "deepseek-coder",
    adapterID: "deepseek",
    presetID: "deepseek-chat",
    kind: "llm",
    modelType: "text-generation",
    inputModalities: ["text"],
    outputModalities: ["text"],
    capabilities: ["text", "streaming", "tool_calling"],
    protocol: "chat-completions",
    baseUrl: "https://api.deepseek.example/v1",
    model: "deepseek-chat",
    ...CUSTOM_MODEL_CAPACITY,
    credential: "deepseek-secret",
  })

  expect(saved).toMatchObject({
    id: "deepseek-coder",
    adapterID: "deepseek",
    presetID: "deepseek-chat",
    modelType: "text-generation",
    inputModalities: ["text"],
    outputModalities: ["text"],
  })
  expect(JSON.stringify(saved)).not.toContain("deepseek-secret")
  expect(await store.resolveCredential("deepseek-coder")).toBe("deepseek-secret")
})

test("round trips explicit adapter metadata without replacing a preset override", async () => {
  const store = createNexumModelConfigStore()
  const input = {
    adapterID: "custom-adapter",
    presetID: "builtin-preset",
    kind: "multimodal" as const,
    modelType: "multimodal-generation" as const,
    inputModalities: ["text", "image"] as const,
    outputModalities: ["text"] as const,
    capabilities: ["text", "vision"] as const,
    baseUrl: "https://custom.example.com/v1",
    model: "custom-model",
    ...CUSTOM_MODEL_CAPACITY,
    credential: "custom-secret",
  }

  await store.update(input)

  expect(await store.get()).toEqual({
    adapterID: "custom-adapter",
    presetID: "builtin-preset",
    protocol: "chat-completions",
    modelType: "multimodal-generation",
    inputModalities: ["text", "image"],
    outputModalities: ["text"],
    capabilities: ["text", "vision"],
    baseUrl: "https://custom.example.com/v1",
    model: "custom-model",
    ...CUSTOM_MODEL_CAPACITY,
    credentialConfigured: true,
  })
  expect(JSON.stringify(await store.get())).not.toContain("custom-secret")
})

test("safe model config serialization excludes credential values", () => {
  const model = createNexumModelDefinition({
    id: "safe-model",
    kind: "llm",
    capabilities: ["text"],
    baseUrl: "https://safe.example.com/v1",
    model: "safe-model",
    ...CUSTOM_MODEL_CAPACITY,
    credential: "serialization-secret",
  })

  const serialized = serializeNexumModelConfigState({ defaultModelID: model.id, models: [model] })
  expect(JSON.stringify(serialized)).not.toContain("serialization-secret")
  expect(serialized.models[0]).not.toHaveProperty("credential")
})

test("round trips model capacity metadata and rejects invalid supplied capacity", async () => {
  const store = createNexumModelConfigStore()

  await expect(store.upsert({
    id: "invalid-capacity",
    kind: "llm",
    capabilities: ["text"],
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
    contextWindow: 16_000,
    maxOutputTokens: 16_001,
  })).rejects.toMatchObject({ code: "invalid_capacity" })

  const saved = await store.upsert({
    id: "capacity-model",
    kind: "llm",
    capabilities: ["text"],
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
    contextWindow: 128_000,
    maxOutputTokens: 32_000,
  })

  expect(saved).toMatchObject({ contextWindow: 128_000, maxOutputTokens: 32_000 })
  expect(await store.getById("capacity-model")).toMatchObject({ contextWindow: 128_000, maxOutputTokens: 32_000 })
})

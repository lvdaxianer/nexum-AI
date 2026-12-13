import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createFileModelConfigStore, createNexumModelConfigStore } from "../src/model-config.ts"
import { NexumModelConfigError } from "@nexum/core"

test("stores one safe OpenAI-compatible model configuration", async () => {
  const store = createNexumModelConfigStore()

  const saved = await store.update({
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
    credential: "super-secret-value",
  })

  expect(saved).toEqual({
    protocol: "chat-completions",
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
    credentialConfigured: true,
  })
  expect(JSON.stringify(saved)).not.toContain("super-secret-value")
  expect(await store.get()).toEqual(saved)
  expect(await store.list()).toEqual([
    {
      id: "default",
      kind: "llm",
      capabilities: ["text", "streaming", "tool_calling"],
      ...saved,
    },
  ])
})

test("rejects invalid updates and preserves the last valid configuration", async () => {
  const store = createNexumModelConfigStore()
  const valid = await store.update({
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
    credentialRef: "MODEL_API_KEY",
  })

  await expect(store.update({ baseUrl: "not-a-url", model: "next-model" })).rejects.toBeInstanceOf(
    NexumModelConfigError,
  )
  await expect(store.update({ baseUrl: "https://model.example.com/v1", model: "   " })).rejects.toMatchObject({
    code: "invalid_model",
  })
  expect(await store.get()).toEqual(valid)
})

test("allows an anonymous model endpoint", async () => {
  const store = createNexumModelConfigStore()

  await expect(store.update({
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
  })).resolves.toEqual({
    protocol: "chat-completions",
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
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
    credential: "vision-secret",
  })
  await store.upsert({
    id: "coding",
    kind: "llm",
    capabilities: ["text", "tool_calling"],
    baseUrl: "https://coding.example.com/v1",
    model: "coding-model",
    credentialRef: "CODING_API_KEY",
  })

  expect(await store.list()).toEqual([
    {
      id: "vision",
      kind: "multimodal",
      capabilities: ["text", "vision"],
      protocol: "chat-completions",
      baseUrl: "https://vision.example.com/v1",
      model: "vision-model",
      credentialConfigured: true,
    },
    {
      id: "coding",
      kind: "llm",
      capabilities: ["text", "tool_calling"],
      protocol: "chat-completions",
      baseUrl: "https://coding.example.com/v1",
      model: "coding-model",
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
      protocol: "chat-completions",
      baseUrl: "https://legacy.example.com/v1",
      model: "legacy-model",
      credentialConfigured: true,
    })
    await store.update({
      baseUrl: "https://next.example.com/v1",
      model: "next-model",
      credential: "next-secret",
    })

    const payload = await Bun.file(filePath).json()
    expect(payload).toMatchObject({ version: 2, defaultModelID: "default" })
    expect(payload.models).toHaveLength(1)
    expect(payload.models[0]).toMatchObject({
      id: "default",
      kind: "llm",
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
    protocol: "messages",
  })

  expect(await store.get()).toMatchObject({ protocol: "messages" })
  expect(await store.list()).toMatchObject([{ protocol: "messages" }])

  const legacy = createNexumModelConfigStore()
  await legacy.update({ baseUrl: "https://legacy.example.com", model: "legacy-model" })
  expect(await legacy.get()).toMatchObject({ protocol: "chat-completions" })
})

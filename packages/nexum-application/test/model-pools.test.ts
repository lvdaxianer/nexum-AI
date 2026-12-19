import { expect, test } from "bun:test"
import { createEmbeddedRuntime } from "../src/index.ts"
import {
  NexumApplicationModelPoolError,
  createNexumApplicationModelCatalog,
  createNexumApplicationModelRuntime,
  createNexumApplicationModelSnapshot,
} from "../src/model-pools.ts"
import type { ModelPort, NexumModelDefinition } from "@nexum/core"

let selectedModelCalls = 0

const model: NexumModelDefinition = {
  id: "vision-llm",
  adapterID: "test-adapter",
  presetID: "test-preset",
  kind: "multimodal",
  modelType: "multimodal-generation",
  inputModalities: ["text", "image"],
  outputModalities: ["text"],
  capabilities: ["text", "vision", "streaming"],
  protocol: "chat-completions",
  baseUrl: "https://model.example.com/v1",
  model: "vision-llm",
  credentialConfigured: true,
}

const createModelPort = (): ModelPort => ({
  async *prompt() {
    yield { type: "completed" }
  },
})

const selectedModel = createModelPort()

const binding = {
  modelID: model.id,
  definition: model,
  createModelPort: () => selectedModel,
}

test("creates required LLM and optional multimodal pools", () => {
  const catalog = createNexumApplicationModelCatalog({
    llm: [binding],
    multimodal: [binding],
    defaults: { llm: model.id, multimodal: model.id },
  })

  expect(catalog.llm).toEqual([binding])
  expect(catalog.multimodal).toEqual([binding])
  expect(catalog.llm[0]).toBe(catalog.multimodal[0])
  expect(catalog.defaults).toEqual({ llm: model.id, multimodal: model.id })
})

test("rejects an empty LLM pool", () => {
  expect(() => createNexumApplicationModelCatalog({
    llm: [],
    defaults: { llm: model.id },
  })).toThrowError(new NexumApplicationModelPoolError("llm_pool_empty", "LLM 模型池不能为空"))
})

test("rejects duplicate IDs within one role pool", () => {
  expect(() => createNexumApplicationModelCatalog({
    llm: [binding, binding],
    defaults: { llm: model.id },
  })).toThrowError(new NexumApplicationModelPoolError("duplicate_model_id", "llm 模型池中的模型 ID 重复：vision-llm"))
})

test("rejects an LLM binding without text capability", () => {
  const imageOnlyModel = { ...model, id: "image-only", inputModalities: ["image" as const], outputModalities: ["image" as const], capabilities: ["vision" as const] }
  expect(() => createNexumApplicationModelCatalog({
    llm: [{ ...binding, modelID: imageOnlyModel.id, definition: imageOnlyModel }],
    defaults: { llm: imageOnlyModel.id },
  })).toThrowError(new NexumApplicationModelPoolError("invalid_role_capability", "llm 模型必须支持 text 输出和 text 能力：image-only"))
})

test("requires multimodal bindings to support image interpretation", () => {
  const textModel = { ...model, id: "text-only", kind: "llm" as const, modelType: "text-generation" as const, inputModalities: ["text" as const], capabilities: ["text" as const] }
  expect(() => createNexumApplicationModelCatalog({
    llm: [{ ...binding, modelID: textModel.id, definition: textModel }],
    multimodal: [{ ...binding, modelID: textModel.id, definition: textModel }],
    defaults: { llm: textModel.id, multimodal: textModel.id },
  })).toThrowError(new NexumApplicationModelPoolError("invalid_role_capability", "multimodal 模型必须支持 image 输入和 vision 能力：text-only"))
})

test("rejects defaults that are not in their role pool", () => {
  expect(() => createNexumApplicationModelCatalog({
    llm: [binding],
    defaults: { llm: "missing" },
  })).toThrowError(new NexumApplicationModelPoolError("default_model_not_found", "llm 默认模型不存在：missing"))
})

test("exposes validated pools from the embedded runtime", async () => {
  const runtime = createEmbeddedRuntime({
    modelPools: {
      llm: [binding],
      multimodal: [binding],
      defaults: { llm: model.id, multimodal: model.id },
    },
  })

  expect(runtime.modelPools?.defaults).toEqual({ llm: model.id, multimodal: model.id })
  await runtime.close()
})

test("resolves the selected snapshot from its role pool without exposing credentials", async () => {
  const catalog = createNexumApplicationModelCatalog({
    llm: [binding],
    multimodal: [binding],
    defaults: { llm: model.id, multimodal: model.id },
  })
  const snapshot = createNexumApplicationModelSnapshot(binding)
  const resolved = await createNexumApplicationModelRuntime(catalog).resolve({
    role: "llm",
    snapshot,
  })

  expect(resolved).toBe(selectedModel)
  expect(JSON.stringify(snapshot)).not.toContain("credential")
  await expect(createNexumApplicationModelRuntime(catalog).resolve({
    role: "llm",
    snapshot: { ...snapshot, adapterID: "wrong-adapter" },
  })).rejects.toMatchObject({ code: "model_unavailable" })
})

test("routes a Run through the selected LLM pool binding", async () => {
  const selectedModel: ModelPort = {
    async *prompt() {
      selectedModelCalls += 1
      yield { type: "completed" }
    },
  }
  const runtime = createEmbeddedRuntime({
    model: {
      async *prompt() {
        throw new Error("fallback model must not be called")
      },
    },
    modelPools: {
      llm: [{ ...binding, createModelPort: () => selectedModel }],
      multimodal: [binding],
      defaults: { llm: model.id, multimodal: model.id },
    },
  })

  const session = await runtime.createSession({ directory: "/tmp" })
  await expect(runtime.prompt({ sessionID: session.sessionID, text: "使用模型池" })).resolves.toMatchObject({ status: "completed" })
  expect(selectedModelCalls).toBe(1)
  await runtime.close()
})

test("creates a default Session binding from the configured model pools", async () => {
  const runtime = createEmbeddedRuntime({
    modelPools: {
      llm: [binding],
      multimodal: [binding],
      defaults: { llm: model.id, multimodal: model.id },
    },
  })

  const session = await runtime.createSession({ directory: "/tmp" })
  expect(session.modelBindings?.llm.modelID).toBe(model.id)
  expect(session.modelBindings?.multimodal?.modelID).toBe(model.id)
  await runtime.close()
})

import { expect, test } from "bun:test"
import {
  NexumModelResolutionError,
  createNexumModelResolver,
  type ModelPort,
  type NexumModelBinding,
} from "../src/index.ts"

function model(): ModelPort {
  return {
    async *prompt() {
      yield { type: "completed" }
    },
  }
}

test("selects a binding by kind and every required capability", () => {
  const llm: NexumModelBinding = {
    descriptor: {
      providerID: "provider-a",
      protocol: "chat-completions",
      modelID: "text-model",
      kind: "llm",
      capabilities: ["text", "streaming"],
    },
    model: model(),
  }
  const multimodal: NexumModelBinding = {
    descriptor: {
      providerID: "provider-a",
      protocol: "chat-completions",
      modelID: "vision-model",
      kind: "multimodal",
      capabilities: ["text", "vision", "streaming"],
    },
    model: model(),
  }

  const resolved = createNexumModelResolver({ bindings: [llm, multimodal] }).resolve({
    requiredKind: "multimodal",
    requiredCapabilities: ["vision"],
  })

  expect(resolved).toBe(multimodal)
})

test("reports a stable multimodal_unsupported error when vision has no match", () => {
  const resolver = createNexumModelResolver({
    bindings: [
      {
        descriptor: {
          providerID: "provider-a",
          protocol: "chat-completions",
          modelID: "text-model",
          kind: "llm",
          capabilities: ["text"],
        },
        model: model(),
      },
    ],
  })

  expect(() => resolver.resolve({ requiredCapabilities: ["vision"] })).toThrow(NexumModelResolutionError)
  expect(() => resolver.resolve({ requiredCapabilities: ["vision"] })).toThrow(
    expect.objectContaining({ code: "multimodal_unsupported" }),
  )
})

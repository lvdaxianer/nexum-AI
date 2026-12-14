import { expect, test } from "bun:test"
import {
  createNexumModelProtocolRegistry,
  estimateNexumContextTokens,
  resolveNexumContextTokenEstimator,
  type ModelPort,
  type ModelPrompt,
  type NexumModelProtocol,
} from "../src/index.ts"
import type { NexumModelConfigStore } from "../src/model-config.ts"

function model(): ModelPort {
  return {
    async *prompt() {
      yield { type: "completed" }
    },
  }
}

function protocol(id: string): NexumModelProtocol {
  return {
    id,
    createModelPort: () => model(),
  }
}

test("resolves an explicitly registered protocol without provider knowledge", () => {
  const chat = protocol("chat-completions")
  const messages = protocol("messages")
  const registry = createNexumModelProtocolRegistry({ protocols: [chat, messages] })

  expect(registry.resolve("messages")).toBe(messages)
  expect(registry.list()).toEqual(["chat-completions", "messages"])
})

test("rejects an unknown protocol instead of falling back", () => {
  const registry = createNexumModelProtocolRegistry({ protocols: [protocol("chat-completions")] })

  expect(() => registry.resolve("deepseek")).toThrow(
    expect.objectContaining({ code: "unknown_protocol" }),
  )
})

test("rejects duplicate protocol identities", () => {
  expect(() =>
    createNexumModelProtocolRegistry({
      protocols: [protocol("messages"), protocol("messages")],
    }),
  ).toThrow(expect.objectContaining({ code: "duplicate_protocol" }))
})

test("preserves an optional local estimator capability on custom protocols", () => {
  const estimate = (input: ModelPrompt) => estimateNexumContextTokens(input)
  const custom: NexumModelProtocol = {
    id: "custom",
    estimateContextTokens: estimate,
    createModelPort: () => ({ ...model(), estimateContextTokens: estimate }),
  }

  const registry = createNexumModelProtocolRegistry({ protocols: [custom] })
  const resolved = registry.resolve("custom")
  const port = resolved.createModelPort({ config: {} as NexumModelConfigStore })

  expect(resolved.estimateContextTokens?.({ sessionID: "session-1", text: "hello" }).source).toBe("heuristic")
  expect(port.estimateContextTokens?.({ sessionID: "session-1", text: "hello" }).source).toBe("heuristic")
})

test("allows a custom protocol and model port without an estimator", () => {
  const custom: NexumModelProtocol = {
    id: "without-estimator",
    createModelPort: () => model(),
  }

  const port = createNexumModelProtocolRegistry({ protocols: [custom] }).resolve("without-estimator").createModelPort({ config: {} as NexumModelConfigStore })
  const estimate = resolveNexumContextTokenEstimator(port.estimateContextTokens)

  expect(estimate({ sessionID: "session-1", text: "hello" }).source).toBe("heuristic")
})

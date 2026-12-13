import { expect, test } from "bun:test"
import {
  createNexumModelProtocolRegistry,
  type ModelPort,
  type NexumModelProtocol,
} from "../src/index.ts"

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

import { expect, test } from "bun:test"
import { createNexumModelConfigStore } from "../../nexum-persistence/src/model-config.ts"
import { createNexumModelProtocolRegistry, estimateNexumContextTokens } from "@nexum/core"
import type { NexumModelConfigStore } from "@nexum/core"
import { createNexumConfiguredModelPort } from "../src/model-runtime.ts"

test("selects the configured protocol without fallback", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://protocol.example.com", model: "protocol-model", protocol: "test-protocol" })
  let selected = ""
  const registry = createNexumModelProtocolRegistry({
    protocols: [{
      id: "test-protocol",
      createModelPort: () => ({
        async *prompt() {
          selected = "test-protocol"
          yield { type: "completed" }
        },
      }),
    }],
  })
  const chunks = []
  for await (const chunk of createNexumConfiguredModelPort({ config, registry }).prompt({ sessionID: "session", text: "测试" })) {
    chunks.push(chunk)
  }

  expect(selected).toBe("test-protocol")
  expect(chunks).toEqual([{ type: "completed" }])
})

test("rejects an unknown configured protocol", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ baseUrl: "https://protocol.example.com", model: "protocol-model", protocol: "unknown-protocol" })
  const port = createNexumConfiguredModelPort({ config, registry: createNexumModelProtocolRegistry() })

  await expect((async () => {
    for await (const _chunk of port.prompt({ sessionID: "session", text: "测试" })) {
      void _chunk
    }
  })()).rejects.toMatchObject({ code: "unknown_protocol" })
})

test("uses the Session model snapshot protocol for local estimation without loading config", () => {
  let seenProtocol = ""
  const registry = createNexumModelProtocolRegistry({
    protocols: [{
      id: "test-protocol",
      estimateContextTokens(input) {
        seenProtocol = input.modelSnapshot?.protocol ?? "missing"
        return estimateNexumContextTokens(input)
      },
      createModelPort: () => ({ async *prompt() { yield { type: "completed" } } }),
    }],
  })
  const port = createNexumConfiguredModelPort({ config: {} as NexumModelConfigStore, registry })
  const estimate = port.estimateContextTokens?.({
    sessionID: "session",
    text: "本地计算",
    modelSnapshot: {
      modelID: "model",
      protocol: "test-protocol",
      kind: "llm",
      capabilities: [],
      configDigest: "sha256:test",
    },
  })

  expect(seenProtocol).toBe("test-protocol")
  expect(estimate?.source).toBe("heuristic")
})

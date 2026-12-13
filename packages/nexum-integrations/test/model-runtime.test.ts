import { expect, test } from "bun:test"
import { createNexumModelConfigStore } from "../../nexum-persistence/src/model-config.ts"
import { createNexumModelProtocolRegistry } from "@nexum/core"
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

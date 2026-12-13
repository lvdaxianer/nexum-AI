import { afterEach, expect, test } from "bun:test"
import { createNexumModelConfigStore } from "../../nexum-persistence/src/model-config.ts"
import { createNexumConfiguredModelPort, createNexumIntegrationProtocolRegistry, createNexumOfficialModelAdapterRegistry } from "../src/model-adapters/index.ts"

afterEach(() => {
  delete process.env.NEXUM_TEST_OPENAI_KEY
})

test("registers the official adapters through the model-adapters runtime", () => {
  const protocolRegistry = createNexumIntegrationProtocolRegistry()
  const registry = createNexumOfficialModelAdapterRegistry({ protocolRegistry })

  expect(registry.list()).toEqual(["default", "openai", "anthropic", "deepseek", "moonshot"])
  expect(registry.resolve("openai").presets.map((preset) => preset.id)).toContain("openai-gpt-6.3-astra")
  expect(registry.resolve("anthropic").presets.map((preset) => preset.protocol)).toEqual(["messages", "messages"])
})

test("does not call upstream when an official preset has no credential", async () => {
  const config = createNexumModelConfigStore()
  await config.update({ adapterID: "openai", presetID: "openai-gpt-6.3-astra", protocol: "responses", baseUrl: "https://api.openai.com/v1", model: "gpt-6.3-astra" })
  const protocolRegistry = createNexumIntegrationProtocolRegistry()
  const adapterRegistry = createNexumOfficialModelAdapterRegistry({ protocolRegistry })
  let requests = 0
  const port = createNexumConfiguredModelPort({
    config,
    registry: protocolRegistry,
    adapterRegistry,
  })

  await expect((async () => {
    for await (const _chunk of port.prompt({ sessionID: "session", text: "你好" })) {
      requests += 1
    }
  })()).rejects.toMatchObject({ code: "not_configured" })
  expect(requests).toBe(0)
})

test("activates an official preset from credentialRef at the request boundary", async () => {
  process.env.NEXUM_TEST_OPENAI_KEY = "openai-test-key"
  const config = createNexumModelConfigStore()
  await config.update({ adapterID: "openai", presetID: "openai-gpt-6.3-astra", protocol: "responses", baseUrl: "https://api.openai.com/v1", model: "gpt-6.3-astra", credentialRef: "NEXUM_TEST_OPENAI_KEY" })
  const protocolRegistry = createNexumIntegrationProtocolRegistry()
  let authorization = ""
  const adapterRegistry = createNexumOfficialModelAdapterRegistry({ protocolRegistry, fetch: async (input, init) => {
    authorization = new Request(String(input), init).headers.get("authorization") ?? ""
    return Response.json({ id: "resp_test", status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "ok" }] }], usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } })
  } })
  const port = createNexumConfiguredModelPort({
    config,
    registry: protocolRegistry,
    adapterRegistry,
  })

  for await (const _chunk of port.prompt({ sessionID: "session", text: "你好" })) {
    void _chunk
  }
  expect(authorization).toBe("Bearer openai-test-key")
})

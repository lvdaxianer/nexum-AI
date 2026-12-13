import { afterEach, expect, test } from "bun:test"
import { createNexumModelConfigStore } from "../../nexum-persistence/src/model-config.ts"
import { createNexumConfiguredModelPort, createNexumIntegrationProtocolRegistry, createNexumOfficialModelAdapterRegistry } from "../src/model-adapters/index.ts"

afterEach(() => {
  delete process.env.NEXUM_TEST_OPENAI_KEY
})

test("registers the official adapters through the model-adapters runtime", () => {
  const protocolRegistry = createNexumIntegrationProtocolRegistry()
  const registry = createNexumOfficialModelAdapterRegistry({ protocolRegistry })

  expect(registry.list()).toEqual(["default", "openai", "anthropic", "deepseek", "moonshot", "qwen", "glm", "minimax", "mistral", "gemini"])
  expect(registry.resolve("openai").presets.map((preset) => preset.id)).toContain("openai-gpt-6.3-astra")
  expect(registry.resolve("anthropic").presets).toHaveLength(6)
  expect(registry.resolve("anthropic").presets.every((preset) => preset.protocol === "messages")).toBe(true)
})

test("publishes the first official model batch with safe metadata", () => {
  const registry = createNexumOfficialModelAdapterRegistry({ protocolRegistry: createNexumIntegrationProtocolRegistry() })
  const expectedPresetIDs = [
    "qwen-qwen4-max", "qwen-qwen3.7-plus", "qwen-qwen3.8-flash", "qwen-qwen3.8-max", "qwen-qwen3.7-max", "qwen-qwen3.6-flash",
    "glm-glm-5.4", "glm-glm-5.3", "glm-glm-5.3-flash", "glm-glm-5.3-flashx", "glm-glm-5.3-flashx-legal", "glm-glm-5-turbo", "glm-glm-4.6",
    "minimax-minimax-m4", "minimax-minimax-m3.1-flash", "minimax-minimax-m3", "minimax-minimax-m2.5",
    "mistral-mistral-large-4-0", "mistral-mistral-small-2603", "mistral-mistral-medium-3-5", "mistral-magistral-small-latest", "mistral-mistral-large-2512", "mistral-devstral-2512", "mistral-magistral-medium-2509",
    "gemini-gemini-3.8-flash", "gemini-gemini-3.7-flash", "gemini-gemini-3.5-flash", "gemini-gemini-3.5-flash-lite", "gemini-gemini-3.1-pro-preview",
  ]
  const presets = ["qwen", "glm", "minimax", "mistral", "gemini"].flatMap((adapterID) => registry.resolve(adapterID).presets)

  expect(presets.map((preset) => preset.id)).toEqual(expectedPresetIDs)
  expect(presets.every((preset) => preset.protocol === "chat-completions")).toBe(true)
  expect(presets.every((preset) => preset.credentialRequired && preset.outputModalities.includes("text"))).toBe(true)
  expect(presets.filter((preset) => preset.modelType === "multimodal-generation").length).toBeGreaterThan(0)
  expect(Object.fromEntries(["qwen", "glm", "minimax", "mistral", "gemini"].map((adapterID) => [adapterID, registry.resolve(adapterID).presets[0]?.baseUrl]))).toEqual({
    qwen: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    glm: "https://open.bigmodel.cn/api/paas/v4",
    minimax: "https://api.minimaxi.com/v1",
    mistral: "https://api.mistral.ai/v1",
    gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
  })
})

test("publishes the complete 50-model official catalog", () => {
  const registry = createNexumOfficialModelAdapterRegistry({ protocolRegistry: createNexumIntegrationProtocolRegistry() })
  const expectedPresetIDs = [
    "openai-gpt-6.3-astra", "openai-gpt-6.2-sol", "openai-gpt-6.2-astra", "openai-gpt-6.1-terra", "openai-gpt-6.1-sol", "openai-gpt-6-astra", "openai-gpt-6-sol", "openai-gpt-6-luna", "openai-gpt-5.6-luna",
    "anthropic-claude-opus-5-5", "anthropic-claude-sonnet-5-5", "anthropic-claude-fable-5", "anthropic-claude-opus-5", "anthropic-claude-sonnet-5", "anthropic-claude-haiku-4-5",
    "deepseek-flash", "deepseek-v4-pro",
    "kimi-k2.6", "kimi-k3", "kimi-k3.1-pro", "kimi-k3.1-pro-highspeed",
    "qwen-qwen4-max", "qwen-qwen3.7-plus", "qwen-qwen3.8-flash", "qwen-qwen3.8-max", "qwen-qwen3.7-max", "qwen-qwen3.6-flash",
    "glm-glm-5.4", "glm-glm-5.3", "glm-glm-5.3-flash", "glm-glm-5.3-flashx", "glm-glm-5.3-flashx-legal", "glm-glm-5-turbo", "glm-glm-4.6",
    "minimax-minimax-m4", "minimax-minimax-m3.1-flash", "minimax-minimax-m3", "minimax-minimax-m2.5",
    "mistral-mistral-large-4-0", "mistral-mistral-small-2603", "mistral-mistral-medium-3-5", "mistral-magistral-small-latest", "mistral-mistral-large-2512", "mistral-devstral-2512", "mistral-magistral-medium-2509",
    "gemini-gemini-3.8-flash", "gemini-gemini-3.7-flash", "gemini-gemini-3.5-flash", "gemini-gemini-3.5-flash-lite", "gemini-gemini-3.1-pro-preview",
  ]
  const presets = ["openai", "anthropic", "deepseek", "moonshot", "qwen", "glm", "minimax", "mistral", "gemini"].flatMap((adapterID) => registry.resolve(adapterID).presets)

  expect(presets.map((preset) => preset.id)).toEqual(expectedPresetIDs)
  expect(new Set(presets.map((preset) => preset.id)).size).toBe(50)
  expect(presets.every((preset) => preset.credentialRequired && preset.outputModalities.includes("text"))).toBe(true)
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

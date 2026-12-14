import { expect, test } from "bun:test"
import {
  listNexumOfficialProviderProfiles,
  NEXUM_OFFICIAL_PROVIDER_PROFILES,
} from "../src/model-adapters/provider-profiles.ts"

test("publishes the first-party provider profiles and safe presets", () => {
  const profiles = listNexumOfficialProviderProfiles()
  expect(profiles).toEqual(NEXUM_OFFICIAL_PROVIDER_PROFILES)
  expect(profiles.map((profile) => profile.providerID)).toEqual(["openai", "anthropic", "deepseek", "moonshot", "qwen", "glm", "minimax", "mistral", "gemini"])
  expect(profiles.flatMap((profile) => profile.presets)).toHaveLength(50)
  expect(profiles.flatMap((profile) => profile.presets).map((preset) => preset.model)).toEqual([
    "gpt-6.3-astra", "gpt-6.2-sol", "gpt-6.2-astra", "gpt-6.1-terra", "gpt-6.1-sol", "gpt-6-astra", "gpt-6-sol", "gpt-6-luna", "gpt-5.6-luna",
    "claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5", "claude-opus-5", "claude-sonnet-5", "claude-haiku-4-5",
    "deepseek-flash", "deepseek-v4-pro",
    "kimi-k2.6", "kimi-k3", "kimi-k3.1-pro", "kimi-k3.1-pro-highspeed",
    "qwen4-max", "qwen3.7-plus", "qwen3.8-flash", "qwen3.8-max", "qwen3.7-max", "qwen3.6-flash",
    "glm-5.4", "glm-5.3", "glm-5.3-flash", "glm-5.3-flashx", "glm-5.3-flashx-legal", "glm-5-turbo", "glm-4.6",
    "MiniMax-M4", "MiniMax-M3.1-Flash", "MiniMax-M3", "MiniMax-M2.5",
    "mistral-large-4-0", "mistral-small-2603", "mistral-medium-3-5", "magistral-small-latest", "mistral-large-2512", "devstral-2512", "magistral-medium-2509",
    "gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.1-pro-preview",
  ])

  for (const profile of profiles) {
    expect(profile.baseUrl).toMatch(/^https:\/\//)
    expect(profile.credentialHeader.length).toBeGreaterThan(0)
    expect(profile.presets.length).toBeGreaterThan(0)
    for (const preset of profile.presets) {
      expect(preset.adapterID).toBe(profile.adapterID)
      expect(preset.protocol).toBe(profile.protocol)
      expect(preset.baseUrl).toBe(profile.baseUrl)
      expect(preset.model).not.toBe("")
      expect(preset.modelType).toMatch(/-generation$/)
      expect(preset.inputModalities.length).toBeGreaterThan(0)
      expect(preset.outputModalities.length).toBeGreaterThan(0)
      expect(preset.capabilities.length).toBeGreaterThan(0)
      expect(preset.credentialRequired).toBe(true)
      expect(Object.keys(preset).some((key) => key !== "credentialRequired" && key !== "maxOutputTokens" && /credential|secret|token|authorization|header|password|key/i.test(key))).toBe(false)
    }
  }
})

test("keeps the official preset definitions immutable to callers", () => {
  const profiles = listNexumOfficialProviderProfiles()
  const firstPreset = profiles[0].presets[0]
  expect(firstPreset.id).toBe("openai-gpt-6.3-astra")
  expect(Object.isFrozen(firstPreset)).toBe(true)
  expect(Object.isFrozen(firstPreset.inputModalities)).toBe(true)
  expect(Object.isFrozen(firstPreset.outputModalities)).toBe(true)
  expect(Object.isFrozen(firstPreset.capabilities)).toBe(true)
  expect(listNexumOfficialProviderProfiles()[0].presets[0]).toEqual(firstPreset)
})

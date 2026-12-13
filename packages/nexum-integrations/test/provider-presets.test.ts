import { expect, test } from "bun:test"
import {
  listNexumOfficialProviderProfiles,
  NEXUM_OFFICIAL_PROVIDER_PROFILES,
} from "../src/model-adapters/provider-profiles.ts"

test("publishes the first-party provider profiles and safe presets", () => {
  const profiles = listNexumOfficialProviderProfiles()
  expect(profiles).toEqual(NEXUM_OFFICIAL_PROVIDER_PROFILES)
  expect(profiles.map((profile) => profile.providerID)).toEqual(["openai", "anthropic", "deepseek", "moonshot"])
  expect(profiles.flatMap((profile) => profile.presets).length).toBeGreaterThanOrEqual(6)
  expect(profiles.flatMap((profile) => profile.presets).map((preset) => preset.model)).toEqual([
    "gpt-6.3-astra",
    "gpt-6.2-sol",
    "claude-opus-5-5",
    "claude-sonnet-5-5",
    "deepseek-flash",
    "deepseek-v4-pro",
    "kimi-k2.6",
    "kimi-k3",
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
      expect(Object.keys(preset).some((key) => key !== "credentialRequired" && /credential|secret|token|authorization|header|password|key/i.test(key))).toBe(false)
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

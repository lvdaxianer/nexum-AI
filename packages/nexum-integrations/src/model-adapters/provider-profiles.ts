/** 官方 Provider profile 与安全模型预设。 */

import type { NexumModelPreset } from "@nexum/core"
import { NEXUM_DEFAULT_MESSAGES_MAX_TOKENS } from "../messages.ts"
import type { MessagesProtocolProfile } from "../messages.ts"

/**
 * Integration 层的官方 Provider profile。
 *
 * Profile 可以包含请求边界所需的鉴权字段名，但不包含任何凭证值。
 */
export interface NexumModelProviderProfile {
  readonly providerID: string
  readonly displayName: string
  readonly adapterID: string
  readonly protocol: string
  readonly baseUrl: string
  readonly credentialHeader: string
  readonly credentialPrefix?: string
  readonly messagesProfile?: MessagesProtocolProfile
  readonly presets: readonly NexumModelPreset[]
}

const OPENAI_BASE_URL = "https://api.openai.com/v1"
const ANTHROPIC_BASE_URL = "https://api.anthropic.com"
const DEEPSEEK_BASE_URL = "https://api.deepseek.com"
const MOONSHOT_BASE_URL = "https://api.moonshot.cn/v1"

const OPENAI_PRESETS = Object.freeze([
  createPreset({ id: "openai-gpt-6.3-astra", adapterID: "openai", protocol: "responses", baseUrl: OPENAI_BASE_URL, model: "gpt-6.3-astra", displayName: "GPT-6.3 Astra", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "openai-gpt-6.2-sol", adapterID: "openai", protocol: "responses", baseUrl: OPENAI_BASE_URL, model: "gpt-6.2-sol", displayName: "GPT-6.2 Sol", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
])

const ANTHROPIC_PRESETS = Object.freeze([
  createPreset({ id: "anthropic-claude-opus-5-5", adapterID: "anthropic", protocol: "messages", baseUrl: ANTHROPIC_BASE_URL, model: "claude-opus-5-5", displayName: "Claude Opus 5.5", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "anthropic-claude-sonnet-5-5", adapterID: "anthropic", protocol: "messages", baseUrl: ANTHROPIC_BASE_URL, model: "claude-sonnet-5-5", displayName: "Claude Sonnet 5.5", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
])

const DEEPSEEK_PRESETS = Object.freeze([
  createPreset({ id: "deepseek-flash", adapterID: "deepseek", protocol: "responses", baseUrl: DEEPSEEK_BASE_URL, model: "deepseek-flash", displayName: "DeepSeek Flash", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "deepseek-v4-pro", adapterID: "deepseek", protocol: "responses", baseUrl: DEEPSEEK_BASE_URL, model: "deepseek-v4-pro", displayName: "DeepSeek V4 Pro", modelType: "text-generation", inputModalities: ["text"], capabilities: ["text", "reasoning", "tool_calling", "streaming"] }),
])

const MOONSHOT_PRESETS = Object.freeze([
  createPreset({ id: "kimi-k2.6", adapterID: "moonshot", protocol: "chat-completions", baseUrl: MOONSHOT_BASE_URL, model: "kimi-k2.6", displayName: "Kimi K2.6", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "kimi-k3", adapterID: "moonshot", protocol: "chat-completions", baseUrl: MOONSHOT_BASE_URL, model: "kimi-k3", displayName: "Kimi K3", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
])

const ANTHROPIC_MESSAGES_PROFILE: MessagesProtocolProfile = Object.freeze({
  endpointPath: "/v1/messages",
  credentialHeader: "x-api-key",
  headers: Object.freeze({ "anthropic-version": "2023-06-01" }),
  maxTokens: NEXUM_DEFAULT_MESSAGES_MAX_TOKENS,
  defaultBaseUrl: ANTHROPIC_BASE_URL,
})

/** 官方 Provider profile 的稳定集合。 */
export const NEXUM_OFFICIAL_PROVIDER_PROFILES: readonly NexumModelProviderProfile[] = Object.freeze([
  Object.freeze({ providerID: "openai", displayName: "OpenAI", adapterID: "openai", protocol: "responses", baseUrl: OPENAI_BASE_URL, credentialHeader: "authorization", credentialPrefix: "Bearer ", presets: OPENAI_PRESETS }),
  Object.freeze({ providerID: "anthropic", displayName: "Anthropic", adapterID: "anthropic", protocol: "messages", baseUrl: ANTHROPIC_BASE_URL, credentialHeader: "x-api-key", messagesProfile: ANTHROPIC_MESSAGES_PROFILE, presets: ANTHROPIC_PRESETS }),
  Object.freeze({ providerID: "deepseek", displayName: "DeepSeek", adapterID: "deepseek", protocol: "responses", baseUrl: DEEPSEEK_BASE_URL, credentialHeader: "authorization", credentialPrefix: "Bearer ", presets: DEEPSEEK_PRESETS }),
  Object.freeze({ providerID: "moonshot", displayName: "Moonshot / Kimi", adapterID: "moonshot", protocol: "chat-completions", baseUrl: MOONSHOT_BASE_URL, credentialHeader: "authorization", credentialPrefix: "Bearer ", presets: MOONSHOT_PRESETS }),
])

/**
 * 返回官方 Provider profile。
 *
 * @returns 只包含安全元数据的官方 profile 集合
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
export function listNexumOfficialProviderProfiles(): readonly NexumModelProviderProfile[] {
  return NEXUM_OFFICIAL_PROVIDER_PROFILES
}

/** 创建不携带凭证的官方模型预设。 */
function createPreset(input: {
  readonly id: string
  readonly adapterID: string
  readonly protocol: string
  readonly baseUrl: string
  readonly model: string
  readonly displayName: string
  readonly modelType: NexumModelPreset["modelType"]
  readonly inputModalities: NexumModelPreset["inputModalities"]
  readonly capabilities: NexumModelPreset["capabilities"]
}): NexumModelPreset {
  const inputModalities = Object.freeze([...input.inputModalities])
  const capabilities = Object.freeze([...input.capabilities])
  return Object.freeze({
    ...input,
    inputModalities,
    capabilities,
    outputModalities: Object.freeze(["text"] as const),
    credentialRequired: true,
  })
}

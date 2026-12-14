/** 官方 Provider profile 与安全模型预设。 */

import type { NexumModelPreset } from "@nexum/core"
import type { MessagesProtocolProfile } from "../messages.ts"

const NEXUM_DEFAULT_MESSAGES_MAX_TOKENS = 8_192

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
const QWEN_BASE_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1"
const GLM_BASE_URL = "https://open.bigmodel.cn/api/paas/v4"
const MINIMAX_BASE_URL = "https://api.minimaxi.com/v1"
const MISTRAL_BASE_URL = "https://api.mistral.ai/v1"
const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai"

const NEXUM_OFFICIAL_MODEL_CAPACITY: Readonly<Record<string, { readonly contextWindow: number; readonly maxOutputTokens?: number }>> = {
  "gpt-6.3-astra": { contextWindow: 1_050_000, maxOutputTokens: 128_000 },
  "gpt-6.2-sol": { contextWindow: 1_050_000, maxOutputTokens: 128_000 },
  "gpt-6.2-astra": { contextWindow: 1_050_000, maxOutputTokens: 128_000 },
  "gpt-6.1-terra": { contextWindow: 1_050_000, maxOutputTokens: 128_000 },
  "gpt-6.1-sol": { contextWindow: 1_050_000, maxOutputTokens: 128_000 },
  "gpt-6-astra": { contextWindow: 1_050_000, maxOutputTokens: 128_000 },
  "gpt-6-sol": { contextWindow: 1_050_000, maxOutputTokens: 128_000 },
  "gpt-6-luna": { contextWindow: 1_050_000, maxOutputTokens: 128_000 },
  "gpt-5.6-luna": { contextWindow: 1_050_000, maxOutputTokens: 128_000 },
  "claude-opus-5-5": { contextWindow: 1_000_000, maxOutputTokens: 128_000 },
  "claude-sonnet-5-5": { contextWindow: 1_000_000, maxOutputTokens: 128_000 },
  "claude-fable-5": { contextWindow: 1_000_000, maxOutputTokens: 128_000 },
  "claude-opus-5": { contextWindow: 1_000_000, maxOutputTokens: 128_000 },
  "claude-sonnet-5": { contextWindow: 1_000_000, maxOutputTokens: 128_000 },
  "claude-haiku-4-5": { contextWindow: 200_000, maxOutputTokens: 64_000 },
  "deepseek-flash": { contextWindow: 1_048_576, maxOutputTokens: 393_216 },
  "deepseek-v4-pro": { contextWindow: 1_048_576, maxOutputTokens: 393_216 },
  "kimi-k3": { contextWindow: 1_000_000 },
  "kimi-k3.1-pro": { contextWindow: 1_000_000 },
  "kimi-k3.1-pro-highspeed": { contextWindow: 1_000_000 },
  "qwen4-max": { contextWindow: 1_000_000, maxOutputTokens: 262_144 },
  "qwen3.7-plus": { contextWindow: 1_000_000, maxOutputTokens: 128_000 },
  "qwen3.8-flash": { contextWindow: 1_000_000, maxOutputTokens: 128_000 },
  "qwen3.8-max": { contextWindow: 1_000_000, maxOutputTokens: 128_000 },
  "qwen3.7-max": { contextWindow: 1_000_000 },
  "qwen3.6-flash": { contextWindow: 1_000_000 },
  "glm-5.4": { contextWindow: 1_000_000, maxOutputTokens: 128_000 },
  "glm-5.3": { contextWindow: 1_000_000, maxOutputTokens: 128_000 },
  "glm-5.3-flash": { contextWindow: 1_000_000, maxOutputTokens: 128_000 },
  "glm-5.3-flashx": { contextWindow: 1_000_000, maxOutputTokens: 128_000 },
  "glm-5.3-flashx-legal": { contextWindow: 1_000_000, maxOutputTokens: 128_000 },
  "MiniMax-M4": { contextWindow: 1_048_576 },
  "MiniMax-M3.1-Flash": { contextWindow: 1_000_000 },
  "MiniMax-M3": { contextWindow: 1_000_000 },
  "MiniMax-M2.5": { contextWindow: 1_000_000 },
  "mistral-large-4-0": { contextWindow: 1_000_000 },
  "mistral-small-2603": { contextWindow: 256_000 },
  "mistral-medium-3-5": { contextWindow: 256_000 },
  "magistral-small-latest": { contextWindow: 128_000 },
  "mistral-large-2512": { contextWindow: 256_000 },
  "devstral-2512": { contextWindow: 256_000 },
  "magistral-medium-2509": { contextWindow: 128_000 },
  "gemini-3.8-flash": { contextWindow: 1_048_576, maxOutputTokens: 65_536 },
  "gemini-3.7-flash": { contextWindow: 1_048_576, maxOutputTokens: 65_536 },
  "gemini-3.5-flash": { contextWindow: 1_048_576, maxOutputTokens: 65_536 },
  "gemini-3.5-flash-lite": { contextWindow: 1_048_576, maxOutputTokens: 65_536 },
  "gemini-3.1-pro-preview": { contextWindow: 1_048_576, maxOutputTokens: 65_536 },
}

const OPENAI_PRESETS = Object.freeze([
  createPreset({ id: "openai-gpt-6.3-astra", adapterID: "openai", protocol: "responses", baseUrl: OPENAI_BASE_URL, model: "gpt-6.3-astra", displayName: "GPT-6.3 Astra", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "openai-gpt-6.2-sol", adapterID: "openai", protocol: "responses", baseUrl: OPENAI_BASE_URL, model: "gpt-6.2-sol", displayName: "GPT-6.2 Sol", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "openai-gpt-6.2-astra", adapterID: "openai", protocol: "responses", baseUrl: OPENAI_BASE_URL, model: "gpt-6.2-astra", displayName: "GPT-6.2 Astra", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "openai-gpt-6.1-terra", adapterID: "openai", protocol: "responses", baseUrl: OPENAI_BASE_URL, model: "gpt-6.1-terra", displayName: "GPT-6.1 Terra", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "openai-gpt-6.1-sol", adapterID: "openai", protocol: "responses", baseUrl: OPENAI_BASE_URL, model: "gpt-6.1-sol", displayName: "GPT-6.1 Sol", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "openai-gpt-6-astra", adapterID: "openai", protocol: "responses", baseUrl: OPENAI_BASE_URL, model: "gpt-6-astra", displayName: "GPT-6 Astra", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "openai-gpt-6-sol", adapterID: "openai", protocol: "responses", baseUrl: OPENAI_BASE_URL, model: "gpt-6-sol", displayName: "GPT-6 Sol", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "openai-gpt-6-luna", adapterID: "openai", protocol: "responses", baseUrl: OPENAI_BASE_URL, model: "gpt-6-luna", displayName: "GPT-6 Luna", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "openai-gpt-5.6-luna", adapterID: "openai", protocol: "responses", baseUrl: OPENAI_BASE_URL, model: "gpt-5.6-luna", displayName: "GPT-5.6 Luna", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
])

const ANTHROPIC_PRESETS = Object.freeze([
  createPreset({ id: "anthropic-claude-opus-5-5", adapterID: "anthropic", protocol: "messages", baseUrl: ANTHROPIC_BASE_URL, model: "claude-opus-5-5", displayName: "Claude Opus 5.5", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "anthropic-claude-sonnet-5-5", adapterID: "anthropic", protocol: "messages", baseUrl: ANTHROPIC_BASE_URL, model: "claude-sonnet-5-5", displayName: "Claude Sonnet 5.5", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "anthropic-claude-fable-5", adapterID: "anthropic", protocol: "messages", baseUrl: ANTHROPIC_BASE_URL, model: "claude-fable-5", displayName: "Claude Fable 5", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "anthropic-claude-opus-5", adapterID: "anthropic", protocol: "messages", baseUrl: ANTHROPIC_BASE_URL, model: "claude-opus-5", displayName: "Claude Opus 5", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "anthropic-claude-sonnet-5", adapterID: "anthropic", protocol: "messages", baseUrl: ANTHROPIC_BASE_URL, model: "claude-sonnet-5", displayName: "Claude Sonnet 5", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "anthropic-claude-haiku-4-5", adapterID: "anthropic", protocol: "messages", baseUrl: ANTHROPIC_BASE_URL, model: "claude-haiku-4-5", displayName: "Claude Haiku 4.5", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
])

const DEEPSEEK_PRESETS = Object.freeze([
  createPreset({ id: "deepseek-flash", adapterID: "deepseek", protocol: "responses", baseUrl: DEEPSEEK_BASE_URL, model: "deepseek-flash", displayName: "DeepSeek Flash", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "deepseek-v4-pro", adapterID: "deepseek", protocol: "responses", baseUrl: DEEPSEEK_BASE_URL, model: "deepseek-v4-pro", displayName: "DeepSeek V4 Pro", modelType: "text-generation", inputModalities: ["text"], capabilities: ["text", "reasoning", "tool_calling", "streaming"] }),
])

const MOONSHOT_PRESETS = Object.freeze([
  createPreset({ id: "kimi-k2.6", adapterID: "moonshot", protocol: "chat-completions", baseUrl: MOONSHOT_BASE_URL, model: "kimi-k2.6", displayName: "Kimi K2.6", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "kimi-k3", adapterID: "moonshot", protocol: "chat-completions", baseUrl: MOONSHOT_BASE_URL, model: "kimi-k3", displayName: "Kimi K3", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "kimi-k3.1-pro", adapterID: "moonshot", protocol: "chat-completions", baseUrl: MOONSHOT_BASE_URL, model: "kimi-k3.1-pro", displayName: "Kimi K3.1 Pro", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "kimi-k3.1-pro-highspeed", adapterID: "moonshot", protocol: "chat-completions", baseUrl: MOONSHOT_BASE_URL, model: "kimi-k3.1-pro-highspeed", displayName: "Kimi K3.1 Pro HighSpeed", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
])

const QWEN_PRESETS = Object.freeze([
  createPreset({ id: "qwen-qwen4-max", adapterID: "qwen", protocol: "chat-completions", baseUrl: QWEN_BASE_URL, model: "qwen4-max", displayName: "Qwen 4 Max", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "qwen-qwen3.7-plus", adapterID: "qwen", protocol: "chat-completions", baseUrl: QWEN_BASE_URL, model: "qwen3.7-plus", displayName: "Qwen 3.7 Plus", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "qwen-qwen3.8-flash", adapterID: "qwen", protocol: "chat-completions", baseUrl: QWEN_BASE_URL, model: "qwen3.8-flash", displayName: "Qwen 3.8 Flash", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "qwen-qwen3.8-max", adapterID: "qwen", protocol: "chat-completions", baseUrl: QWEN_BASE_URL, model: "qwen3.8-max", displayName: "Qwen 3.8 Max", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "qwen-qwen3.7-max", adapterID: "qwen", protocol: "chat-completions", baseUrl: QWEN_BASE_URL, model: "qwen3.7-max", displayName: "Qwen 3.7 Max", modelType: "text-generation", inputModalities: ["text"], capabilities: ["text", "reasoning", "tool_calling", "streaming"] }),
  createPreset({ id: "qwen-qwen3.6-flash", adapterID: "qwen", protocol: "chat-completions", baseUrl: QWEN_BASE_URL, model: "qwen3.6-flash", displayName: "Qwen 3.6 Flash", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
])

const GLM_PRESETS = Object.freeze([
  createPreset({ id: "glm-glm-5.4", adapterID: "glm", protocol: "chat-completions", baseUrl: GLM_BASE_URL, model: "glm-5.4", displayName: "GLM 5.4", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "glm-glm-5.3", adapterID: "glm", protocol: "chat-completions", baseUrl: GLM_BASE_URL, model: "glm-5.3", displayName: "GLM 5.3", modelType: "text-generation", inputModalities: ["text"], capabilities: ["text", "reasoning", "tool_calling", "streaming"] }),
  createPreset({ id: "glm-glm-5.3-flash", adapterID: "glm", protocol: "chat-completions", baseUrl: GLM_BASE_URL, model: "glm-5.3-flash", displayName: "GLM 5.3 Flash", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "glm-glm-5.3-flashx", adapterID: "glm", protocol: "chat-completions", baseUrl: GLM_BASE_URL, model: "glm-5.3-flashx", displayName: "GLM 5.3 FlashX", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "glm-glm-5.3-flashx-legal", adapterID: "glm", protocol: "chat-completions", baseUrl: GLM_BASE_URL, model: "glm-5.3-flashx-legal", displayName: "GLM 5.3 FlashX Legal", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "glm-glm-5-turbo", adapterID: "glm", protocol: "chat-completions", baseUrl: GLM_BASE_URL, model: "glm-5-turbo", displayName: "GLM 5 Turbo", modelType: "text-generation", inputModalities: ["text"], capabilities: ["text", "reasoning", "tool_calling", "streaming"] }),
  createPreset({ id: "glm-glm-4.6", adapterID: "glm", protocol: "chat-completions", baseUrl: GLM_BASE_URL, model: "glm-4.6", displayName: "GLM 4.6", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
])

const MINIMAX_PRESETS = Object.freeze([
  createPreset({ id: "minimax-minimax-m4", adapterID: "minimax", protocol: "chat-completions", baseUrl: MINIMAX_BASE_URL, model: "MiniMax-M4", displayName: "MiniMax M4", modelType: "text-generation", inputModalities: ["text"], capabilities: ["text", "reasoning", "tool_calling", "streaming"] }),
  createPreset({ id: "minimax-minimax-m3.1-flash", adapterID: "minimax", protocol: "chat-completions", baseUrl: MINIMAX_BASE_URL, model: "MiniMax-M3.1-Flash", displayName: "MiniMax M3.1 Flash", modelType: "text-generation", inputModalities: ["text"], capabilities: ["text", "reasoning", "tool_calling", "streaming"] }),
  createPreset({ id: "minimax-minimax-m3", adapterID: "minimax", protocol: "chat-completions", baseUrl: MINIMAX_BASE_URL, model: "MiniMax-M3", displayName: "MiniMax M3", modelType: "text-generation", inputModalities: ["text"], capabilities: ["text", "reasoning", "tool_calling", "streaming"] }),
  createPreset({ id: "minimax-minimax-m2.5", adapterID: "minimax", protocol: "chat-completions", baseUrl: MINIMAX_BASE_URL, model: "MiniMax-M2.5", displayName: "MiniMax M2.5", modelType: "text-generation", inputModalities: ["text"], capabilities: ["text", "reasoning", "tool_calling", "streaming"] }),
])

const MISTRAL_PRESETS = Object.freeze([
  createPreset({ id: "mistral-mistral-large-4-0", adapterID: "mistral", protocol: "chat-completions", baseUrl: MISTRAL_BASE_URL, model: "mistral-large-4-0", displayName: "Mistral Large 4", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "mistral-mistral-small-2603", adapterID: "mistral", protocol: "chat-completions", baseUrl: MISTRAL_BASE_URL, model: "mistral-small-2603", displayName: "Mistral Small 4", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "mistral-mistral-medium-3-5", adapterID: "mistral", protocol: "chat-completions", baseUrl: MISTRAL_BASE_URL, model: "mistral-medium-3-5", displayName: "Mistral Medium 3.5", modelType: "text-generation", inputModalities: ["text"], capabilities: ["text", "reasoning", "tool_calling", "streaming"] }),
  createPreset({ id: "mistral-magistral-small-latest", adapterID: "mistral", protocol: "chat-completions", baseUrl: MISTRAL_BASE_URL, model: "magistral-small-latest", displayName: "Magistral Small", modelType: "text-generation", inputModalities: ["text"], capabilities: ["text", "reasoning", "tool_calling", "streaming"] }),
  createPreset({ id: "mistral-mistral-large-2512", adapterID: "mistral", protocol: "chat-completions", baseUrl: MISTRAL_BASE_URL, model: "mistral-large-2512", displayName: "Mistral Large 3", modelType: "text-generation", inputModalities: ["text"], capabilities: ["text", "reasoning", "tool_calling", "streaming"] }),
  createPreset({ id: "mistral-devstral-2512", adapterID: "mistral", protocol: "chat-completions", baseUrl: MISTRAL_BASE_URL, model: "devstral-2512", displayName: "Devstral 2", modelType: "text-generation", inputModalities: ["text"], capabilities: ["text", "reasoning", "tool_calling", "streaming"] }),
  createPreset({ id: "mistral-magistral-medium-2509", adapterID: "mistral", protocol: "chat-completions", baseUrl: MISTRAL_BASE_URL, model: "magistral-medium-2509", displayName: "Magistral Medium", modelType: "text-generation", inputModalities: ["text"], capabilities: ["text", "reasoning", "tool_calling", "streaming"] }),
])

const GEMINI_PRESETS = Object.freeze([
  createPreset({ id: "gemini-gemini-3.8-flash", adapterID: "gemini", protocol: "chat-completions", baseUrl: GEMINI_BASE_URL, model: "gemini-3.8-flash", displayName: "Gemini 3.8 Flash", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "gemini-gemini-3.7-flash", adapterID: "gemini", protocol: "chat-completions", baseUrl: GEMINI_BASE_URL, model: "gemini-3.7-flash", displayName: "Gemini 3.7 Flash", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "gemini-gemini-3.5-flash", adapterID: "gemini", protocol: "chat-completions", baseUrl: GEMINI_BASE_URL, model: "gemini-3.5-flash", displayName: "Gemini 3.5 Flash", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "gemini-gemini-3.5-flash-lite", adapterID: "gemini", protocol: "chat-completions", baseUrl: GEMINI_BASE_URL, model: "gemini-3.5-flash-lite", displayName: "Gemini 3.5 Flash-Lite", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
  createPreset({ id: "gemini-gemini-3.1-pro-preview", adapterID: "gemini", protocol: "chat-completions", baseUrl: GEMINI_BASE_URL, model: "gemini-3.1-pro-preview", displayName: "Gemini 3.1 Pro Preview", modelType: "multimodal-generation", inputModalities: ["text", "image"], capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"] }),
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
  Object.freeze({ providerID: "qwen", displayName: "Qwen / DashScope", adapterID: "qwen", protocol: "chat-completions", baseUrl: QWEN_BASE_URL, credentialHeader: "authorization", credentialPrefix: "Bearer ", presets: QWEN_PRESETS }),
  Object.freeze({ providerID: "glm", displayName: "智谱 GLM", adapterID: "glm", protocol: "chat-completions", baseUrl: GLM_BASE_URL, credentialHeader: "authorization", credentialPrefix: "Bearer ", presets: GLM_PRESETS }),
  Object.freeze({ providerID: "minimax", displayName: "MiniMax", adapterID: "minimax", protocol: "chat-completions", baseUrl: MINIMAX_BASE_URL, credentialHeader: "authorization", credentialPrefix: "Bearer ", presets: MINIMAX_PRESETS }),
  Object.freeze({ providerID: "mistral", displayName: "Mistral", adapterID: "mistral", protocol: "chat-completions", baseUrl: MISTRAL_BASE_URL, credentialHeader: "authorization", credentialPrefix: "Bearer ", presets: MISTRAL_PRESETS }),
  Object.freeze({ providerID: "gemini", displayName: "Google Gemini", adapterID: "gemini", protocol: "chat-completions", baseUrl: GEMINI_BASE_URL, credentialHeader: "authorization", credentialPrefix: "Bearer ", presets: GEMINI_PRESETS }),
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
    ...(NEXUM_OFFICIAL_MODEL_CAPACITY[input.model] ?? {}),
    inputModalities,
    capabilities,
    outputModalities: Object.freeze(["text"] as const),
    credentialRequired: true,
  })
}

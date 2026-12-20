/**
 * Nexum Integration 的 Messages 协议实现。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */

import type {
  ModelInputAttachment,
  ModelMessage,
  ModelPort,
  ModelPrompt,
  ModelReplayState,
  NexumFetch,
  NexumModelErrorCode,
  NexumModelProtocol,
  NexumModelProtocolOptions,
  NexumModelSnapshot,
  NexumContextTokenEstimate,
} from "@nexum/core"
import { createHash } from "node:crypto"
import {
  NEXUM_DEFAULT_MODEL_ADAPTER_ID,
  NEXUM_DEFAULT_MODEL_PRESET_ID,
  NEXUM_DEFAULT_MODEL_PROTOCOL,
  NexumModelError,
  isModelImageAttachment,
} from "@nexum/core"
import { estimateSerializedNexumPrompt, prepareNexumPromptForSerialization } from "./model-adapters/context-token-estimator.ts"
import { isRecord } from "./messages-helpers.ts"
import { readMessagesResult } from "./messages-response.ts"
import { readStreamedMessagesResult } from "./messages-stream.ts"

/**
 * Messages 协议的稳定标识。
 */
export const NEXUM_MESSAGES_PROTOCOL = "messages" as const

/**
 * DeepSeek Messages 兼容端点的默认地址。
 */
export const NEXUM_DEEPSEEK_MESSAGES_BASE_URL = "https://api.deepseek.com/anthropic" as const

/**
 * Messages 协议默认发送的最大输出 token 数。
 */
export const NEXUM_DEFAULT_MESSAGES_MAX_TOKENS = 8_192 as const

/**
 * DeepSeek Messages 支持的 reasoning effort 档位。
 */
export type DeepSeekMessagesReasoningEffort = "low" | "medium" | "high"

/**
 * Messages 协议的线格式和认证配置。
 */
export interface MessagesProtocolProfile {
  readonly endpointPath: string
  readonly credentialHeader: string
  readonly credentialPrefix?: string
  readonly headers?: Readonly<Record<string, string>>
  readonly maxTokens: number
  readonly requestBody?: Readonly<Record<string, unknown>>
  readonly defaultBaseUrl?: string
}

/**
 * Messages 协议创建 ModelPort 时的运行时依赖。
 */
export interface MessagesModelPortOptions extends NexumModelProtocolOptions {
  readonly profile: MessagesProtocolProfile
}

/**
 * 创建 DeepSeek Messages 配置剖面。
 *
 * @param options - 可选的 DeepSeek 推理强度
 * @returns DeepSeek Messages 协议剖面
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
export function createDeepSeekMessagesProfile(options: { readonly reasoningEffort?: DeepSeekMessagesReasoningEffort } = {}): MessagesProtocolProfile {
  return {
    endpointPath: "/v1/messages",
    credentialHeader: "x-api-key",
    headers: { "anthropic-version": "2023-10-01" },
    maxTokens: NEXUM_DEFAULT_MESSAGES_MAX_TOKENS,
    defaultBaseUrl: NEXUM_DEEPSEEK_MESSAGES_BASE_URL,
    ...(options.reasoningEffort ? { requestBody: { output_config: { effort: options.reasoningEffort } } } : {}),
  }
}

/**
 * 创建 Messages 协议模型端口。
 *
 * @param options - 模型配置、协议剖面和可替换 fetch 实现
 * @returns Messages 模型端口
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
export function createMessagesModelPort(options: MessagesModelPortOptions): ModelPort {
  const fetcher = options.fetch ?? fetch
  return {
    estimateContextTokens: (input) => estimateMessagesContextTokens(input, options.profile),
    async *prompt(input) {
      const config = await resolveMessagesConfig(options, input)
      const credential = await options.config.resolveCredential(config.id)
      const response = await sendMessagesRequest(fetcher, options.profile, config, credential, input)
      if (response.status === 401 || response.status === 403) throw new NexumModelError("authentication_failed", "模型认证失败", { status: response.status })
      if (!response.ok) throw await createMessagesResponseError(response, credential)
      if (isEventStream(response)) {
        yield* readStreamedMessagesResult(response)
        return
      }
      yield* readMessagesResult(response)
    },
  }
}

/**
 * 创建绑定指定剖面的 Messages 协议实现。
 */
export function createMessagesProtocol(profile: MessagesProtocolProfile): NexumModelProtocol {
  return {
    id: NEXUM_MESSAGES_PROTOCOL,
    estimateContextTokens: (input) => estimateMessagesContextTokens(input, profile),
    createModelPort: (options) => createMessagesModelPort({ ...options, profile }),
  }
}

/** 估算 Messages serializer 实际发送的本地 prompt。 */
export function estimateMessagesContextTokens(input: ModelPrompt, profile: MessagesProtocolProfile): NexumContextTokenEstimate {
  const prompt = prepareNexumPromptForSerialization(input)
  return estimateSerializedNexumPrompt(input, createMessagesBody("", profile, prompt))
}

/**
 * 创建 DeepSeek Messages 协议实现。
 */
export function createDeepSeekMessagesProtocol(options: { readonly reasoningEffort?: DeepSeekMessagesReasoningEffort } = {}): NexumModelProtocol {
  return createMessagesProtocol(createDeepSeekMessagesProfile(options))
}

interface MessagesConfig {
  readonly id?: string
  readonly adapterID?: string
  readonly presetID?: string
  readonly kind?: string
  readonly modelType?: string
  readonly inputModalities?: readonly string[]
  readonly outputModalities?: readonly string[]
  readonly capabilities?: readonly string[]
  readonly protocol?: string
  readonly baseUrl: string
  readonly model: string
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
}

async function resolveMessagesConfig(options: MessagesModelPortOptions, input: ModelPrompt): Promise<MessagesConfig> {
  const modelID = options.modelID ?? input.modelSnapshot?.modelID
  const config = modelID ? await options.config.getById(modelID) : await options.config.get()
  if (!config) throw new NexumModelError("not_configured", "模型尚未配置")
  if (config.protocol !== NEXUM_MESSAGES_PROTOCOL) throw new NexumModelError("unavailable", "模型配置未使用 Messages 协议")
  if (input.modelSnapshot && !matchesModelSnapshot(config, input.modelSnapshot)) throw new NexumModelError("not_configured", "Session 固定的模型配置当前不可用")
  return config
}

async function sendMessagesRequest(
  fetcher: NexumFetch,
  profile: MessagesProtocolProfile,
  config: MessagesConfig,
  credential: string | undefined,
  input: ModelPrompt,
): Promise<Response> {
  try {
    return await fetcher(`${config.baseUrl.replace(/\/$/, "")}${profile.endpointPath}`, {
      method: "POST",
      headers: createMessagesHeaders(profile, credential),
      body: JSON.stringify(createMessagesBody(config.model, profile, input)),
      signal: input.signal,
    })
  } catch (error) {
    if (error instanceof NexumModelError) throw error
    throw new NexumModelError("network_error", "模型服务不可达")
  }
}

function createMessagesHeaders(profile: MessagesProtocolProfile, credential: string | undefined): Record<string, string> {
  return {
    accept: "application/json",
    "content-type": "application/json",
    ...(profile.headers ?? {}),
    ...(credential ? { [profile.credentialHeader]: `${profile.credentialPrefix ?? ""}${credential}` } : {}),
  }
}

function createMessagesBody(model: string, profile: MessagesProtocolProfile, input: ModelPrompt): Record<string, unknown> {
  const sourceMessages = input.messages ?? createFallbackMessages(input)
  const system = sourceMessages.filter(isSystemMessage).map((message) => ({ type: "text", text: message.content }))
  const messages = sourceMessages.filter((message) => message.role !== "system").flatMap(serializeMessage)
  return {
    ...(profile.requestBody ?? {}),
    model,
    max_tokens: profile.maxTokens,
    stream: true,
    ...(system.length > 0 ? { system } : {}),
    messages,
    ...createToolsBody(input),
  }
}

function createFallbackMessages(input: ModelPrompt): ModelMessage[] {
  return [
    { role: "user", content: input.text, attachments: input.attachments },
    ...(input.toolResults ?? []).map((result, index) => ({ role: "tool" as const, toolCallID: result.toolCallID ?? `tool-result-${index + 1}`, content: result.output })),
  ]
}

function isSystemMessage(message: ModelMessage): message is Extract<ModelMessage, { readonly role: "system" }> {
  return message.role === "system"
}

function createToolsBody(input: ModelPrompt): Record<string, unknown> {
  if (!input.tools || input.tools.length === 0 || input.toolChoice === "none") return {}
  return {
    tools: input.tools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.parameters })),
    tool_choice: { type: input.toolChoice ?? "auto" },
  }
}

function serializeMessage(message: Exclude<ModelMessage, { readonly role: "system" }>): Record<string, unknown> {
  if (message.role === "user") return { role: "user", content: serializeUserContent(message.content, message.attachments) }
  if (message.role === "tool") return { role: "user", content: [{ type: "tool_result", tool_use_id: message.toolCallID, content: message.content }] }
  return { role: "assistant", content: serializeAssistantContent(message) }
}

function serializeAssistantContent(message: Extract<ModelMessage, { readonly role: "assistant" }>): readonly Record<string, unknown>[] {
  const content = [
    ...(message.reasoningContent ? [{ type: "thinking", thinking: message.reasoningContent, ...signatureField(message.replayState) }] : []),
    ...(message.content !== undefined ? [{ type: "text", text: message.content }] : []),
    ...(message.toolCalls ?? []).map((toolCall) => ({ type: "tool_use", id: toolCall.id, name: toolCall.name, input: toolCall.input })),
  ]
  return content.length > 0 ? content : [{ type: "text", text: "" }]
}

function serializeUserContent(text: string, attachments?: readonly ModelInputAttachment[]): string | readonly Record<string, unknown>[] {
  if (!attachments || attachments.length === 0) return text
  if (attachments.some((attachment) => !isModelImageAttachment(attachment))) {
    throw new NexumModelError("multimodal_unsupported", "当前模型不支持通用文件附件")
  }
  return [{ type: "text", text }, ...attachments.map((attachment) => ({ type: "image", source: { type: "base64", media_type: attachment.mime, data: attachment.base64 } }))]
}

function signatureField(replayState: ModelReplayState | undefined): Record<string, string> {
  return typeof replayState?.signature === "string" ? { signature: replayState.signature } : {}
}

function matchesModelSnapshot(config: MessagesConfig, snapshot: NexumModelSnapshot): boolean {
  if (config.id !== snapshot.modelID || config.kind !== snapshot.kind) return false
  if ((snapshot.protocol ?? NEXUM_DEFAULT_MODEL_PROTOCOL) !== (config.protocol ?? NEXUM_DEFAULT_MODEL_PROTOCOL)) return false
  if (snapshot.adapterID !== undefined && snapshot.adapterID !== (config.adapterID ?? NEXUM_DEFAULT_MODEL_ADAPTER_ID)) return false
  if (snapshot.presetID !== undefined && snapshot.presetID !== (config.presetID ?? NEXUM_DEFAULT_MODEL_PRESET_ID)) return false
  if (snapshot.modelType !== undefined && snapshot.modelType !== (config.modelType ?? (config.kind === "multimodal" ? "multimodal-generation" : "text-generation"))) return false
  if (`sha256:${currentConfigDigest(config)}` === snapshot.configDigest) return true
  if (`sha256:${previousConfigDigest(config)}` === snapshot.configDigest) return true
  return snapshot.protocol === undefined && `sha256:${legacyConfigDigest(config)}` === snapshot.configDigest
}

function currentConfigDigest(config: MessagesConfig): string {
  return createHash("sha256").update(JSON.stringify({
    id: config.id,
    adapterID: config.adapterID ?? NEXUM_DEFAULT_MODEL_ADAPTER_ID,
    presetID: config.presetID ?? NEXUM_DEFAULT_MODEL_PRESET_ID,
    protocol: config.protocol,
    kind: config.kind,
    modelType: config.modelType ?? (config.kind === "multimodal" ? "multimodal-generation" : "text-generation"),
    inputModalities: [...(config.inputModalities ?? (config.kind === "multimodal" ? ["text", "image"] : ["text"]))].sort(),
    outputModalities: [...(config.outputModalities ?? ["text"])].sort(),
    capabilities: [...(config.capabilities ?? [])].sort(),
    baseUrl: config.baseUrl,
    model: config.model,
    contextWindow: config.contextWindow,
    maxOutputTokens: config.maxOutputTokens,
  })).digest("hex")
}

function previousConfigDigest(config: MessagesConfig): string {
  return createHash("sha256").update(JSON.stringify({
    id: config.id,
    protocol: config.protocol,
    kind: config.kind,
    capabilities: [...(config.capabilities ?? [])].sort(),
    baseUrl: config.baseUrl,
    model: config.model,
  })).digest("hex")
}

function legacyConfigDigest(config: MessagesConfig): string {
  return createHash("sha256").update(JSON.stringify({
    id: config.id,
    kind: config.kind,
    capabilities: [...(config.capabilities ?? [])].sort(),
    baseUrl: config.baseUrl,
    model: config.model,
  })).digest("hex")
}

async function createMessagesResponseError(response: Response, credential: string | undefined): Promise<NexumModelError> {
  const body = await response.text().catch(() => "")
  const detail = sanitizeErrorDetail(body, credential)
  const providerCode = readProviderCode(body)
  const retryAfterMs = readRetryAfterMs(response)
  return new NexumModelError(classifyResponseError(response.status, detail), formatResponseError(response.status, detail), {
    status: response.status,
    ...(providerCode ? { providerCode } : {}),
    ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
  })
}

function sanitizeErrorDetail(body: string, credential: string | undefined): string {
  return (credential ? body.replaceAll(credential, "[redacted]") : body)
    .replaceAll(/Bearer\s+[^\s"']+/gi, "Bearer [redacted]")
    .replaceAll(/\s+/g, " ")
    .trim()
    .slice(0, 240)
}

function formatResponseError(status: number, detail: string): string {
  return detail ? `模型服务请求失败（HTTP ${status}）：${detail}` : `模型服务请求失败（HTTP ${status}）`
}

function readProviderCode(body: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(body)
    if (!isRecord(parsed)) return undefined
    const error = isRecord(parsed.error) ? parsed.error : parsed
    return typeof error.code === "string" ? error.code.slice(0, 100) : undefined
  } catch {
    return undefined
  }
}

function classifyResponseError(status: number, detail: string): NexumModelErrorCode {
  if (isContextOverflowResponse(status, detail)) return "context_overflow"
  if (status === 408 || status === 504) return "timeout"
  if (status === 429) return "rate_limited"
  if (status >= 500) return "upstream_error"
  return "invalid_request"
}

function readRetryAfterMs(response: Response): number | undefined {
  const value = response.headers.get("retry-after")?.trim()
  if (!value) return undefined
  const seconds = Number(value)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1_000)
  const timestamp = Date.parse(value)
  return Number.isNaN(timestamp) ? undefined : Math.max(0, timestamp - Date.now())
}

function isContextOverflowResponse(status: number, detail: string): boolean {
  if (status === 413) return true
  if (status !== 400 && status !== 422) return false
  return /context|token|maximum.{0,12}(length|limit)|too long/i.test(detail)
}

function isEventStream(response: Response): boolean {
  return response.headers.get("content-type")?.includes("text/event-stream") ?? false
}

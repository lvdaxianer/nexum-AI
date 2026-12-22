/**
 * Nexum Core 的模型端口错误与适配器配置契约。
 */

import type { NexumModelProtocolID } from "./model-protocol.js"

/**
 * 模型适配器的稳定标识。
 */
export type NexumModelAdapterID = string

/**
 * 模型预设的稳定标识。
 */
export type NexumModelPresetID = string

/**
 * 模型生成能力的标准类型。
 */
export type NexumModelType = "text-generation" | "multimodal-generation"

/** 全部标准模型类型，供 UI 和校验逻辑遍历。 */
export const NEXUM_MODEL_TYPES = ["text-generation", "multimodal-generation"] as const satisfies readonly NexumModelType[]

/**
 * 模型输入和输出使用的标准模态。
 */
export type NexumModelModality = "text" | "image" | "audio" | "file"

/** 全部标准模态，供 UI 和校验逻辑遍历。 */
export const NEXUM_MODEL_MODALITIES = ["text", "image", "audio", "file"] as const satisfies readonly NexumModelModality[]

/**
 * 模型输入使用的标准模态。
 */
export type NexumModelInputModality = NexumModelModality

/**
 * 模型输出使用的标准模态。
 */
export type NexumModelOutputModality = NexumModelModality

/** 模型请求失败的稳定错误码。 */
export type NexumModelErrorCode =
  | "not_configured"
  | "authentication_failed"
  | "network_error"
  | "timeout"
  | "rate_limited"
  | "upstream_error"
  | "invalid_request"
  | "unavailable"
  | "multimodal_unsupported"
  | "context_overflow"
  | "invalid_response"

/** 模型能力集合；新增能力必须保持公共契约兼容。 */
export type NexumModelCapability = "text" | "reasoning" | "tool_calling" | "vision" | "streaming"

/** 全部标准模型能力，供 UI 和校验逻辑遍历。 */
export const NEXUM_MODEL_CAPABILITIES = ["text", "reasoning", "tool_calling", "vision", "streaming"] as const satisfies readonly NexumModelCapability[]

/**
 * 模型在 Core 路由中的用途类型。
 */
export type NexumModelKind = "llm" | "multimodal"

/** 全部标准模型用途类型，供 UI 和校验逻辑遍历。 */
export const NEXUM_MODEL_KINDS = ["llm", "multimodal"] as const satisfies readonly NexumModelKind[]

/**
 * 可持久化的附件安全摘要；不包含原始内容。
 */
export interface NexumAttachmentSummary {
  readonly name: string
  readonly mime: string
  readonly kind: "image" | "document"
  readonly status: "parsed" | "failed"
}

/** 模型目录中的价格估算；不代表最终结算金额。 */
export interface NexumModelPricing {
  readonly inputPerMillionTokens?: number
  readonly outputPerMillionTokens?: number
  readonly currency?: string
  readonly source?: string
  readonly updatedAt?: string
}

/** 模型响应中的可选、有限用量信息。 */
export interface NexumModelUsage {
  readonly promptTokens?: number
  readonly completionTokens?: number
  readonly totalTokens?: number
  readonly estimatedCost?: number
  readonly currency?: string
}

/** Provider 目录中的安全模型描述。 */
export interface NexumModelDescriptor {
  readonly providerID: string
  readonly adapterID?: NexumModelAdapterID
  readonly presetID?: NexumModelPresetID
  readonly protocol: NexumModelProtocolID
  readonly modelID: string
  readonly displayName?: string
  readonly presetSource?: "built-in" | "user-defined" | "overridden"
  readonly kind?: NexumModelKind
  readonly modelType?: NexumModelType
  readonly inputModalities?: readonly NexumModelInputModality[]
  readonly outputModalities?: readonly NexumModelOutputModality[]
  readonly capabilities: readonly NexumModelCapability[]
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly pricing?: NexumModelPricing
}

/**
 * 模型适配器可公开发现的安全预设，不包含任何凭据或鉴权字段。
 */
export interface NexumModelPreset {
  readonly id: NexumModelPresetID
  readonly adapterID: NexumModelAdapterID
  readonly protocol: NexumModelProtocolID
  readonly baseUrl: string
  readonly model: string
  readonly modelType: NexumModelType
  readonly inputModalities: readonly NexumModelInputModality[]
  readonly outputModalities: readonly NexumModelOutputModality[]
  readonly capabilities: readonly NexumModelCapability[]
  readonly credentialRequired: boolean
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly displayName?: string
}

/** Provider 目录中的安全 Provider 描述。 */
export interface NexumProviderDescriptor {
  readonly providerID: string
  readonly displayName: string
  readonly status: "available" | "unavailable"
  readonly models: readonly NexumModelDescriptor[]
  readonly errorCode?: "unavailable"
}

/** 供客户端选择和展示的 Provider/model 目录。 */
export interface NexumProviderCatalog {
  readonly providers: readonly NexumProviderDescriptor[]
  readonly generatedAt: string
}

/** Provider catalog 的只读可替换端口。 */
export interface NexumProviderCatalogPort {
  readonly list: () => Promise<NexumProviderCatalog>
}

/** 模型失败中可以安全供重试策略和诊断使用的上游元数据。 */
export interface NexumModelErrorDetails {
  readonly status?: number
  readonly providerCode?: string
  readonly retryAfterMs?: number
  readonly phase?: "fetch" | "response" | "stream" | "first-token" | "reasoning"
  readonly errorName?: string
  readonly requestBytes?: number
  readonly providerRequestID?: string
}

/** 不泄露凭据值的模型运行时错误。 */
export class NexumModelError extends Error {
  constructor(
    readonly code: NexumModelErrorCode,
    message: string,
    readonly details: NexumModelErrorDetails = {},
  ) {
    super(message)
    this.name = "NexumModelError"
  }
}

/** 可替换的标准 HTTP fetch 端口。 */
export type NexumFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

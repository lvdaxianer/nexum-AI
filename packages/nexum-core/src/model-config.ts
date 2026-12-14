/** Nexum Core 的模型配置端口。 */

import type {
  NexumModelAdapterID,
  NexumModelCapability,
  NexumModelInputModality,
  NexumModelOutputModality,
  NexumModelPresetID,
  NexumModelType,
} from "./model.js"
import type { NexumModelProtocolID } from "./model-protocol.js"

export type { NexumModelCapability } from "./model.js"

/** 模型在运行时承担的输入处理类型。 */
export type NexumModelKind = "llm" | "multimodal"

/** 默认兼容旧配置的模型标识。 */
export const NEXUM_DEFAULT_MODEL_ID = "default"
export const NEXUM_DEFAULT_MODEL_ADAPTER_ID: NexumModelAdapterID = "default"
export const NEXUM_DEFAULT_MODEL_PRESET_ID: NexumModelPresetID = "default"

/** 模型配置输入，凭据可以直接传值或引用环境变量名。 */
export interface NexumModelConfigInput {
  readonly id?: string
  readonly adapterID?: NexumModelAdapterID
  readonly presetID?: NexumModelPresetID
  readonly kind?: NexumModelKind
  readonly modelType?: NexumModelType
  readonly inputModalities?: readonly NexumModelInputModality[]
  readonly outputModalities?: readonly NexumModelOutputModality[]
  readonly capabilities?: readonly NexumModelCapability[]
  readonly protocol?: NexumModelProtocolID
  readonly baseUrl: string
  readonly model: string
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly credential?: string
  readonly credentialRef?: string
}

/** 对外安全返回的模型配置。 */
export interface NexumModelConfig {
  readonly adapterID: NexumModelAdapterID
  readonly presetID: NexumModelPresetID
  readonly protocol: NexumModelProtocolID
  readonly modelType: NexumModelType
  readonly inputModalities: readonly NexumModelInputModality[]
  readonly outputModalities: readonly NexumModelOutputModality[]
  readonly capabilities: readonly NexumModelCapability[]
  readonly baseUrl: string
  readonly model: string
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly credentialConfigured: boolean
  readonly credentialRef?: string
}

/** 多模型注册表中的模型定义输入。 */
export interface NexumModelDefinitionInput {
  readonly id: string
  readonly adapterID?: NexumModelAdapterID
  readonly presetID?: NexumModelPresetID
  readonly kind: NexumModelKind
  readonly modelType?: NexumModelType
  readonly inputModalities?: readonly NexumModelInputModality[]
  readonly outputModalities?: readonly NexumModelOutputModality[]
  readonly capabilities: readonly NexumModelCapability[]
  readonly protocol?: NexumModelProtocolID
  readonly baseUrl: string
  readonly model: string
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly credential?: string
  readonly credentialRef?: string
}

/** 多模型注册表中的安全模型定义。 */
export interface NexumModelDefinition {
  readonly id: string
  readonly adapterID: NexumModelAdapterID
  readonly presetID: NexumModelPresetID
  readonly kind: NexumModelKind
  readonly modelType: NexumModelType
  readonly inputModalities: readonly NexumModelInputModality[]
  readonly outputModalities: readonly NexumModelOutputModality[]
  readonly capabilities: readonly NexumModelCapability[]
  readonly protocol: NexumModelProtocolID
  readonly baseUrl: string
  readonly model: string
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly credentialConfigured: boolean
  readonly credentialRef?: string
}

/** 模型配置存储端口。 */
export interface NexumModelConfigStore {
  readonly get: () => Promise<NexumModelConfig | undefined>
  readonly getDefaultDefinition?: () => Promise<NexumModelDefinition | undefined>
  readonly update: (input: NexumModelConfigInput) => Promise<NexumModelConfig>
  readonly list: () => Promise<readonly NexumModelDefinition[]>
  readonly getById: (id: string) => Promise<NexumModelDefinition | undefined>
  readonly upsert: (input: NexumModelDefinitionInput) => Promise<NexumModelDefinition>
  readonly setDefault: (id: string) => Promise<NexumModelDefinition>
  readonly resolveCredential: (id?: string) => Promise<string | undefined>
}

/** 模型配置领域错误码。 */
export type NexumModelConfigErrorCode =
  | "invalid_id"
  | "invalid_kind"
  | "invalid_model_type"
  | "invalid_modalities"
  | "invalid_capabilities"
  | "invalid_protocol"
  | "invalid_url"
  | "invalid_model"
  | "invalid_capacity"
  | "invalid_credential"
  | "model_not_found"

/** 模型配置校验错误。 */
export class NexumModelConfigError extends Error {
  constructor(
    readonly code: NexumModelConfigErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "NexumModelConfigError"
  }
}

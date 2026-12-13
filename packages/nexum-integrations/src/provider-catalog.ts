/**
 * OpenAI-compatible Provider 的安全模型目录适配器。
 */

import type {
  NexumModelConfigStore,
  NexumProviderCatalogPort,
  NexumProviderDescriptor,
} from "@nexum/core"

export interface OpenAICompatibleProviderCatalogOptions {
  readonly config: NexumModelConfigStore
  readonly providerID?: string
  readonly displayName?: string
}

/**
 * 协议目录中的 Provider 展示配置。
 */
export interface NexumProtocolProviderProfile {
  readonly providerID: string
  readonly displayName: string
  readonly protocol: string
}

/**
 * 协议目录适配器的创建参数。
 */
export interface NexumProtocolProviderCatalogOptions {
  readonly config: NexumModelConfigStore
  readonly profiles?: readonly NexumProtocolProviderProfile[]
}

const DEFAULT_PROTOCOL_PROVIDER_PROFILES: readonly NexumProtocolProviderProfile[] = [
  { providerID: "openai-compatible", displayName: "OpenAI-compatible", protocol: "chat-completions" },
  { providerID: "deepseek", displayName: "DeepSeek", protocol: "messages" },
]

/**
 * 从当前安全模型配置构造不含凭据和 Base URL 的 Provider 目录。
 */
export function createOpenAICompatibleProviderCatalog(
  options: OpenAICompatibleProviderCatalogOptions,
): NexumProviderCatalogPort {
  return {
    async list() {
      const models = await options.config.list()
      const providers: readonly NexumProviderDescriptor[] = models.length > 0
        ? [
            {
              providerID: options.providerID ?? "openai-compatible",
              displayName: options.displayName ?? "OpenAI-compatible",
              status: "available",
              models: models.map((model) => ({
                providerID: options.providerID ?? "openai-compatible",
                adapterID: model.adapterID,
                presetID: model.presetID,
                protocol: model.protocol,
                modelID: model.id === "default" ? model.model : model.id,
                displayName: model.model,
                kind: model.kind,
                modelType: model.modelType,
                inputModalities: model.inputModalities,
                outputModalities: model.outputModalities,
                capabilities: model.capabilities,
              })),
            },
          ]
        : []
      return { providers, generatedAt: new Date().toISOString() }
    },
  }
}

/**
 * 按协议剖面构造可动态更新的 Provider 目录。
 *
 * @param options - 安全模型配置和协议 Provider 剖面
 * @returns 不含凭据与 Base URL 的 Provider 目录端口
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
export function createNexumProtocolProviderCatalog(options: NexumProtocolProviderCatalogOptions): NexumProviderCatalogPort {
  return {
    async list() {
      const models = await options.config.list()
      return { providers: createProtocolProviders(models, options.profiles ?? DEFAULT_PROTOCOL_PROVIDER_PROFILES), generatedAt: new Date().toISOString() }
    },
  }
}

type ConfiguredModel = Awaited<ReturnType<NexumModelConfigStore["list"]>>[number]

function createProtocolProviders(
  models: readonly ConfiguredModel[],
  profiles: readonly NexumProtocolProviderProfile[],
): readonly NexumProviderDescriptor[] {
  const groups = models.reduce((current, model) => addProtocolModel(current, model, profiles), new Map<string, NexumProviderDescriptor>())
  return [...groups.values()]
}

function addProtocolModel(
  groups: Map<string, NexumProviderDescriptor>,
  model: ConfiguredModel,
  profiles: readonly NexumProtocolProviderProfile[],
): Map<string, NexumProviderDescriptor> {
  const profile = profiles.find((candidate) => candidate.protocol === model.protocol)
  const providerID = profile?.providerID ?? model.protocol
  const current = groups.get(providerID) ?? {
    providerID,
    displayName: profile?.displayName ?? model.protocol,
    status: "available" as const,
    models: [],
  }
  groups.set(providerID, { ...current, models: [...current.models, toProtocolModel(providerID, model)] })
  return groups
}

function toProtocolModel(providerID: string, model: ConfiguredModel) {
  return {
    providerID,
    adapterID: model.adapterID,
    presetID: model.presetID,
    protocol: model.protocol,
    modelID: model.id === "default" ? model.model : model.id,
    displayName: model.model,
    kind: model.kind,
    modelType: model.modelType,
    inputModalities: model.inputModalities,
    outputModalities: model.outputModalities,
    capabilities: model.capabilities,
  }
}

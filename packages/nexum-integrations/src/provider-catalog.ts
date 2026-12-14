/**
 * OpenAI-compatible Provider 的安全模型目录适配器。
 */

import type {
  NexumModelConfigStore,
  NexumProviderCatalogPort,
  NexumProviderDescriptor,
} from "@nexum/core"
import { listNexumOfficialProviderProfiles } from "./model-adapters/provider-profiles.ts"
import type { NexumModelProviderProfile } from "./model-adapters/provider-profiles.ts"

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

export interface NexumOfficialProviderCatalogOptions {
  readonly config: NexumModelConfigStore
  readonly profiles?: readonly NexumModelProviderProfile[]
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
                ...(model.contextWindow !== undefined ? { contextWindow: model.contextWindow } : {}),
                ...(model.maxOutputTokens !== undefined ? { maxOutputTokens: model.maxOutputTokens } : {}),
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

/**
 * 构造包含官方内置 preset 与当前用户配置的安全目录。
 *
 * 内置 preset 始终保留；用户使用同一个 adapter/preset 配置不同地址或模型时，
 * 目录额外标记为 overridden，便于客户端区分默认能力与本地覆盖。
 */
export function createNexumOfficialProviderCatalog(options: NexumOfficialProviderCatalogOptions): NexumProviderCatalogPort {
  return {
    async list() {
      const profiles = options.profiles ?? listNexumOfficialProviderProfiles()
      const models = await options.config.list()
      const configured = createConfiguredProviders(models, profiles)
      const builtIn = createBuiltInProviders(profiles)
      return { providers: mergeProviderDescriptors(configured, builtIn), generatedAt: new Date().toISOString() }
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
    ...(model.contextWindow !== undefined ? { contextWindow: model.contextWindow } : {}),
    ...(model.maxOutputTokens !== undefined ? { maxOutputTokens: model.maxOutputTokens } : {}),
  }
}

function createConfiguredProviders(
  models: readonly ConfiguredModel[],
  profiles: readonly NexumModelProviderProfile[],
): readonly NexumProviderDescriptor[] {
  const groups = models.reduce((current, model) => addConfiguredModel(current, model, profiles), new Map<string, NexumProviderDescriptor>())
  return [...groups.values()]
}

function addConfiguredModel(
  groups: Map<string, NexumProviderDescriptor>,
  model: ConfiguredModel,
  profiles: readonly NexumModelProviderProfile[],
): Map<string, NexumProviderDescriptor> {
  const profile = profiles.find((candidate) => candidate.adapterID === model.adapterID)
  const protocolProfile = DEFAULT_PROTOCOL_PROVIDER_PROFILES.find((candidate) => candidate.protocol === model.protocol)
  const providerID = profile?.providerID ?? protocolProfile?.providerID ?? model.protocol
  const current = groups.get(providerID) ?? {
    providerID,
    displayName: profile?.displayName ?? protocolProfile?.displayName ?? model.protocol,
    status: "available" as const,
    models: [],
  }
  groups.set(providerID, {
    ...current,
    models: [...current.models, toConfiguredModel(providerID, model, profiles)],
  })
  return groups
}

function toConfiguredModel(
  providerID: string,
  model: ConfiguredModel,
  profiles: readonly NexumModelProviderProfile[],
) {
  const builtIn = profiles.some((profile) => profile.presets.some((preset) => preset.id === model.presetID && preset.adapterID === model.adapterID))
  return {
    ...toProtocolModel(providerID, model),
    presetSource: builtIn ? "overridden" as const : "user-defined" as const,
  }
}

function createBuiltInProviders(
  profiles: readonly NexumModelProviderProfile[],
): readonly NexumProviderDescriptor[] {
  return profiles.map((profile) => ({
    providerID: profile.providerID,
    displayName: profile.displayName,
    status: "available" as const,
    models: profile.presets.map((preset) => ({
      providerID: profile.providerID,
      adapterID: preset.adapterID,
      presetID: preset.id,
      protocol: preset.protocol,
      modelID: preset.model,
      displayName: preset.displayName ?? preset.model,
      presetSource: "built-in" as const,
      kind: preset.modelType === "multimodal-generation" ? "multimodal" as const : "llm" as const,
      modelType: preset.modelType,
      inputModalities: preset.inputModalities,
      outputModalities: preset.outputModalities,
      capabilities: preset.capabilities,
      ...(preset.contextWindow !== undefined ? { contextWindow: preset.contextWindow } : {}),
      ...(preset.maxOutputTokens !== undefined ? { maxOutputTokens: preset.maxOutputTokens } : {}),
    })),
  }))
}

function mergeProviderDescriptors(
  configured: readonly NexumProviderDescriptor[],
  builtIn: readonly NexumProviderDescriptor[],
): readonly NexumProviderDescriptor[] {
  const providerIDs = new Set([...configured, ...builtIn].map((provider) => provider.providerID))
  return [...providerIDs].map((providerID) => ({
    ...(configured.find((provider) => provider.providerID === providerID) ?? builtIn.find((provider) => provider.providerID === providerID)!),
    models: [
      ...(configured.find((provider) => provider.providerID === providerID)?.models ?? []),
      ...(builtIn.find((provider) => provider.providerID === providerID)?.models ?? []),
    ],
  }))
}

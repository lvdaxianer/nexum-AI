/**
 * Integration 层的协议注册与模型端口组合。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */

import type {
  ModelPort,
  NexumModelAdapter,
  NexumModelAdapterRegistry,
  NexumModelConfigStore,
  NexumModelDefinition,
  NexumFetch,
  NexumModelProtocolRegistry,
  NexumModelSnapshot,
} from "@nexum/core"
import {
  createNexumModelAdapterRegistry,
  createNexumModelProtocolRegistry,
  NEXUM_DEFAULT_MODEL_ADAPTER_ID,
  NEXUM_DEFAULT_MODEL_PRESET_ID,
  NEXUM_DEFAULT_MODEL_PROTOCOL,
  NexumModelError,
  resolveNexumContextTokenEstimator,
} from "@nexum/core"
import type { NexumModelPreset } from "@nexum/core"
import { createChatCompletionsProtocol } from "./chat-completions.ts"
import { createDeepSeekMessagesProtocol, createMessagesModelPort, type DeepSeekMessagesReasoningEffort } from "./messages.ts"
import { createResponsesProtocol } from "./model-adapters/responses.ts"
import { listNexumOfficialProviderProfiles, type NexumModelProviderProfile } from "./model-adapters/provider-profiles.ts"
import { createNexumOfficialContextTokenCounterRegistry, type NexumContextTokenCounterRegistry } from "./model-adapters/context-token-counter.ts"

/**
 * Integration 层默认提供的协议注册选项。
 */
export interface NexumIntegrationProtocolRegistryOptions {
  readonly deepSeekReasoningEffort?: DeepSeekMessagesReasoningEffort
}

/**
 * 已配置模型端口的创建参数。
 */
export interface NexumConfiguredModelPortOptions {
  readonly config: NexumModelConfigStore
  readonly registry: NexumModelProtocolRegistry
  readonly adapterRegistry?: NexumModelAdapterRegistry
  readonly modelID?: string
}

/** 官方模型适配器注册所需的协议注册表和可替换传输。 */
export interface NexumOfficialModelAdapterRegistryOptions {
  readonly protocolRegistry: NexumModelProtocolRegistry
  readonly fetch?: NexumFetch
  readonly contextTokenCounters?: NexumContextTokenCounterRegistry
}

/** 创建复用现有协议实现的默认适配器注册表。 */
export function createNexumIntegrationAdapterRegistry(options: {
  readonly protocolRegistry: NexumModelProtocolRegistry
}): NexumModelAdapterRegistry {
  return createNexumOfficialModelAdapterRegistry(options)
}

/** 创建包含兼容默认适配器和官方 Provider 适配器的注册表。 */
export function createNexumOfficialModelAdapterRegistry(options: NexumOfficialModelAdapterRegistryOptions): NexumModelAdapterRegistry {
  const contextTokenCounters = options.contextTokenCounters ?? createNexumOfficialContextTokenCounterRegistry()
  const adapter: NexumModelAdapter = {
    id: NEXUM_DEFAULT_MODEL_ADAPTER_ID,
    protocols: options.protocolRegistry.list(),
    presets: [],
    createModelPort(input) {
      return input.protocol.createModelPort(input)
    },
  }
  return createNexumModelAdapterRegistry({
    protocolRegistry: options.protocolRegistry,
    adapters: [
      adapter,
      ...listNexumOfficialProviderProfiles()
        .filter((profile) => options.protocolRegistry.list().includes(profile.protocol))
        .map((profile) => createOfficialAdapter(profile, options.fetch, contextTokenCounters)),
    ],
  })
}

/**
 * 创建应用默认的协议注册表。
 *
 * @param options - Provider profile 的可选参数
 * @returns 包含 Chat Completions 和 DeepSeek Messages 的注册表
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
export function createNexumIntegrationProtocolRegistry(
  options: NexumIntegrationProtocolRegistryOptions = {},
): NexumModelProtocolRegistry {
  return createNexumModelProtocolRegistry({
    protocols: [
      createChatCompletionsProtocol(),
      createDeepSeekMessagesProtocol({ reasoningEffort: options.deepSeekReasoningEffort }),
      createResponsesProtocol(),
    ],
  })
}

/**
 * 创建按配置显式协议选择的模型端口。
 *
 * @param options - 模型配置和协议注册表
 * @returns 每次请求都按当前配置解析协议的模型端口
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
export function createNexumConfiguredModelPort(options: NexumConfiguredModelPortOptions): ModelPort {
  return {
    estimateContextTokens(input) {
      const protocolID = input.modelSnapshot?.protocol ?? NEXUM_DEFAULT_MODEL_PROTOCOL
      try {
        const protocol = options.registry.resolve(protocolID)
        if (input.modelSnapshot && options.adapterRegistry) {
          const preset = createSnapshotPreset(input.modelSnapshot)
          const resolution = options.adapterRegistry.resolveFor(preset)
          const model = resolution.adapter.createModelPort({
            config: options.config,
            protocol: resolution.protocol,
            preset,
            ...(input.modelSnapshot.modelID ? { modelID: input.modelSnapshot.modelID } : {}),
          })
          return resolveNexumContextTokenEstimator(model.estimateContextTokens ?? resolution.protocol.estimateContextTokens)(input)
        }
        return resolveNexumContextTokenEstimator(protocol.estimateContextTokens)(input)
      } catch {
        return resolveNexumContextTokenEstimator()(input)
      }
    },
    async *prompt(input) {
      const modelID = options.modelID ?? input.modelSnapshot?.modelID
      const definition = modelID ? await options.config.getById(modelID) : await options.config.getDefaultDefinition?.()
      const config = definition ?? await options.config.get()
      if (!config) throw new NexumModelError("not_configured", "模型尚未配置")
      const preset = createConfiguredPreset(definition, config)
      options.registry.resolve(preset.protocol)
      const adapterRegistry = options.adapterRegistry ?? createNexumIntegrationAdapterRegistry({ protocolRegistry: options.registry })
      const resolution = adapterRegistry.resolveFor(preset)
      const model = resolution.adapter.createModelPort({
        config: options.config,
        ...(modelID ? { modelID } : {}),
        protocol: resolution.protocol,
        preset,
      })
      yield* model.prompt(input)
    },
  }
}

function createSnapshotPreset(snapshot: NexumModelSnapshot): NexumModelPreset {
  return {
    id: snapshot.presetID ?? NEXUM_DEFAULT_MODEL_PRESET_ID,
    adapterID: snapshot.adapterID ?? NEXUM_DEFAULT_MODEL_ADAPTER_ID,
    protocol: snapshot.protocol ?? NEXUM_DEFAULT_MODEL_PROTOCOL,
    baseUrl: "",
    model: snapshot.modelID,
    modelType: snapshot.modelType ?? "text-generation",
    inputModalities: snapshot.inputModalities ?? ["text"],
    outputModalities: snapshot.outputModalities ?? ["text"],
    capabilities: snapshot.capabilities,
    credentialRequired: false,
    ...(snapshot.contextWindow !== undefined ? { contextWindow: snapshot.contextWindow } : {}),
    ...(snapshot.maxOutputTokens !== undefined ? { maxOutputTokens: snapshot.maxOutputTokens } : {}),
  }
}

function createConfiguredPreset(
  definition: NexumModelDefinition | undefined,
  config: Awaited<ReturnType<NexumModelConfigStore["get"]>>,
): NexumModelPreset {
  return {
    id: definition?.presetID ?? NEXUM_DEFAULT_MODEL_PRESET_ID,
    adapterID: definition?.adapterID ?? NEXUM_DEFAULT_MODEL_ADAPTER_ID,
    protocol: definition?.protocol ?? config?.protocol ?? "chat-completions",
    baseUrl: definition?.baseUrl ?? config?.baseUrl ?? "",
    model: definition?.model ?? config?.model ?? "",
    modelType: definition?.modelType ?? config?.modelType ?? "text-generation",
    inputModalities: definition?.inputModalities ?? config?.inputModalities ?? ["text"],
    outputModalities: definition?.outputModalities ?? config?.outputModalities ?? ["text"],
    capabilities: definition?.capabilities ?? config?.capabilities ?? [],
    credentialRequired: definition?.credentialConfigured ?? config?.credentialConfigured ?? false,
    ...((definition?.contextWindow ?? config?.contextWindow) !== undefined ? { contextWindow: definition?.contextWindow ?? config?.contextWindow } : {}),
    ...((definition?.maxOutputTokens ?? config?.maxOutputTokens) !== undefined ? { maxOutputTokens: definition?.maxOutputTokens ?? config?.maxOutputTokens } : {}),
  }
}

function createOfficialAdapter(
  profile: NexumModelProviderProfile,
  fetcher: NexumFetch | undefined,
  contextTokenCounters?: NexumContextTokenCounterRegistry,
): NexumModelAdapter {
  return {
    id: profile.adapterID,
    protocols: [profile.protocol],
    presets: profile.presets,
    createModelPort(input) {
      const port = profile.messagesProfile
        ? createMessagesModelPort({ ...input, fetch: input.fetch ?? fetcher, profile: profile.messagesProfile })
        : input.protocol.createModelPort({ ...input, fetch: input.fetch ?? fetcher })
      const protocolEstimator = port.estimateContextTokens ?? input.protocol.estimateContextTokens
      return {
        ...(port.contextWindow !== undefined || input.preset.contextWindow !== undefined
          ? { contextWindow: port.contextWindow ?? input.preset.contextWindow }
          : {}),
        ...(port.maxOutputTokens !== undefined || input.preset.maxOutputTokens !== undefined
          ? { maxOutputTokens: port.maxOutputTokens ?? input.preset.maxOutputTokens }
          : {}),
        ...(protocolEstimator
          ? {
              estimateContextTokens: contextTokenCounters
                ? (prompt: Parameters<typeof protocolEstimator>[0]) => contextTokenCounters.estimate({
                    adapterID: profile.adapterID,
                    modelID: prompt.modelSnapshot?.modelID,
                    protocolEstimator,
                    prompt,
                  })
                : protocolEstimator,
            }
          : {}),
        async *prompt(prompt) {
          const credential = await input.config.resolveCredential(input.modelID ?? prompt.modelSnapshot?.modelID)
          if (!credential) throw new NexumModelError("not_configured", `${profile.displayName} 模型需要 API Key`)
          yield* port.prompt(prompt)
        },
      }
    },
  }
}

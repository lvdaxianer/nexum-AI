/**
 * Integration 层的协议注册与模型端口组合。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */

import type {
  ModelPort,
  NexumModelConfigStore,
  NexumModelProtocolRegistry,
} from "@nexum/core"
import { createNexumModelProtocolRegistry, NexumModelError } from "@nexum/core"
import { createChatCompletionsProtocol } from "./chat-completions.ts"
import { createDeepSeekMessagesProtocol, type DeepSeekMessagesReasoningEffort } from "./messages.ts"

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
  readonly modelID?: string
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
    async *prompt(input) {
      const modelID = options.modelID ?? input.modelSnapshot?.modelID
      const definition = modelID ? await options.config.getById(modelID) : await options.config.get()
      if (!definition) throw new NexumModelError("not_configured", "模型尚未配置")
      const protocol = options.registry.resolve(definition.protocol)
      const model = protocol.createModelPort({ config: options.config, ...(modelID ? { modelID } : {}) })
      yield* model.prompt(input)
    },
  }
}

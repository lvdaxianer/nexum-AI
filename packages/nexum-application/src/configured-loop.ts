/** 按外部模型配置组合 Core Coding Loop。 */

import {
  createNexumAttachmentInterpreter,
  createNexumCodingLoop,
  createNexumModelResolver,
  type NexumCodingLoop,
  type NexumCodingLoopOptions,
  type NexumModelAdapterRegistry,
  type NexumModelConfigStore,
  type NexumModelProtocolRegistry,
  type NexumSessionService,
  type ModelPort,
} from "@nexum/core"
import {
  createNexumConfiguredModelPort,
  createNexumIntegrationAdapterRegistry,
  createNexumIntegrationProtocolRegistry,
} from "@nexum/integrations"

/** 使用活动模型配置创建 Coding Loop。 */
export function createNexumConfiguredCodingLoop(
  options: Omit<NexumCodingLoopOptions, "model"> & {
    readonly modelConfig: NexumModelConfigStore
    readonly modelProtocolRegistry?: NexumModelProtocolRegistry
    readonly modelAdapterRegistry?: NexumModelAdapterRegistry
  },
): NexumCodingLoop {
  const registry = options.modelProtocolRegistry ?? createNexumIntegrationProtocolRegistry()
  const adapterRegistry = options.modelAdapterRegistry ?? createNexumIntegrationAdapterRegistry({ protocolRegistry: registry })
  const model = createNexumConfiguredModelPort({ config: options.modelConfig, registry, adapterRegistry })
  const attachmentInterpreter = options.attachmentInterpreter ?? (options.modelRuntime
    ? undefined
    : createNexumConfiguredAttachmentInterpreter(options.modelConfig, registry, adapterRegistry, options.sessions))
  return createNexumCodingLoop({
    ...options,
    model,
    ...(attachmentInterpreter ? { attachmentInterpreter } : {}),
  })
}

/** 创建从模型注册表选择多模态模型的附件解释器。 */
export function createNexumConfiguredAttachmentInterpreter(
  config: NexumModelConfigStore,
  registry?: NexumModelProtocolRegistry,
  adapterRegistry?: NexumModelAdapterRegistry,
  sessions?: NexumSessionService,
) {
  const protocolRegistry = registry ?? createNexumIntegrationProtocolRegistry()
  return createNexumAttachmentInterpreter({ model: createConfiguredMultimodalModel(config, protocolRegistry, adapterRegistry, sessions) })
}

/** 通过注册表动态选择具备 vision 能力的多模态模型。 */
function createConfiguredMultimodalModel(
  config: NexumModelConfigStore,
  registry: NexumModelProtocolRegistry,
  adapterRegistry?: NexumModelAdapterRegistry,
  sessions?: NexumSessionService,
): ModelPort {
  return {
    async *prompt(input) {
      const bindings = (await config.list()).map((definition) => ({
        descriptor: {
          providerID: "openai-compatible",
          protocol: definition.protocol,
          modelID: definition.id,
          kind: definition.kind,
          capabilities: definition.capabilities,
        },
          model: createNexumConfiguredModelPort({ config, modelID: definition.id, registry, adapterRegistry }),
      }))
      const session = sessions ? await sessions.get(input.sessionID) : undefined
      const selectedModelID = session?.modelBindings?.multimodal?.modelID
      const candidates = selectedModelID === undefined ? bindings : bindings.filter((binding) => binding.descriptor.modelID === selectedModelID)
      const selected = createNexumModelResolver({ bindings: candidates }).resolve({
        requiredKind: "multimodal",
        requiredCapabilities: ["vision"],
      })
      for await (const chunk of selected.model.prompt(input)) yield chunk
    },
  }
}

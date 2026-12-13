/** 按外部模型配置组合 Core Coding Loop。 */

import {
  createNexumAttachmentInterpreter,
  createNexumCodingLoop,
  createNexumModelResolver,
  type NexumCodingLoop,
  type NexumCodingLoopOptions,
  type NexumModelConfigStore,
  type ModelPort,
} from "@nexum/core"
import { createOpenAICompatibleModelPort } from "@nexum/integrations"

/** 使用活动模型配置创建 Coding Loop。 */
export function createNexumConfiguredCodingLoop(
  options: Omit<NexumCodingLoopOptions, "model"> & { readonly modelConfig: NexumModelConfigStore },
): NexumCodingLoop {
  const model = createOpenAICompatibleModelPort({ config: options.modelConfig })
  const attachmentInterpreter = options.attachmentInterpreter ?? createNexumConfiguredAttachmentInterpreter(options.modelConfig)
  return createNexumCodingLoop({
    ...options,
    model,
    attachmentInterpreter,
  })
}

/** 创建从模型注册表选择多模态模型的附件解释器。 */
export function createNexumConfiguredAttachmentInterpreter(config: NexumModelConfigStore) {
  return createNexumAttachmentInterpreter({ model: createConfiguredMultimodalModel(config) })
}

/** 通过注册表动态选择具备 vision 能力的多模态模型。 */
function createConfiguredMultimodalModel(config: NexumModelConfigStore): ModelPort {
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
        model: createOpenAICompatibleModelPort({ config, modelID: definition.id }),
      }))
      const selected = createNexumModelResolver({ bindings }).resolve({
        requiredKind: "multimodal",
        requiredCapabilities: ["vision"],
      })
      for await (const chunk of selected.model.prompt(input)) yield chunk
    },
  }
}

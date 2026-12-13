/** OpenAI-compatible Provider 的安全模型目录适配器。 */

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

/** 从当前安全模型配置构造不含凭据和 Base URL 的 Provider 目录。 */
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
                protocol: model.protocol,
                modelID: model.id === "default" ? model.model : model.id,
                displayName: model.model,
                kind: model.kind,
                capabilities: model.capabilities,
              })),
            },
          ]
        : []
      return { providers, generatedAt: new Date().toISOString() }
    },
  }
}

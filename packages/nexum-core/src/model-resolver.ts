/**
 * Nexum Core 的模型类型与能力路由。
 */

import type { ModelPort } from "./index.js"
import type { NexumModelCapability, NexumModelDescriptor, NexumModelKind } from "./model.js"

/**
 * 可供 Core 选择的模型描述与运行端口绑定。
 */
export interface NexumModelBinding {
  readonly descriptor: NexumModelDescriptor & { readonly kind: NexumModelKind }
  readonly model: ModelPort
}

/**
 * 模型解析失败的稳定错误码。
 */
export type NexumModelResolutionErrorCode = "model_unavailable" | "multimodal_unsupported" | "file_unsupported"

/**
 * 模型解析失败；错误码可供上层稳定分支。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-11-30
 */
export class NexumModelResolutionError extends Error {
  constructor(
    readonly code: NexumModelResolutionErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "NexumModelResolutionError"
  }
}

/**
 * 模型解析请求。
 */
export interface NexumModelResolutionRequest {
  readonly requiredKind?: NexumModelKind
  readonly requiredCapabilities?: readonly NexumModelCapability[]
}

/**
 * 按模型类型和能力选择绑定的端口。
 */
export interface NexumModelResolver {
  readonly resolve: (input: NexumModelResolutionRequest) => NexumModelBinding
}

/**
 * 创建按 kind/capability 选择模型的 Resolver。
 *
 * @param options - 可供选择的模型绑定
 * @returns 模型解析端口
 * @author lvdaxianer@yeah.net
 * @date 2026-11-30
 */
export function createNexumModelResolver(options: {
  readonly bindings: readonly NexumModelBinding[]
}): NexumModelResolver {
  return {
    resolve(input) {
      const requiredCapabilities = input.requiredCapabilities ?? []
      const binding = options.bindings.find((candidate) => {
        // kind 不匹配时不能把文本模型降级为多模态模型。
        if (input.requiredKind && candidate.descriptor.kind !== input.requiredKind) return false
        return requiredCapabilities.every((capability) => candidate.descriptor.capabilities.includes(capability))
      })
      // 有匹配模型时保留注册表给出的第一个稳定选择。
      if (binding) return binding
      const multimodalRequired = input.requiredKind === "multimodal" || requiredCapabilities.includes("vision")
      throw new NexumModelResolutionError(
        multimodalRequired ? "multimodal_unsupported" : "model_unavailable",
        multimodalRequired ? "没有可用的多模态模型" : "没有匹配的模型",
      )
    },
  }
}

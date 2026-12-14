/**
 * Nexum 的协议中立模型运行时端口。
 */

import type { ModelPort } from "./index.js"
import type { NexumContextTokenEstimator } from "./context-tokens.js"
import type { NexumModelConfigStore } from "./model-config.js"
import type { NexumFetch } from "./model.js"

/**
 * 模型线协议的稳定标识；供应商名称不属于协议标识。
 */
export type NexumModelProtocolID = string

/**
 * 缺省模型配置使用的兼容协议。
 */
export const NEXUM_DEFAULT_MODEL_PROTOCOL: NexumModelProtocolID = "chat-completions"

/**
 * 协议实现创建模型端口时可读取的运行时依赖。
 */
export interface NexumModelProtocolOptions {
  readonly config: NexumModelConfigStore
  readonly modelID?: string
  readonly fetch?: NexumFetch
}
/**
 * 可复用的模型线协议实现；不包含任何 Provider 专属类型。
 */
export interface NexumModelProtocol {
  readonly id: NexumModelProtocolID
  readonly estimateContextTokens?: NexumContextTokenEstimator
  readonly createModelPort: (options: NexumModelProtocolOptions) => ModelPort
}

/**
 * 协议注册失败的稳定错误码。
 */
export type NexumModelProtocolErrorCode = "invalid_protocol" | "unknown_protocol" | "duplicate_protocol"

/**
 * 协议注册和解析错误。
 */
export class NexumModelProtocolError extends Error {
  constructor(
    readonly code: NexumModelProtocolErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "NexumModelProtocolError"
  }
}

/**
 * 模型协议注册表端口。
 */
export interface NexumModelProtocolRegistry {
  readonly register: (protocol: NexumModelProtocol) => void
  readonly resolve: (id: NexumModelProtocolID) => NexumModelProtocol
  readonly list: () => readonly NexumModelProtocolID[]
}

/**
 * 创建显式协议注册表。
 *
 * @param options - 初始协议实现
 * @returns 可注册和解析协议的端口
 */
export function createNexumModelProtocolRegistry(options: {
  readonly protocols?: readonly NexumModelProtocol[]
} = {}): NexumModelProtocolRegistry {
  const protocols = new Map<NexumModelProtocolID, NexumModelProtocol>()
  options.protocols?.forEach((protocol) => register(protocols, protocol))
  return {
    register(protocol) {
      register(protocols, protocol)
    },
    resolve(id) {
      const protocol = protocols.get(id)
      if (protocol) return protocol
      throw new NexumModelProtocolError("unknown_protocol", `模型协议未注册：${id}`)
    },
    list() {
      return [...protocols.keys()]
    },
  }
}

function register(protocols: Map<NexumModelProtocolID, NexumModelProtocol>, protocol: NexumModelProtocol): void {
  const id = protocol.id.trim()
  if (!id || id !== protocol.id) {
    throw new NexumModelProtocolError("invalid_protocol", "模型协议标识必须是非空且无首尾空白的字符串")
  }
  if (protocols.has(id)) throw new NexumModelProtocolError("duplicate_protocol", `模型协议已注册：${id}`)
  protocols.set(id, protocol)
}

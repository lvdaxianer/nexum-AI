/**
 * Nexum Core 的协议中立模型适配器契约与注册表。
 */

import type { ModelPort } from "./index.js"
import type {
  NexumModelAdapterID,
  NexumModelCapability,
  NexumModelInputModality,
  NexumModelOutputModality,
  NexumModelPreset,
} from "./model.js"
import type {
  NexumModelProtocol,
  NexumModelProtocolID,
  NexumModelProtocolOptions,
  NexumModelProtocolRegistry,
} from "./model-protocol.js"
import { validateNexumModelCapacity } from "./model-capacity.js"

/**
 * 模型适配器创建模型端口时可读取的协议中立依赖。
 */
export interface NexumModelAdapterOptions extends NexumModelProtocolOptions {
  readonly protocol: NexumModelProtocol
  readonly preset: NexumModelPreset
}
/**
 * 模型适配器实现及其安全预设。
 */
export interface NexumModelAdapter {
  readonly id: NexumModelAdapterID
  readonly protocols: readonly NexumModelProtocolID[]
  readonly presets: readonly NexumModelPreset[]
  readonly createModelPort: (options: NexumModelAdapterOptions) => ModelPort
}
/**
 * 适配器注册、解析和预设校验错误码。
 */
export type NexumModelAdapterErrorCode =
  | "invalid_adapter"
  | "duplicate_adapter"
  | "unknown_adapter"
  | "invalid_preset"
  | "protocol_mismatch"
/**
 * 适配器注册、解析和预设校验错误。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
export class NexumModelAdapterError extends Error {
  constructor(
    readonly code: NexumModelAdapterErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "NexumModelAdapterError"
  }
}
/**
 * 适配器和协议的显式解析结果。
 */
export interface NexumModelAdapterResolution {
  readonly adapter: NexumModelAdapter
  readonly protocol: NexumModelProtocol
}
/**
 * 创建模型适配器注册表所需的协议注册表和初始适配器。
 */
export interface NexumModelAdapterRegistryOptions {
  readonly protocolRegistry: NexumModelProtocolRegistry
  readonly adapters?: readonly NexumModelAdapter[]
}
/**
 * 模型适配器注册表端口。
 */
export interface NexumModelAdapterRegistry {
  readonly register: (adapter: NexumModelAdapter) => void
  readonly resolve: (id: NexumModelAdapterID) => NexumModelAdapter
  readonly resolveFor: (preset: NexumModelPreset) => NexumModelAdapterResolution
  readonly list: () => readonly NexumModelAdapterID[]
}
/**
 * 创建显式模型适配器注册表。
 *
 * @param options - 协议注册表和初始适配器
 * @returns 模型适配器注册表
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
export function createNexumModelAdapterRegistry(
  options: NexumModelAdapterRegistryOptions,
): NexumModelAdapterRegistry {
  const adapters = new Map<NexumModelAdapterID, NexumModelAdapter>()
  options.adapters?.forEach((adapter) => registerAdapter(adapters, options.protocolRegistry, adapter))
  return {
    register: (adapter) => registerAdapter(adapters, options.protocolRegistry, adapter),
    resolve: (id) => resolveAdapter(adapters, id),
    resolveFor: (preset) => resolveAdapterForPreset(adapters, options.protocolRegistry, preset),
    list: () => [...adapters.keys()],
  }
}
/**
 * 校验并注册适配器。
 *
 * @param adapters - 已注册适配器
 * @param protocolRegistry - 协议注册表
 * @param adapter - 待注册适配器
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function registerAdapter(
  adapters: Map<NexumModelAdapterID, NexumModelAdapter>,
  protocolRegistry: NexumModelProtocolRegistry,
  adapter: NexumModelAdapter,
): void {
  validateAdapter(adapter)
  if (adapters.has(adapter.id)) throw new NexumModelAdapterError("duplicate_adapter", `模型适配器已注册：${adapter.id}`)
  validateAdapterProtocols(protocolRegistry, adapter)
  adapter.presets.forEach((preset) => validatePreset(adapter, preset))
  adapters.set(adapter.id, adapter)
}

/**
 * 解析已注册的适配器。
 *
 * @param adapters - 已注册适配器
 * @param id - 适配器标识
 * @returns 已注册适配器
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function resolveAdapter(
  adapters: Map<NexumModelAdapterID, NexumModelAdapter>,
  id: NexumModelAdapterID,
): NexumModelAdapter {
  const adapter = adapters.get(id)
  if (adapter) return adapter
  throw new NexumModelAdapterError("unknown_adapter", `模型适配器未注册：${id}`)
}

/**
 * 校验适配器的运行时结构。
 *
 * @param adapter - 待校验适配器
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function validateAdapter(adapter: NexumModelAdapter): void {
  if (!isRecord(adapter) || !isValidID(adapter.id) || !Array.isArray(adapter.protocols) || !Array.isArray(adapter.presets)) {
    throw new NexumModelAdapterError("invalid_adapter", "模型适配器必须提供有效标识、协议和预设数组")
  }
  if (typeof adapter.createModelPort !== "function") {
    throw new NexumModelAdapterError("invalid_adapter", "模型适配器必须提供模型端口构造函数")
  }
  if (!adapter.protocols.length) throw new NexumModelAdapterError("invalid_adapter", "模型适配器至少声明一个协议")
}

/**
 * 校验适配器声明的协议。
 *
 * @param protocolRegistry - 协议注册表
 * @param adapter - 待校验适配器
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function validateAdapterProtocols(protocolRegistry: NexumModelProtocolRegistry, adapter: NexumModelAdapter): void {
  adapter.protocols.forEach((protocol) => {
    if (!isValidID(protocol)) throw invalidAdapterProtocol()
    protocolRegistry.resolve(protocol)
  })
}

/**
 * 根据安全预设解析适配器和协议。
 *
 * @param adapters - 已注册适配器
 * @param protocolRegistry - 协议注册表
 * @param preset - 目标预设
 * @returns 适配器和协议
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function resolveAdapterForPreset(
  adapters: Map<NexumModelAdapterID, NexumModelAdapter>,
  protocolRegistry: NexumModelProtocolRegistry,
  preset: NexumModelPreset,
): NexumModelAdapterResolution {
  validatePresetShape(preset)
  const adapter = resolveAdapter(adapters, preset.adapterID)
  if (!adapter.protocols.includes(preset.protocol)) throw protocolMismatch(preset)
  return { adapter, protocol: protocolRegistry.resolve(preset.protocol) }
}

/**
 * 校验预设的运行时结构和安全字段。
 *
 * @param adapter - 所属适配器
 * @param preset - 待校验预设
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function validatePreset(adapter: NexumModelAdapter, preset: NexumModelPreset): void {
  validatePresetShape(preset)
  if (preset.adapterID !== adapter.id) throw invalidPreset(`模型预设适配器不匹配：${preset.id}`)
  if (!adapter.protocols.includes(preset.protocol)) throw protocolMismatch(preset)
}

/**
 * 校验预设字段类型、地址和敏感字段。
 *
 * @param preset - 待校验预设
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function validatePresetShape(preset: NexumModelPreset): void {
  if (!isRecord(preset)) throw invalidPreset("模型预设必须是对象")
  if (!isValidID(preset.id)) throw invalidPreset("模型预设标识必须是非空且无首尾空白的字符串")
  if (!isValidID(preset.adapterID) || !isValidID(preset.protocol)) throw invalidPreset("模型预设标识必须有效")
  if (!isNonEmptyString(preset.baseUrl) || hasUrlCredentials(preset.baseUrl)) throw invalidPreset("模型预设地址不得包含凭据")
  if (
    !isNonEmptyString(preset.model) ||
    (preset.modelType !== "text-generation" && preset.modelType !== "multimodal-generation") ||
    !isAllowedValues(preset.inputModalities, ["text", "image", "audio", "file"]) ||
    !isAllowedValues(preset.outputModalities, ["text", "image", "audio", "file"]) ||
    !isAllowedValues(preset.capabilities, ["text", "reasoning", "tool_calling", "vision", "streaming"]) ||
    typeof preset.credentialRequired !== "boolean"
  ) {
    throw invalidPreset("模型预设必须包含有效模型类型、模态、能力和凭证要求")
  }
  const capacityIssue = validateNexumModelCapacity(preset)
  if (capacityIssue) throw invalidPreset(capacityMessage(capacityIssue))
  const secretField = Object.keys(preset).find((field) => isSensitiveField(field))
  if (secretField) throw invalidPreset(`模型预设不得包含敏感字段：${secretField}`)
}

/**
 * 判断容量元数据是否为可安全参与策略计算的有限正数。
 *
 * @param value - 待校验容量
 * @returns 是否为有限正数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function capacityMessage(issue: NonNullable<ReturnType<typeof validateNexumModelCapacity>>): string {
  if (issue === "invalid_context_window") return "模型预设上下文窗口必须是正整数"
  if (issue === "invalid_max_output_tokens") return "模型预设最大输出 token 数必须是正整数"
  return "模型预设最大输出 token 数不得超过上下文窗口"
}

/**
 * 校验标准枚举数组。
 *
 * @param values - 待校验值
 * @param allowed - 允许的标准值
 * @returns 是否全部为允许值
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function isAllowedValues(
  values: readonly NexumModelInputModality[] | readonly NexumModelOutputModality[] | readonly NexumModelCapability[],
  allowed: readonly string[],
): boolean {
  return Array.isArray(values) && values.every((value) => allowed.includes(value))
}

/**
 * 判断 URL 是否包含用户名或密码。
 *
 * @param value - 待检查地址
 * @returns 是否包含 URL 凭据
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function hasUrlCredentials(value: string): boolean {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  return Boolean(url.username || url.password || url.search || url.hash)
}

/**
 * 判断字段名是否可能承载敏感信息。
 *
 * @param field - 字段名
 * @returns 是否为敏感字段
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function isSensitiveField(field: string): boolean {
  if (field === "credentialRequired") return false
  const normalized = field.replaceAll("-", "").replaceAll("_", "").toLowerCase()
  return ["credential", "key", "apikey", "authorization", "header", "secret", "token", "password"].some(
    (token) => normalized === token || normalized.startsWith(token) || normalized.endsWith(token),
  )
}

/**
 * 判断值是否为非空字符串。
 *
 * @param value - 待检查值
 * @returns 是否为非空字符串
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0
}

/**
 * 判断值是否为对象记录。
 *
 * @param value - 待检查值
 * @returns 是否为对象记录
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

/**
 * 判断标识是否有效。
 *
 * @param value - 待检查标识
 * @returns 是否为非空且无首尾空白的字符串
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function isValidID(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.trim() === value
}

/**
 * 创建非法协议声明错误。
 *
 * @returns 适配器错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function invalidAdapterProtocol(): NexumModelAdapterError {
  return new NexumModelAdapterError("invalid_adapter", "模型适配器声明了无效协议标识")
}

/**
 * 创建非法预设错误。
 *
 * @param message - 错误信息
 * @returns 适配器错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function invalidPreset(message: string): NexumModelAdapterError {
  return new NexumModelAdapterError("invalid_preset", message)
}

/**
 * 创建协议不匹配错误。
 *
 * @param preset - 协议不匹配的预设
 * @returns 适配器错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function protocolMismatch(preset: NexumModelPreset): NexumModelAdapterError {
  return new NexumModelAdapterError("protocol_mismatch", `模型预设协议不受适配器支持：${preset.protocol}`)
}

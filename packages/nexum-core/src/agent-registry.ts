/**
 * Nexum Core 的厂商无关 Agent Registry 与适配器解析端口。
 *
 * Core 只依赖 Protocol 的描述契约，不读取供应商 SDK、CLI 参数或凭证值。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */

import {
  NEXUM_AGENT_AVAILABILITY_STATUSES,
  NEXUM_AGENT_CAPABILITIES,
  NEXUM_AGENT_PROTOCOL_VERSION,
  NEXUM_AGENT_ROLES,
  NEXUM_AGENT_TRANSPORTS,
} from "@nexum/protocol"
import type { AgentAvailabilityStatus, AgentDescriptor, AgentDescriptorUpdate } from "@nexum/protocol"

/** Core 可解析的适配器最小端口；运行行为由后续 Adapter 任务扩展。 */
export interface NexumAgentAdapter {
  readonly descriptor: AgentDescriptor
}

/** Agent Registry 的稳定错误码。 */
export type NexumAgentRegistryErrorCode =
  | "invalid_agent"
  | "duplicate_agent"
  | "unknown_agent"
  | "protocol_mismatch"
  | "disabled_agent"
  | "unavailable_agent"

/** Agent Registry 的调用方安全错误。 */
export class NexumAgentRegistryError extends Error {
  /**
   * 创建带有稳定错误码的 Registry 错误。
   *
   * @param code Registry 错误码
   * @param message 面向调用方的安全消息
   * @param agentID 相关 Agent 标识
   * @author lvdaxianer@yeah.net
   * @date 2026-12-20
   */
  constructor(
    readonly code: NexumAgentRegistryErrorCode,
    message: string,
    readonly agentID?: string,
  ) {
    super(message)
    this.name = "NexumAgentRegistryError"
  }
}

/** 创建 Agent Registry 时提供的初始适配器。 */
export interface NexumAgentRegistryOptions {
  readonly adapters?: readonly NexumAgentAdapter[]
}

/** Core 查询和解析 Agent 的端口。 */
export interface NexumAgentRegistry {
  readonly register: (adapter: NexumAgentAdapter) => void
  readonly update: (agentID: string, update: AgentDescriptorUpdate) => AgentDescriptor
  readonly updateStatus: (agentID: string, status: AgentAvailabilityStatus) => AgentDescriptor
  readonly resolve: (agentID: string) => NexumAgentAdapter
  readonly getDescriptor: (agentID: string) => AgentDescriptor | undefined
  readonly list: () => readonly AgentDescriptor[]
}

/**
 * 创建显式 Agent Registry。
 *
 * @param options 初始适配器集合
 * @returns 可注册、查询和解析 Agent 的 Core 端口
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
export function createNexumAgentRegistry(options: NexumAgentRegistryOptions = {}): NexumAgentRegistry {
  const agents = new Map<string, NexumAgentAdapter>()
  options.adapters?.forEach((adapter) => registerAgent(agents, adapter))
  return {
    register: (adapter) => registerAgent(agents, adapter),
    update: (agentID, update) => updateAgent(agents, agentID, update),
    updateStatus: (agentID, status) => updateAgentStatus(agents, agentID, status),
    resolve: (agentID) => resolveAgent(agents, agentID),
    getDescriptor: (agentID) => agents.get(agentID)?.descriptor,
    list: () => [...agents.values()].map((adapter) => adapter.descriptor),
  }
}

function updateAgentStatus(
  agents: Map<string, NexumAgentAdapter>,
  agentID: string,
  status: AgentAvailabilityStatus,
): AgentDescriptor {
  const adapter = agents.get(agentID)
  if (!adapter) throw new NexumAgentRegistryError("unknown_agent", `Agent 未注册：${agentID}`, agentID)
  const descriptor = { ...adapter.descriptor, status }
  validateAgentDescriptor(descriptor)
  agents.set(agentID, { ...adapter, descriptor })
  return descriptor
}

function updateAgent(
  agents: Map<string, NexumAgentAdapter>,
  agentID: string,
  update: AgentDescriptorUpdate,
): AgentDescriptor {
  const adapter = agents.get(agentID)
  if (!adapter) throw new NexumAgentRegistryError("unknown_agent", `Agent 未注册：${agentID}`, agentID)
  const descriptor = {
    ...adapter.descriptor,
    ...(update.status === undefined ? {} : { status: update.status }),
    ...(update.roles === undefined ? {} : { roles: update.roles }),
    ...(update.capabilities === undefined ? {} : { capabilities: update.capabilities }),
  }
  validateAgentDescriptor(descriptor)
  agents.set(agentID, { ...adapter, descriptor })
  return descriptor
}

/**
 * 校验并注册一个 Agent 适配器。
 *
 * @param agents 已注册的 Agent 映射
 * @param adapter 待注册的适配器
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function registerAgent(agents: Map<string, NexumAgentAdapter>, adapter: NexumAgentAdapter): void {
  validateAgentAdapter(adapter)
  const agentID = adapter.descriptor.id
  if (agents.has(agentID)) throw new NexumAgentRegistryError("duplicate_agent", `Agent 已注册：${agentID}`, agentID)
  agents.set(agentID, adapter)
}

/**
 * 解析一个可运行的 Agent；目录中存在但被禁用或不可用的 Agent 不能启动。
 *
 * @param agents 已注册的 Agent 映射
 * @param agentID Agent 标识
 * @returns 可运行的适配器
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function resolveAgent(agents: Map<string, NexumAgentAdapter>, agentID: string): NexumAgentAdapter {
  const adapter = agents.get(agentID)
  if (!adapter) throw new NexumAgentRegistryError("unknown_agent", `Agent 未注册：${agentID}`, agentID)
  if (adapter.descriptor.status === "disabled") {
    throw new NexumAgentRegistryError("disabled_agent", `Agent 已禁用：${agentID}`, agentID)
  }
  if (adapter.descriptor.status === "unavailable") {
    throw new NexumAgentRegistryError("unavailable_agent", `Agent 当前不可用：${agentID}`, agentID)
  }
  return adapter
}

/**
 * 校验适配器外形和 Agent 描述。
 *
 * @param adapter 待校验的未知运行时值
 * @throws {NexumAgentRegistryError} 描述或协议不合法时抛出稳定错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function validateAgentAdapter(adapter: unknown): asserts adapter is NexumAgentAdapter {
  if (!isRecord(adapter) || !isRecord(adapter.descriptor)) throw invalidAgent("Agent 适配器必须提供 descriptor")
  validateAgentDescriptor(adapter.descriptor)
}

/**
 * 校验 Agent 描述，拒绝供应商凭证字段进入 Core Registry。
 *
 * @param descriptor 待校验的未知描述
 * @throws {NexumAgentRegistryError} 描述不符合 Protocol 契约时抛出稳定错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function validateAgentDescriptor(descriptor: Record<string, unknown>): asserts descriptor is AgentDescriptor {
  const sensitiveField = Object.keys(descriptor).find(isSensitiveDescriptorField)
  if (sensitiveField) throw invalidAgent(`Agent 描述不得包含敏感字段：${sensitiveField}`)
  if (!isValidID(descriptor.id) || !isNonEmptyString(descriptor.displayName) || !isValidID(descriptor.adapterID)) {
    throw invalidAgent("Agent 描述必须包含有效标识和显示名称")
  }
  if (descriptor.protocolVersion !== NEXUM_AGENT_PROTOCOL_VERSION) {
    throw new NexumAgentRegistryError("protocol_mismatch", "Agent Protocol 版本不匹配", descriptor.id)
  }
  const validRoles = isAllowedArray(descriptor.roles, NEXUM_AGENT_ROLES)
  const validCapabilities = isAllowedArray(descriptor.capabilities, NEXUM_AGENT_CAPABILITIES)
  if (!validRoles || !validCapabilities) {
    throw invalidAgent("Agent 描述必须包含有效角色和能力")
  }
  if (!isAllowedValue(descriptor.status, NEXUM_AGENT_AVAILABILITY_STATUSES)) throw invalidAgent("Agent 状态无效")
  if (descriptor.transport !== undefined && !isAllowedValue(descriptor.transport, NEXUM_AGENT_TRANSPORTS)) {
    throw invalidAgent("Agent 传输方式无效")
  }
  validateOptionalString(descriptor.authRef, "authRef")
  validateEndpoint(descriptor.endpoint)
  validateMetadata(descriptor.metadata)
}

/**
 * 创建统一的 invalid_agent 错误。
 *
 * @param message 安全错误消息
 * @returns Registry 错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function invalidAgent(message: string): NexumAgentRegistryError {
  return new NexumAgentRegistryError("invalid_agent", message)
}

/**
 * 校验可选字符串字段。
 *
 * @param value 待校验值
 * @param field 字段名称
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function validateOptionalString(value: unknown, field: string): void {
  if (value !== undefined && !isNonEmptyString(value)) throw invalidAgent(`Agent ${field} 必须是非空字符串`)
}

/**
 * 校验 endpoint，拒绝 URL 内嵌凭证、查询参数和片段。
 *
 * @param value endpoint 值
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function validateEndpoint(value: unknown): void {
  if (value === undefined) return
  if (!isNonEmptyString(value) || !URL.canParse(value)) throw invalidAgent("Agent endpoint 必须是有效 URL")
  const endpoint = new URL(value)
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw invalidAgent("Agent endpoint 不得包含凭证或未声明参数")
  }
}

/**
 * 校验可公开的平面元数据。
 *
 * @param value 元数据值
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function validateMetadata(value: unknown): void {
  if (value === undefined) return
  if (!isRecord(value) || Object.values(value).some((item) => !isSafeMetadataValue(item))) {
    throw invalidAgent("Agent metadata 只能包含可安全序列化的标量值")
  }
}

/**
 * 判断一个值是否可作为公开元数据。
 *
 * @param value 待判断值
 * @returns 是否为允许的元数据标量
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function isSafeMetadataValue(value: unknown): value is string | number | boolean | null {
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  )
}

/**
 * 判断字段名是否明显承载凭证值。
 *
 * @param field 字段名称
 * @returns 是否为敏感字段
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function isSensitiveDescriptorField(field: string): boolean {
  const normalized = field.replaceAll("-", "").replaceAll("_", "").toLowerCase()
  return ["credential", "apikey", "authorization", "header", "secret", "token", "password"].some(
    (token) => normalized === token || normalized.startsWith(token) || normalized.endsWith(token),
  )
}

/**
 * 判断未知值是否为普通对象记录。
 *
 * @param value 待判断值
 * @returns 是否为对象记录
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/**
 * 判断未知值是否为非空字符串。
 *
 * @param value 待判断值
 * @returns 是否为非空字符串
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0
}

/**
 * 判断标识是否符合 Registry 的稳定命名规则。
 *
 * @param value 待判断值
 * @returns 是否为合法标识
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function isValidID(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
}

/**
 * 判断未知值是否属于协议声明的字符串枚举。
 *
 * @param value 待判断值
 * @param allowed 允许值集合
 * @returns 是否属于允许值
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function isAllowedValue<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && allowed.includes(value as T)
}

/**
 * 判断未知值是否为非空的协议字符串枚举数组。
 *
 * @param value 待判断值
 * @param allowed 允许值集合
 * @returns 是否为合法枚举数组
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function isAllowedArray<T extends string>(value: unknown, allowed: readonly T[]): value is readonly T[] {
  return Array.isArray(value) && value.length > 0 && value.every((item) => isAllowedValue(item, allowed))
}

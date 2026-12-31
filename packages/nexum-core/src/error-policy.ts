/**
 * Nexum 统一错误的稳定枚举、策略和旧错误码映射。
 *
 * 本模块不处理原始错误文本，只负责决定公共错误的分类、恢复动作和默认阶段。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */

import { NexumModelError } from "./model.js"
import type { NexumModelErrorCode } from "./model.js"

/** 对外稳定的错误码集合。 */
export const NEXUM_ERROR_CODES = [
  "NEXUM_MODEL_NOT_CONFIGURED",
  "NEXUM_MODEL_AUTHENTICATION_FAILED",
  "NEXUM_MODEL_NETWORK_ERROR",
  "NEXUM_MODEL_TIMEOUT",
  "NEXUM_MODEL_RATE_LIMITED",
  "NEXUM_MODEL_UPSTREAM_ERROR",
  "NEXUM_MODEL_INVALID_REQUEST",
  "NEXUM_MODEL_UNAVAILABLE",
  "NEXUM_MODEL_CONTEXT_OVERFLOW",
  "NEXUM_MODEL_MULTIMODAL_UNSUPPORTED",
  "NEXUM_MODEL_INVALID_RESPONSE",
  "NEXUM_MCP_CONNECTION_ERROR",
  "NEXUM_MCP_CONNECTION_FAILED",
  "NEXUM_MCP_AUTH_FAILED",
  "NEXUM_MCP_TIMEOUT",
  "NEXUM_TOOL_TIMEOUT",
  "NEXUM_TOOL_PERMISSION_DENIED",
  "NEXUM_TOOL_PERMISSION_ERROR",
  "NEXUM_TOOL_ERROR",
  "NEXUM_TRANSPORT_ERROR",
  "NEXUM_RUN_NOT_CONTINUABLE",
  "NEXUM_RUN_TIMEOUT",
  "NEXUM_RUN_CANCELLED",
  "NEXUM_SESSION_DISCONNECTED",
  "NEXUM_SESSION_CANCELLED",
  "NEXUM_SESSION_ERROR",
  "NEXUM_PERSISTENCE_ERROR",
  "NEXUM_HTTP_ERROR",
  "NEXUM_TIMEOUT",
  "NEXUM_INTERNAL_ERROR",
] as const

/** 统一错误码。 */
export type NexumErrorCode = (typeof NEXUM_ERROR_CODES)[number]

/** 对外稳定的错误类型集合。 */
export const NEXUM_ERROR_TYPES = [
  "model",
  "network",
  "authentication",
  "timeout",
  "rate_limit",
  "validation",
  "mcp",
  "tool",
  "permission",
  "session",
  "cancellation",
  "persistence",
  "http",
  "protocol",
  "internal",
] as const

/** 统一错误类型。 */
export type NexumErrorType = (typeof NEXUM_ERROR_TYPES)[number]

/** 对外允许的恢复动作集合。 */
export const NEXUM_RECOVERY_ACTIONS = [
  "retry",
  "reauthenticate",
  "reconfigure",
  "reduce_input",
  "reconnect",
  "check_permissions",
  "start_new_session",
  "contact_support",
  "none",
] as const

/** 统一错误恢复动作。 */
export type NexumRecoveryAction = (typeof NEXUM_RECOVERY_ACTIONS)[number]

/** 对外稳定的错误阶段集合。 */
export const NEXUM_ERROR_PHASES = [
  "fetch",
  "response",
  "stream",
  "first-token",
  "reasoning",
  "connect",
  "execute",
  "persist",
  "http",
  "cancel",
  "unknown",
] as const

/** 统一错误阶段；未知阶段不得携带原始异常文本。 */
export type NexumErrorPhase = (typeof NEXUM_ERROR_PHASES)[number]

/** 单个稳定错误码的公共处理策略。 */
export interface NexumErrorPolicy {
  readonly type: NexumErrorType
  readonly message: string
  readonly retryable: boolean
  readonly recoverable: boolean
  readonly recoveryAction: NexumRecoveryAction
}

/** 所有稳定错误码的公共策略。 */
export const NEXUM_ERROR_POLICIES: Record<NexumErrorCode, NexumErrorPolicy> = {
  NEXUM_MODEL_NOT_CONFIGURED: { type: "model", message: "模型尚未配置", retryable: false, recoverable: false, recoveryAction: "reconfigure" },
  NEXUM_MODEL_AUTHENTICATION_FAILED: { type: "authentication", message: "模型认证失败，请检查凭据", retryable: false, recoverable: false, recoveryAction: "reauthenticate" },
  NEXUM_MODEL_NETWORK_ERROR: { type: "network", message: "模型网络请求失败，请稍后重试", retryable: true, recoverable: true, recoveryAction: "retry" },
  NEXUM_MODEL_TIMEOUT: { type: "timeout", message: "模型请求超时，请稍后重试", retryable: true, recoverable: true, recoveryAction: "retry" },
  NEXUM_MODEL_RATE_LIMITED: { type: "rate_limit", message: "模型请求受到限流，请稍后重试", retryable: true, recoverable: true, recoveryAction: "retry" },
  NEXUM_MODEL_UPSTREAM_ERROR: { type: "model", message: "模型服务暂时不可用，请稍后重试", retryable: true, recoverable: true, recoveryAction: "retry" },
  NEXUM_MODEL_INVALID_REQUEST: { type: "validation", message: "模型请求无效", retryable: false, recoverable: false, recoveryAction: "reconfigure" },
  NEXUM_MODEL_UNAVAILABLE: { type: "model", message: "模型当前不可用", retryable: false, recoverable: true, recoveryAction: "reconfigure" },
  NEXUM_MODEL_CONTEXT_OVERFLOW: { type: "validation", message: "模型上下文已超出限制", retryable: false, recoverable: true, recoveryAction: "reduce_input" },
  NEXUM_MODEL_MULTIMODAL_UNSUPPORTED: { type: "validation", message: "模型不支持所需模态", retryable: false, recoverable: false, recoveryAction: "reconfigure" },
  NEXUM_MODEL_INVALID_RESPONSE: { type: "model", message: "模型响应无效，请稍后重试", retryable: true, recoverable: true, recoveryAction: "retry" },
  NEXUM_MCP_CONNECTION_ERROR: { type: "mcp", message: "MCP 连接失败，请稍后重试", retryable: true, recoverable: true, recoveryAction: "reconnect" },
  NEXUM_MCP_CONNECTION_FAILED: { type: "mcp", message: "MCP 连接失败，请稍后重试", retryable: true, recoverable: true, recoveryAction: "reconnect" },
  NEXUM_MCP_AUTH_FAILED: { type: "authentication", message: "MCP 认证失败，请检查凭据", retryable: false, recoverable: false, recoveryAction: "reauthenticate" },
  NEXUM_MCP_TIMEOUT: { type: "timeout", message: "MCP 请求超时，请稍后重试", retryable: true, recoverable: true, recoveryAction: "reconnect" },
  NEXUM_TOOL_TIMEOUT: { type: "timeout", message: "工具执行超时，请稍后重试", retryable: true, recoverable: true, recoveryAction: "retry" },
  NEXUM_TOOL_PERMISSION_DENIED: { type: "permission", message: "工具执行被拒绝：权限不足", retryable: false, recoverable: false, recoveryAction: "check_permissions" },
  NEXUM_TOOL_PERMISSION_ERROR: { type: "permission", message: "工具权限校验失败", retryable: false, recoverable: false, recoveryAction: "check_permissions" },
  NEXUM_TOOL_ERROR: { type: "tool", message: "工具执行失败", retryable: false, recoverable: false, recoveryAction: "contact_support" },
  NEXUM_TRANSPORT_ERROR: { type: "network", message: "传输连接失败", retryable: true, recoverable: true, recoveryAction: "retry" },
  NEXUM_RUN_NOT_CONTINUABLE: { type: "session", message: "Session 没有可继续的上下文", retryable: false, recoverable: false, recoveryAction: "start_new_session" },
  NEXUM_RUN_TIMEOUT: { type: "timeout", message: "Coding Loop 运行超时", retryable: true, recoverable: true, recoveryAction: "retry" },
  NEXUM_RUN_CANCELLED: { type: "cancellation", message: "Coding Loop 已取消", retryable: false, recoverable: false, recoveryAction: "none" },
  NEXUM_SESSION_DISCONNECTED: { type: "session", message: "Session 连接已断开", retryable: true, recoverable: true, recoveryAction: "reconnect" },
  NEXUM_SESSION_CANCELLED: { type: "cancellation", message: "Session 已取消", retryable: false, recoverable: false, recoveryAction: "none" },
  NEXUM_SESSION_ERROR: { type: "session", message: "Session 执行失败", retryable: false, recoverable: true, recoveryAction: "retry" },
  NEXUM_PERSISTENCE_ERROR: { type: "persistence", message: "持久化操作失败", retryable: false, recoverable: true, recoveryAction: "retry" },
  NEXUM_HTTP_ERROR: { type: "http", message: "HTTP 请求失败", retryable: false, recoverable: true, recoveryAction: "retry" },
  NEXUM_TIMEOUT: { type: "timeout", message: "操作超时，请稍后重试", retryable: true, recoverable: true, recoveryAction: "retry" },
  NEXUM_INTERNAL_ERROR: { type: "internal", message: "系统内部错误，请稍后重试", retryable: false, recoverable: false, recoveryAction: "contact_support" },
}

const MODEL_ERROR_CODE_MAP: Record<NexumModelErrorCode, NexumErrorCode> = {
  not_configured: "NEXUM_MODEL_NOT_CONFIGURED",
  authentication_failed: "NEXUM_MODEL_AUTHENTICATION_FAILED",
  network_error: "NEXUM_MODEL_NETWORK_ERROR",
  timeout: "NEXUM_MODEL_TIMEOUT",
  rate_limited: "NEXUM_MODEL_RATE_LIMITED",
  upstream_error: "NEXUM_MODEL_UPSTREAM_ERROR",
  invalid_request: "NEXUM_MODEL_INVALID_REQUEST",
  unavailable: "NEXUM_MODEL_UNAVAILABLE",
  multimodal_unsupported: "NEXUM_MODEL_MULTIMODAL_UNSUPPORTED",
  context_overflow: "NEXUM_MODEL_CONTEXT_OVERFLOW",
  invalid_response: "NEXUM_MODEL_INVALID_RESPONSE",
}

const LEGACY_ERROR_CODE_MAP: Readonly<Record<string, NexumErrorCode>> = {
  transport: "NEXUM_TRANSPORT_ERROR",
  not_continuable: "NEXUM_RUN_NOT_CONTINUABLE",
  session_disconnected: "NEXUM_SESSION_DISCONNECTED",
  timeout: "NEXUM_RUN_TIMEOUT",
  cancelled: "NEXUM_RUN_CANCELLED",
  canceled: "NEXUM_RUN_CANCELLED",
  permission_denied: "NEXUM_TOOL_PERMISSION_DENIED",
  persistence: "NEXUM_PERSISTENCE_ERROR",
  http: "NEXUM_HTTP_ERROR",
}

/**
 * 判断未知值是否是对象记录。
 *
 * @param value - 待判断的未知值
 * @returns 是否为普通对象记录
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/**
 * 将异常或旧错误码映射到统一错误码。
 *
 * 非法显式 code 只会被忽略，避免覆盖已知领域错误的正确分类。
 *
 * @param error - 原始异常或带有旧 code 的错误对象
 * @param explicitCode - 调用边界提供的可选统一错误码
 * @returns 稳定统一错误码
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export function resolveNexumErrorCode(error: unknown, explicitCode: unknown): NexumErrorCode {
  if (isNexumErrorCode(explicitCode)) return explicitCode
  if (error instanceof NexumModelError) return MODEL_ERROR_CODE_MAP[error.code] ?? "NEXUM_INTERNAL_ERROR"
  if (!isObjectRecord(error) || typeof error.code !== "string") return "NEXUM_INTERNAL_ERROR"
  return LEGACY_ERROR_CODE_MAP[error.code] ?? "NEXUM_INTERNAL_ERROR"
}

/**
 * 解析错误阶段，并对运行时非法值执行安全回退。
 *
 * @param contextPhase - 调用边界提供的阶段
 * @param modelPhase - 现有模型错误携带的阶段
 * @param code - 已解析的统一错误码
 * @returns 稳定错误阶段
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export function resolveNexumErrorPhase(contextPhase: unknown, modelPhase: unknown, code: NexumErrorCode): NexumErrorPhase {
  if (isNexumErrorPhase(contextPhase)) return contextPhase
  if (isNexumErrorPhase(modelPhase)) return modelPhase
  return defaultNexumErrorPhase(code)
}

/**
 * 根据统一错误码选择默认阶段。
 *
 * @param code - 稳定统一错误码
 * @returns 错误默认阶段
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function defaultNexumErrorPhase(code: NexumErrorCode): NexumErrorPhase {
  if (code.startsWith("NEXUM_MCP_")) return "connect"
  if (code.startsWith("NEXUM_TOOL_")) return "execute"
  if (code === "NEXUM_PERSISTENCE_ERROR") return "persist"
  if (code === "NEXUM_HTTP_ERROR") return "http"
  if (code === "NEXUM_SESSION_CANCELLED" || code === "NEXUM_RUN_CANCELLED") return "cancel"
  if (code === "NEXUM_SESSION_DISCONNECTED") return "connect"
  if (code === "NEXUM_RUN_TIMEOUT") return "execute"
  if (code === "NEXUM_TRANSPORT_ERROR") return "fetch"
  if (code === "NEXUM_RUN_NOT_CONTINUABLE") return "execute"
  return "unknown"
}

/** 判断未知值是否为稳定错误码。 */
export function isNexumErrorCode(value: unknown): value is NexumErrorCode {
  return typeof value === "string" && NEXUM_ERROR_CODES.includes(value as NexumErrorCode)
}

/** 判断未知值是否为稳定错误类型。 */
export function isNexumErrorType(value: unknown): value is NexumErrorType {
  return typeof value === "string" && NEXUM_ERROR_TYPES.includes(value as NexumErrorType)
}

/** 判断未知值是否为稳定恢复动作。 */
export function isNexumRecoveryAction(value: unknown): value is NexumRecoveryAction {
  return typeof value === "string" && NEXUM_RECOVERY_ACTIONS.includes(value as NexumRecoveryAction)
}

/** 判断未知值是否为稳定错误阶段。 */
export function isNexumErrorPhase(value: unknown): value is NexumErrorPhase {
  return typeof value === "string" && NEXUM_ERROR_PHASES.includes(value as NexumErrorPhase)
}

/**
 * 生成不包含请求标识或敏感输入的稳定指纹。
 *
 * @param code - 稳定错误码
 * @param type - 稳定错误类型
 * @param phase - 稳定错误阶段
 * @param errorName - 已脱敏的异常名称
 * @returns 稳定错误指纹
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export function createNexumErrorFingerprint(code: NexumErrorCode, type: NexumErrorType, phase: NexumErrorPhase, errorName: string | undefined): string {
  const source = [code, type, phase, errorName ?? ""].join("|")
  const hash = source.split("").reduce((value, character) => Math.imul(value ^ character.charCodeAt(0), 16_777_619), 2_166_136_261)
  return `nexum_${(hash >>> 0).toString(16).padStart(8, "0")}`
}

/** 判断未知值是否为统一错误指纹。 */
export function isNexumErrorFingerprint(value: unknown): value is string {
  return typeof value === "string" && /^nexum_[0-9a-f]{8}$/.test(value)
}

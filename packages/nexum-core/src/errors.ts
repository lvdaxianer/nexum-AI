/**
 * Nexum Core 的统一结构化错误契约。
 *
 * 该模块只负责把稳定策略、错误阶段和安全诊断组装成可跨边界传播的错误信息。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */

import { NexumModelError } from "./model.js"
import type { NexumModelErrorDetails } from "./model.js"
import {
  createNexumErrorFingerprint,
  isNexumErrorCode,
  isNexumErrorFingerprint,
  isNexumErrorPhase,
  isNexumErrorType,
  isNexumRecoveryAction,
  NEXUM_ERROR_POLICIES,
  resolveNexumErrorCode,
  resolveNexumErrorPhase,
} from "./error-policy.js"
import type {
  NexumErrorCode,
  NexumErrorPhase,
  NexumErrorType,
  NexumRecoveryAction,
} from "./error-policy.js"
import {
  isNexumPlainRecord,
  isNexumSafeDiagnostics,
  isNexumSafeOptionalIdentifier,
  sanitizeNexumDiagnostics,
  safeNexumContextIdentifiers,
} from "./error-sanitize.js"
import type { NexumErrorContext, NexumErrorDiagnostics } from "./error-sanitize.js"

/** 统一错误信息；所有字段都适合安全序列化。 */
export interface NexumErrorInfo {
  readonly code: NexumErrorCode
  readonly type: NexumErrorType
  readonly message: string
  readonly retryable: boolean
  readonly recoverable: boolean
  readonly recoveryAction: NexumRecoveryAction
  readonly phase: NexumErrorPhase
  readonly fingerprint: string
  readonly diagnostics: NexumErrorDiagnostics
  readonly traceId?: string
  readonly requestId?: string
  readonly runID?: string
  readonly executionID?: string
}
/** 统一错误契约的语义别名。 */
export type NexumErrorContract = NexumErrorInfo

/** 统一错误契约使用的错误码。 */
export type { NexumErrorCode }

/** 统一错误契约使用的错误阶段。 */
export type { NexumErrorPhase }

/** 统一错误契约使用的错误类型。 */
export type { NexumErrorType }

/** 统一错误契约使用的恢复动作。 */
export type { NexumRecoveryAction }

/** 统一错误契约使用的诊断字段。 */
export type { NexumErrorDiagnostics }

/** 统一错误契约使用的转换上下文。 */
export type { NexumErrorContext }

/** 统一错误契约的公共错误码集合。 */
export { NEXUM_ERROR_CODES, NEXUM_ERROR_PHASES, NEXUM_ERROR_TYPES, NEXUM_RECOVERY_ACTIONS } from "./error-policy.js"

const NEXUM_ERROR_INFO_KEYS = [
  "code",
  "type",
  "message",
  "retryable",
  "recoverable",
  "recoveryAction",
  "phase",
  "fingerprint",
  "diagnostics",
  "traceId",
  "requestId",
  "runID",
  "executionID",
] as const

const NEXUM_REQUIRED_ERROR_INFO_KEYS = [
  "code",
  "type",
  "message",
  "retryable",
  "recoverable",
  "recoveryAction",
  "phase",
  "fingerprint",
  "diagnostics",
] as const

/**
 * 将任意异常转换为可以安全返回给调用方的统一错误信息。
 *
 * 已经通过严格校验的错误对象会原样保留，未知异常只保留白名单诊断。
 *
 * @param error - 捕获到的未知异常或已有 Nexum 错误
 * @param context - 可选的领域错误码、阶段和链路上下文
 * @returns 安全、稳定且可序列化的错误信息
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export function toNexumErrorInfo(error: unknown, context: NexumErrorContext = {}): NexumErrorInfo {
  // 已经验证过的公共错误不重新推断，避免 JSON round-trip 丢失稳定字段。
  if (isNexumErrorInfo(error)) return error
  const modelDetails = error instanceof NexumModelError ? error.details : undefined
  const code = resolveNexumErrorCode(error, context.code)
  const phase = resolveNexumErrorPhase(context.phase, modelDetails?.phase, code)
  const diagnostics = sanitizeErrorDiagnostics(error, modelDetails, context.diagnostics)
  return createErrorInfo(code, phase, diagnostics, context)
}
/**
 * 判断未知值是否已经符合统一错误信息契约。
 *
 * 校验会拒绝数组、继承字段、未知字段、策略不匹配字段和不安全诊断。
 *
 * @param value - 待判断的未知值
 * @returns 值是否为完整且安全的统一错误信息
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export function isNexumErrorInfo(value: unknown): value is NexumErrorInfo {
  if (!isNexumPlainRecord(value)) return false
  if (!hasOnlyErrorInfoKeys(value) || !hasOwnRequiredErrorInfoKeys(value)) return false
  if (!isNexumErrorCode(value.code)) return false
  return matchesErrorPolicy(value) && hasSafeErrorMetadata(value)
}
// EOF
/**
 * 将模型详情和调用上下文转成安全诊断。
 *
 * @param error - 原始异常
 * @param modelDetails - 模型错误的结构化详情
 * @param diagnostics - 调用边界提供的诊断
 * @returns 安全诊断对象
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function sanitizeErrorDiagnostics(
  error: unknown,
  modelDetails: NexumModelErrorDetails | undefined,
  diagnostics: NexumErrorDiagnostics | undefined,
): NexumErrorDiagnostics {
  return sanitizeNexumDiagnostics(error, modelDetails, diagnostics)
}

/**
 * 创建策略完整的统一错误信息。
 *
 * @param code - 稳定错误码
 * @param phase - 稳定错误阶段
 * @param diagnostics - 安全诊断
 * @param context - 链路上下文
 * @returns 统一错误信息
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function createErrorInfo(code: NexumErrorCode, phase: NexumErrorPhase, diagnostics: NexumErrorDiagnostics, context: NexumErrorContext): NexumErrorInfo {
  const policy = NEXUM_ERROR_POLICIES[code]
  return {
    code,
    type: policy.type,
    message: policy.message,
    retryable: policy.retryable,
    recoverable: policy.recoverable,
    recoveryAction: policy.recoveryAction,
    phase,
    fingerprint: createNexumErrorFingerprint(code, policy.type, phase, diagnostics.errorName),
    diagnostics,
    ...safeNexumContextIdentifiers(context),
  }
}

/**
 * 判断对象是否只包含契约允许的自有字段。
 *
 * @param value - 已知为普通对象的错误候选
 * @returns 是否只包含白名单字段
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function hasOnlyErrorInfoKeys(value: Record<string, unknown>): boolean {
  return Object.keys(value).every((key) => NEXUM_ERROR_INFO_KEYS.includes(key as (typeof NEXUM_ERROR_INFO_KEYS)[number]))
}

/**
 * 判断契约必填字段是否都是自有字段。
 *
 * @param value - 错误候选对象
 * @returns 必填字段是否全部自有
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function hasOwnRequiredErrorInfoKeys(value: Record<string, unknown>): boolean {
  return NEXUM_REQUIRED_ERROR_INFO_KEYS.every((key) => Object.prototype.hasOwnProperty.call(value, key))
}

/**
 * 判断错误的分类字段是否与集中策略一致。
 *
 * @param value - 错误候选对象
 * @returns 分类、消息、恢复策略是否一致
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function matchesErrorPolicy(value: Record<string, unknown>): boolean {
  const policy = NEXUM_ERROR_POLICIES[value.code as NexumErrorCode]
  return (
    isNexumErrorType(value.type) &&
    value.type === policy.type &&
    value.message === policy.message &&
    value.retryable === policy.retryable &&
    value.recoverable === policy.recoverable &&
    isNexumRecoveryAction(value.recoveryAction) &&
    value.recoveryAction === policy.recoveryAction
  )
}

/**
 * 判断错误的阶段、诊断、链路标识和指纹是否安全。
 *
 * @param value - 错误候选对象
 * @returns 元数据是否满足安全契约
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function hasSafeErrorMetadata(value: Record<string, unknown>): boolean {
  if (!isNexumErrorPhase(value.phase) || !isNexumSafeDiagnostics(value.diagnostics)) return false
  if (!isNexumSafeOptionalIdentifier(value.traceId) || !isNexumSafeOptionalIdentifier(value.requestId)) return false
  if (!isNexumSafeOptionalIdentifier(value.runID) || !isNexumSafeOptionalIdentifier(value.executionID)) return false
  if (!isNexumErrorFingerprint(value.fingerprint)) return false
  const diagnostics = value.diagnostics
  return value.fingerprint === createNexumErrorFingerprint(value.code as NexumErrorCode, value.type as NexumErrorType, value.phase, diagnostics.errorName)
}

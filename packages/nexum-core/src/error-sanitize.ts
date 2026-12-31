/**
 * Nexum 统一错误的诊断白名单、标识符校验和安全上下文处理。
 *
 * 所有字符串只允许安全 identifier 格式，原始 prompt、脚本、凭据和堆栈不会进入公共诊断。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */

import type { NexumModelErrorDetails as ModelErrorDiagnostics } from "./model.js"
import type { NexumErrorCode, NexumErrorPhase } from "./error-policy.js"

/** 可安全公开的有限诊断字段。 */
export interface NexumErrorDiagnostics {
  readonly errorName?: string
  readonly status?: number
  readonly providerCode?: string
  readonly retryAfterMs?: number
  readonly requestBytes?: number
  readonly providerRequestID?: string
}

/** 结构化错误上下文；链路标识只接受受限字符集。 */
export interface NexumErrorContext {
  readonly code?: NexumErrorCode
  readonly phase?: NexumErrorPhase
  readonly diagnostics?: NexumErrorDiagnostics
  readonly traceId?: string
  readonly requestId?: string
  readonly runID?: string
  readonly executionID?: string
}

/** 经过校验的可选链路标识字段。 */
export interface NexumSafeContextIdentifiers {
  readonly traceId?: string
  readonly requestId?: string
  readonly runID?: string
  readonly executionID?: string
}

const MAX_DIAGNOSTIC_NUMBER = 1_000_000_000
const SENSITIVE_VALUE_PATTERN = /(authorization|cookie|password|secret|token|api[-_]?key|bearer)/i
const SAFE_IDENTIFIER_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/
const NEXUM_DIAGNOSTIC_KEYS = ["errorName", "status", "providerCode", "retryAfterMs", "requestBytes", "providerRequestID"] as const

/**
 * 判断未知值是否为普通自有字段对象。
 *
 * @param value - 待判断的未知值
 * @returns 是否为 Object.prototype 原型的普通对象
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export function isNexumPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype
}

/**
 * 将模型诊断和边界上下文合并为安全白名单字段。
 *
 * @param error - 原始异常，仅用于读取安全异常名称
 * @param modelDetails - 现有模型错误的结构化详情
 * @param context - 调用边界提供的诊断上下文
 * @returns 脱敏且有界的公共诊断
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export function sanitizeNexumDiagnostics(
  error: unknown,
  modelDetails: ModelErrorDiagnostics | undefined,
  context: NexumErrorDiagnostics | undefined,
): NexumErrorDiagnostics {
  const source = { ...modelDetails, ...context }
  const errorName = safeDiagnosticString(source.errorName) ?? safeDiagnosticString(errorNameOf(error))
  const providerCode = safeDiagnosticString(source.providerCode)
  const providerRequestID = safeDiagnosticString(source.providerRequestID)
  const status = safeHttpStatus(source.status)
  const retryAfterMs = safeDiagnosticNumber(source.retryAfterMs)
  const requestBytes = safeDiagnosticNumber(source.requestBytes)
  return {
    ...(errorName ? { errorName } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(providerCode ? { providerCode } : {}),
    ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
    ...(requestBytes !== undefined ? { requestBytes } : {}),
    ...(providerRequestID ? { providerRequestID } : {}),
  }
}

/**
 * 判断诊断对象是否只包含安全的自有字段和值。
 *
 * @param value - 待校验的未知诊断
 * @returns 诊断是否满足公共安全契约
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export function isNexumSafeDiagnostics(value: unknown): value is NexumErrorDiagnostics {
  if (!isNexumPlainRecord(value) || !Object.keys(value).every(isDiagnosticKey)) return false
  return (
    isSafeOptionalDiagnosticString(value.errorName) &&
    safeHttpStatus(value.status) === value.status &&
    isSafeOptionalDiagnosticString(value.providerCode) &&
    safeDiagnosticNumber(value.retryAfterMs) === value.retryAfterMs &&
    safeDiagnosticNumber(value.requestBytes) === value.requestBytes &&
    isSafeOptionalDiagnosticString(value.providerRequestID)
  )
}

/**
 * 过滤公共链路标识，拒绝任意文本内容。
 *
 * @param context - 结构化错误上下文
 * @returns 安全链路标识字段
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export function safeNexumContextIdentifiers(context: NexumErrorContext): NexumSafeContextIdentifiers {
  const traceId = safeIdentifier(context.traceId)
  const requestId = safeIdentifier(context.requestId)
  const runID = safeIdentifier(context.runID)
  const executionID = safeIdentifier(context.executionID)
  return {
    ...(traceId ? { traceId } : {}),
    ...(requestId ? { requestId } : {}),
    ...(runID ? { runID } : {}),
    ...(executionID ? { executionID } : {}),
  }
}

/** 判断可选链路标识是否为空或安全 identifier。 */
export function isNexumSafeOptionalIdentifier(value: unknown): boolean {
  return value === undefined || safeIdentifier(value) === value
}

/**
 * 读取可安全公开的异常名称，不读取异常消息或堆栈。
 *
 * @param error - 原始异常
 * @returns 异常名称或 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function errorNameOf(error: unknown): string | undefined {
  if (error instanceof Error && typeof error.name === "string") return error.name
  if (!isNexumPlainRecord(error) || typeof error.name !== "string") return undefined
  return error.name
}

/**
 * 校验并返回 identifier 形态的诊断字符串。
 *
 * @param value - 未知诊断值
 * @returns 安全诊断字符串或 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function safeDiagnosticString(value: unknown): string | undefined {
  if (typeof value !== "string" || SENSITIVE_VALUE_PATTERN.test(value)) return undefined
  return safeIdentifier(value)
}

/**
 * 限制普通数值诊断的范围和精度。
 *
 * @param value - 未知数值
 * @returns 安全非负整数或 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function safeDiagnosticNumber(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return undefined
  return Math.min(Math.floor(value), MAX_DIAGNOSTIC_NUMBER)
}

/**
 * 校验 HTTP status 必须是 100 到 599 的整数。
 *
 * @param value - 未知 HTTP status
 * @returns 合法 HTTP status 或 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function safeHttpStatus(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 100 || value > 599) return undefined
  return value
}

/**
 * 校验公共字符串只能使用受限 identifier 字符集。
 *
 * @param value - 未知字符串
 * @returns 安全 identifier 或 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function safeIdentifier(value: unknown): string | undefined {
  if (typeof value !== "string" || !SAFE_IDENTIFIER_PATTERN.test(value)) return undefined
  return value
}

/**
 * 判断诊断键是否在白名单内。
 *
 * @param value - 诊断键
 * @returns 是否为允许的诊断键
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function isDiagnosticKey(value: string): boolean {
  return NEXUM_DIAGNOSTIC_KEYS.includes(value as (typeof NEXUM_DIAGNOSTIC_KEYS)[number])
}

/**
 * 判断可选诊断字符串是否为空或安全。
 *
 * @param value - 未知诊断字符串
 * @returns 是否安全
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function isSafeOptionalDiagnosticString(value: unknown): boolean {
  return value === undefined || safeDiagnosticString(value) === value
}

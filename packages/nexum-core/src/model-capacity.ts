/** Nexum 模型容量的协议中立校验和本地预算规则。 */

/**
 * Core 默认允许的最大输出 token 上限。
 */
export const NEXUM_GLOBAL_MAX_OUTPUT_TOKENS = 128_000

/**
 * 缺少模型容量元数据时使用的上下文窗口兜底值。
 */
export const NEXUM_FALLBACK_CONTEXT_WINDOW = 256_000

/**
 * 缺少模型容量元数据时使用的最大输出兜底值（上下文窗口的 30%）。
 */
export const NEXUM_FALLBACK_MAX_OUTPUT_TOKENS = 76_800

/**
 * 模型容量字段的协议中立输入。
 */
export interface NexumModelCapacityInput {
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
}

export type NexumModelCapacityIssue =
  | "missing_context_window"
  | "missing_max_output_tokens"
  | "invalid_context_window"
  | "invalid_max_output_tokens"
  | "max_output_exceeds_context"

/**
 * 校验模型容量不变量。
 *
 * @param input - 待校验的容量字段
 * @param required - 是否要求同时提供两个容量字段
 * @returns 容量问题；undefined 表示字段合法
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
export function validateNexumModelCapacity(input: NexumModelCapacityInput, required = false): NexumModelCapacityIssue | undefined {
  if (required && input.contextWindow === undefined) return "missing_context_window"
  if (required && input.maxOutputTokens === undefined) return "missing_max_output_tokens"
  if (input.contextWindow !== undefined && !isPositiveInteger(input.contextWindow)) return "invalid_context_window"
  if (input.maxOutputTokens !== undefined && !isPositiveInteger(input.maxOutputTokens)) return "invalid_max_output_tokens"
  if (input.contextWindow !== undefined && input.maxOutputTokens !== undefined && input.maxOutputTokens > input.contextWindow) {
    return "max_output_exceeds_context"
  }
  return undefined
}

/**
 * 判断值是否为正整数容量。
 *
 * @param value - 待校验值
 * @returns 是否为有限正整数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
export function isPositiveInteger(value: number): boolean {
  return Number.isInteger(value) && Number.isFinite(value) && value > 0
}


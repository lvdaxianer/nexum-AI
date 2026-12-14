/**
 * 内部演示 Runtime 默认主动压缩阈值。
 */
export const DEFAULT_COMPACTION_THRESHOLD = 8_000

/**
 * 解析内部演示 Runtime 的上下文压缩阈值。
 *
 * @param value 环境变量中的原始阈值
 * @returns 正整数阈值，未配置时返回默认值，显式关闭时返回 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
export function resolveCompactionThreshold(value: string | undefined): number | undefined {
  if (value === undefined) return DEFAULT_COMPACTION_THRESHOLD
  const threshold = Number(value)
  if (!Number.isFinite(threshold) || threshold <= 0) return undefined
  return Math.floor(threshold)
}

/**
 * 解析内部演示 Runtime 的上下文压缩阈值。
 *
 * @param value 环境变量中的原始阈值
 * @returns 显式配置的正整数阈值；未配置或显式关闭时返回 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
export function resolveCompactionThreshold(value: string | undefined): number | undefined {
  if (value === undefined) return undefined
  const threshold = Number(value)
  if (!Number.isFinite(threshold) || threshold <= 0) return undefined
  return Math.floor(threshold)
}

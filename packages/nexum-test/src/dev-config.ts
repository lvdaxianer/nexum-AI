const DEFAULT_TEST_WORKBENCH_API_PORT = 4097
const DEFAULT_TEST_FIRST_TOKEN_TIMEOUT_MS = 10_000
const MAX_TCP_PORT = 65_535

/**
 * 解析 Test Workbench 的本地 API 端口。
 *
 * @param value - 环境变量中的端口值
 * @returns 可用的 TCP 端口；输入无效时返回默认端口
 * @author lvdaxianer@yeah.net
 * @date 2026-12-18
 */
export function resolveTestWorkbenchApiPort(value: string | undefined): number {
  const port = Number(value)
  // 合法端口直接复用；其他输入统一回退到 Workbench 默认端口。
  if (Number.isSafeInteger(port) && port > 0 && port <= MAX_TCP_PORT) return port
  return DEFAULT_TEST_WORKBENCH_API_PORT
}

/**
 * 解析 Test Workbench 的首个有效模型增量超时。
 *
 * @param value - 环境变量中的毫秒值
 * @returns 正整数超时毫秒数；输入无效时使用交互式默认值
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
export function resolveTestWorkbenchFirstTokenTimeout(value: string | undefined): number {
  const timeout = Number(value)
  if (Number.isSafeInteger(timeout) && timeout > 0) return timeout
  return DEFAULT_TEST_FIRST_TOKEN_TIMEOUT_MS
}

/**
 * 根据 API 端口构造供 UI 使用的本地 URL。
 *
 * @param port - Test Workbench API 端口
 * @returns 本地 Nexum API 地址
 * @author lvdaxianer@yeah.net
 * @date 2026-12-18
 */
export function testWorkbenchApiUrl(port: number): string {
  return `http://127.0.0.1:${port}`
}

/**
 * 为 Vite UI 创建与 Runtime 对齐的环境变量。
 *
 * @param port - Test Workbench API 端口
 * @param environment - 需要传给 UI 子进程的环境变量
 * @returns 覆盖为当前 Workbench API 地址后的环境变量
 * @author lvdaxianer@yeah.net
 * @date 2026-12-18
 */
export function createTestWorkbenchUiEnvironment(
  port: number,
  environment: Record<string, string | undefined>,
): Record<string, string | undefined> {
  return { ...environment, VITE_NEXUM_API_URL: testWorkbenchApiUrl(port) }
}

/**
 * 管理 ChatSurface 主事件流的连接和重连 timer。
 *
 * 连接由调用方在替换旧 controller 后重新 begin；timer 只允许排队一次。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-07
 */
/**
 * 管理 ChatSurface 单次挂载实例的生命周期令牌，组件卸载后永久拒绝迟到异步任务继续执行。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-28
 */
export function createSurfaceLifecycleTokens() {
  let token = 0
  let disposed = false
  return {
    current: () => token,
    next() {
      token += 1
      return token
    },
    invalidate() {
      disposed = true
      token += 1
    },
    isActive: (candidate: number) => !disposed && candidate === token,
  }
}

export function createEventConnectionCoordinator() {
  let active = false
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined
  let resolveIdle: () => void = () => undefined
  let idlePromise = Promise.resolve()

  return {
    begin() {
      if (active) return false
      active = true
      idlePromise = new Promise((resolve) => { resolveIdle = resolve })
      return true
    },
    finish() {
      if (!active) return
      active = false
      resolveIdle()
      resolveIdle = () => undefined
    },
    async waitForIdle() {
      await idlePromise
    },
    schedule(callback: () => void, delayMs: number) {
      if (active || reconnectTimer) return false
      reconnectTimer = globalThis.setTimeout(() => {
        reconnectTimer = undefined
        if (!active) callback()
      }, delayMs)
      return true
    },
    cancel() {
      if (reconnectTimer) globalThis.clearTimeout(reconnectTimer)
      reconnectTimer = undefined
    },
  }
}

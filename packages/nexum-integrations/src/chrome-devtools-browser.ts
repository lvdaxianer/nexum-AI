import type { NexumBrowserAdapter, NexumBrowserBackend } from "@nexum/core"
import { NexumBrowserError } from "@nexum/core"
import type { BrowserAdapterDescriptor, BrowserAdapterSelection } from "@nexum/protocol"
import { createCdpBrowserBackend, type NexumRemoteBrowserTransport } from "./remote-browser.ts"

export interface ChromeDevToolsBrowserAdapterOptions {
  readonly transport: NexumRemoteBrowserTransport
}

/**
 * 创建 Chrome DevTools Protocol 的标准 Browser Adapter。
 * @param options CDP Remote Transport 配置
 * @returns 可注册到 Browser Adapter Registry 的 Adapter
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export function createChromeDevToolsBrowserAdapter(options: ChromeDevToolsBrowserAdapterOptions): NexumBrowserAdapter {
  const descriptor = createDescriptor(options.transport)
  return {
    descriptor,
    createBackend: (_selection: BrowserAdapterSelection) => createBackend(options.transport),
  }
}

/**
 * 根据 CDP Transport 的实际能力生成稳定 Adapter 描述。
 * @param transport CDP Remote Transport
 * @returns Chrome DevTools Adapter 描述
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function createDescriptor(transport: NexumRemoteBrowserTransport): BrowserAdapterDescriptor {
  return {
    adapterID: "chrome-devtools",
    name: "Chrome DevTools",
    status: transport.descriptor.status,
    modes: ["normalized"],
    capabilities: transport.descriptor.capabilities,
  }
}

/**
 * 创建带稳定上游错误边界的 CDP Backend，不提供本地 fallback。
 * @param transport CDP Remote Transport
 * @returns CDP Browser Backend
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function createBackend(transport: NexumRemoteBrowserTransport): NexumBrowserBackend {
  const backend = createCdpBrowserBackend(transport)
  return {
    ...backend,
    createSession: (input) => upstream(() => backend.createSession(input)),
    closeSession: (sessionID) => upstream(() => backend.closeSession(sessionID)),
    createPage: (session, input) => upstream(() => backend.createPage(session, input)),
    closePage: backend.closePage ? (session, page) => upstream(() => backend.closePage!(session, page)) : undefined,
    observe: (session, page, input) => upstream(() => backend.observe(session, page, input)),
    act: (session, page, action) => upstream(() => backend.act(session, page, action)),
    diagnostics: backend.diagnostics ? (session, page, input) => upstream(() => backend.diagnostics!(session, page, input)) : undefined,
    close: backend.close ? () => upstream(() => backend.close!()) : undefined,
  }
}

/**
 * 将 CDP Transport 异常归一化为稳定 Browser 错误，避免泄露上游异常文本。
 * @param operation CDP 调用
 * @returns CDP 调用结果
 * @throws {NexumBrowserError} CDP 调用失败时抛出稳定错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
async function upstream<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch {
    throw new NexumBrowserError("browser_upstream_failed", "Chrome DevTools 上游调用失败")
  }
}

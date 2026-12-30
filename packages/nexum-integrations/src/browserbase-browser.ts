import type {
  BrowserAction,
  BrowserActionResult,
  BrowserBackendDescriptor,
  BrowserObservation,
  BrowserObserveInput,
  BrowserPage,
  BrowserPageCreateInput,
  BrowserSession,
} from "@nexum/protocol"
import type { NexumBrowserAdapter, NexumBrowserBackend } from "@nexum/core"
import { NexumBrowserError } from "@nexum/core"
import type { BrowserAdapterDescriptor, BrowserAdapterSelection } from "@nexum/protocol"

export type BrowserbaseSessionCreateInput = {
  readonly credentialRef: string
  readonly workspaceID: string
  readonly profileID?: string
  readonly timeoutMs?: number
}

export interface BrowserbaseTransport {
  readonly createSession: (input: BrowserbaseSessionCreateInput) => Promise<{ readonly remoteSessionID: string }>
  readonly closeSession: (remoteSessionID: string) => Promise<void>
  readonly createPage: (remoteSessionID: string, session: BrowserSession, input: BrowserPageCreateInput) => Promise<Omit<BrowserPage, "id" | "browserSessionID">>
  readonly closePage?: (remoteSessionID: string, session: BrowserSession, page: BrowserPage) => Promise<void>
  readonly observe: (remoteSessionID: string, session: BrowserSession, page: BrowserPage, input: BrowserObserveInput) => Promise<Omit<BrowserObservation, "observationID" | "revision">>
  readonly act: (remoteSessionID: string, session: BrowserSession, page: BrowserPage, action: BrowserAction) => Promise<Omit<BrowserActionResult, "actionID" | "pageID">>
  readonly close?: () => Promise<void>
}

export interface BrowserbaseBrowserAdapterOptions {
  readonly transport: BrowserbaseTransport
  readonly credentialRef: string
  readonly sessionTimeoutMs?: number
}

/**
 * 创建 Browserbase 标准 Browser Adapter，只允许通过 credentialRef 访问远程凭据。
 * @param options Browserbase Transport 和凭据引用配置
 * @returns 可注册到 Browser Adapter Registry 的 Adapter
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export function createBrowserbaseBrowserAdapter(options: BrowserbaseBrowserAdapterOptions): NexumBrowserAdapter {
  const descriptor = createDescriptor()
  return { descriptor, createBackend: (_selection: BrowserAdapterSelection) => createBackend(options, descriptor) }
}

/**
 * 创建 Browserbase Adapter 的稳定能力描述。
 * @returns Browserbase Adapter 描述
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function createDescriptor(): BrowserAdapterDescriptor {
  const capabilities: BrowserAdapterDescriptor["capabilities"] = [
    "browser.session.create",
    "browser.session.close",
    "browser.page.create",
    "browser.page.close",
    "browser.observe",
    "browser.navigate",
    "browser.click",
    "browser.fill",
    "browser.press",
    "browser.scroll",
    "browser.wait",
    "browser.screenshot",
  ]
  return { adapterID: "browserbase", name: "Browserbase", status: "available", modes: ["normalized"], capabilities }
}

/**
 * 将 Browserbase 远程 Session 映射到 Nexum Session，并保持清理幂等。
 * @param options Browserbase 配置
 * @param descriptor Adapter 描述
 * @returns Browserbase Backend
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function createBackend(options: BrowserbaseBrowserAdapterOptions, descriptor: BrowserAdapterDescriptor): NexumBrowserBackend {
  const remoteSessions = new Map<string, string>()
  let closed = false
  return {
    descriptor: createBackendDescriptor(descriptor),
    createSession: async (input) => {
      if (!options.credentialRef.trim()) throw new NexumBrowserError("browser_credential_not_configured", "Browserbase credentialRef 未配置")
      const remote = await upstream(() => options.transport.createSession({
        credentialRef: options.credentialRef,
        workspaceID: input.workspaceID,
        ...(input.profileID ? { profileID: input.profileID } : {}),
        ...(options.sessionTimeoutMs !== undefined ? { timeoutMs: options.sessionTimeoutMs } : {}),
      }))
      remoteSessions.set(input.sessionID, remote.remoteSessionID)
    },
    closeSession: async (sessionID) => {
      const remoteSessionID = remoteSessions.get(sessionID)
      if (!remoteSessionID) return
      await upstream(() => options.transport.closeSession(remoteSessionID))
      remoteSessions.delete(sessionID)
    },
    createPage: async (session, input) => upstream(() => options.transport.createPage(requireRemoteSession(remoteSessions, session.id), session, input)),
    closePage: async (session, page) => {
      if (options.transport.closePage) await upstream(() => options.transport.closePage!(requireRemoteSession(remoteSessions, session.id), session, page))
    },
    observe: async (session, page, input) => upstream(() => options.transport.observe(requireRemoteSession(remoteSessions, session.id), session, page, input)),
    act: async (session, page, action) => upstream(() => options.transport.act(requireRemoteSession(remoteSessions, session.id), session, page, action)),
    close: async () => {
      if (closed) return
      await Promise.all([...remoteSessions.values()].map((remoteSessionID) => upstream(() => options.transport.closeSession(remoteSessionID))))
      remoteSessions.clear()
      if (options.transport.close) await upstream(() => options.transport.close!())
      closed = true
    },
  }
}

/**
 * 创建 Backend 描述，固定使用 Browserbase 的远程 Backend 类型。
 * @param descriptor Adapter 描述
 * @returns Backend 描述
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function createBackendDescriptor(descriptor: BrowserAdapterDescriptor): BrowserBackendDescriptor {
  return { backend: "headless-remote", status: descriptor.status, headed: false, capabilities: descriptor.capabilities }
}

/**
 * 获取 Nexum Session 对应的 Browserbase 远程 Session 标识。
 * @param sessions 远程 Session 映射
 * @param sessionID Nexum Session 标识
 * @returns Browserbase 远程 Session 标识
 * @throws {NexumBrowserError} 映射不存在时抛出稳定错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function requireRemoteSession(sessions: Map<string, string>, sessionID: string): string {
  const remoteSessionID = sessions.get(sessionID)
  if (!remoteSessionID) throw new NexumBrowserError("browser_session_not_found", "Browserbase Remote Session 不存在", sessionID)
  return remoteSessionID
}

/**
 * 归一化 Browserbase Transport 的异常，不泄露 API Key 或远程连接详情。
 * @param operation Transport 调用
 * @returns Transport 调用结果
 * @throws {NexumBrowserError} Transport 失败时抛出稳定错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
async function upstream<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof NexumBrowserError) throw error
    throw new NexumBrowserError("browser_upstream_failed", "Browserbase Transport 调用失败")
  }
}

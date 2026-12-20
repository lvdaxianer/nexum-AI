import type {
  BrowserAction,
  BrowserActionResult,
  BrowserObservation,
  BrowserPage,
  BrowserPageCreateInput,
  BrowserSession,
  BrowserSessionCreateInput,
  BrowserObserveInput,
} from "@nexum/protocol"
import { createNexumBrowserEventPublisher } from "./browser-events.js"
import { createNexumBrowserPermissionPolicy } from "./browser-permission.js"
import { createNexumBrowserSessionState } from "./browser-session.js"
import {
  NexumBrowserError,
  type NexumBrowserBackend,
  type NexumBrowserCallerContext,
  type NexumBrowserEventSink,
  type NexumBrowserPermissionPolicy,
} from "./browser-port.js"

export interface NexumBrowserControllerOptions {
  readonly backend: NexumBrowserBackend
  readonly permission?: NexumBrowserPermissionPolicy
  readonly events?: NexumBrowserEventSink
  readonly now?: () => string
}

export interface NexumBrowserController {
  readonly createSession: (input: BrowserSessionCreateInput) => Promise<BrowserSession>
  readonly closeSession: (sessionID: string, caller?: NexumBrowserCallerContext) => Promise<void>
  readonly listSessions: () => readonly BrowserSession[]
  readonly createPage: (sessionID: string, input: BrowserPageCreateInput, caller?: NexumBrowserCallerContext) => Promise<BrowserPage>
  readonly closePage: (pageID: string, caller?: NexumBrowserCallerContext) => Promise<void>
  readonly observe: (pageID: string, input?: BrowserObserveInput, caller?: NexumBrowserCallerContext) => Promise<BrowserObservation>
  readonly act: (pageID: string, action: BrowserAction, caller?: NexumBrowserCallerContext) => Promise<BrowserActionResult>
}

export function createNexumBrowserController(options: NexumBrowserControllerOptions): NexumBrowserController {
  const now = options.now ?? (() => new Date().toISOString())
  const state = createNexumBrowserSessionState()
  const sessions = state.sessions
  const pages = state.pages
  const observations = state.observations
  const actionResults = state.actionResults
  const permission = options.permission ?? createNexumBrowserPermissionPolicy({
    allowedHosts: ["localhost", "127.0.0.1", "::1", "[::1]"],
  })
  const events = createNexumBrowserEventPublisher({
    sink: options.events,
    now,
    createID,
  })

  return {
    createSession: async (input) => {
      if (input.backend !== options.backend.descriptor.backend) {
        throw new NexumBrowserError("browser_backend_unavailable", `Browser Backend 不可用：${input.backend}`)
      }
      if (options.backend.descriptor.status !== "available") {
        throw new NexumBrowserError("browser_backend_unavailable", `Browser Backend 当前不可用：${input.backend}`)
      }
      const sessionID = createID("browser-session")
      const session: BrowserSession = {
        id: sessionID,
        workspaceID: input.workspaceID,
        ...(input.ownerSessionID ? { ownerSessionID: input.ownerSessionID } : {}),
        backend: input.backend,
        ...(input.profileID ? { profileID: input.profileID } : {}),
        capabilities: options.backend.descriptor.capabilities,
        status: "starting",
        createdAt: now(),
      }
      await options.backend.createSession({ ...input, sessionID })
      const ready = { ...session, status: "ready" as const }
      sessions.set(sessionID, ready)
      await events.session(ready, "browser.session.created")
      return ready
    },
    closeSession: async (sessionID, caller) => {
      const session = requireSession(sessions, sessionID)
      assertOwner(session, caller)
      const sessionPages = [...pages.values()].filter((page) => page.browserSessionID === sessionID)
      for (const page of sessionPages) await closePage(page.id, caller)
      await options.backend.closeSession(sessionID)
      sessions.set(sessionID, { ...session, status: "closed" })
      await events.session({ ...session, status: "closed" }, "browser.session.closed")
    },
    listSessions: () => [...sessions.values()].map((session) => ({ ...session })),
    createPage: async (sessionID, input, caller) => {
      const session = requireSession(sessions, sessionID)
      assertOwner(session, caller)
      assertSessionReady(session)
      const pageID = createID("browser-page")
      const created = await options.backend.createPage(session, { ...input, pageID })
      const page: BrowserPage = { ...created, id: pageID, browserSessionID: sessionID }
      pages.set(pageID, page)
      await events.page(session, page, "browser.page.created")
      return page
    },
    closePage: async (pageID, caller) => closePage(pageID, caller),
    observe: async (pageID, input = {}, caller) => {
      const page = requirePage(pages, pageID)
      const session = requireSession(sessions, page.browserSessionID)
      assertOwner(session, caller)
      assertSessionReady(session)
      const previous = observations.get(pageID)
      const observed = await options.backend.observe(session, page, input)
      const observation: BrowserObservation = {
        ...observed,
        observationID: createID("browser-observation"),
        revision: (previous?.revision ?? 0) + 1,
        browserSessionID: session.id,
        pageID,
        occurredAt: now(),
      }
      observations.set(pageID, observation)
      await events.observation(session, observation)
      return observation
    },
    act: async (pageID, action, caller) => {
      const page = requirePage(pages, pageID)
      if (action.pageID !== pageID) throw new NexumBrowserError("browser_invalid_request", "Browser Action 与 Page 不匹配", pageID)
      const session = requireSession(sessions, page.browserSessionID)
      assertOwner(session, caller)
      assertSessionReady(session)
      const idempotencyKey = action.idempotencyKey ? `${pageID}:${action.idempotencyKey}` : undefined
      if (idempotencyKey && actionResults.has(idempotencyKey)) return actionResults.get(idempotencyKey)!
      const current = observations.get(pageID)
      if (requiresObservation(action) && (!current || current.observationID !== action.observationID || current.revision !== action.revision)) {
        throw new NexumBrowserError("browser_observation_stale", "Browser Observation 已过期，请重新获取页面状态", pageID)
      }
      if (!(await permission.authorize({ session, page, action }))) {
        const code = action.type === "navigate" ? "browser_navigation_denied" : "browser_profile_denied"
        throw new NexumBrowserError(code, "Browser Action 被权限策略拒绝", action.actionID)
      }
      await events.action(session, page, action, "browser.action.started")
      const result = await options.backend.act(session, page, action)
      const completed: BrowserActionResult = { ...result, actionID: action.actionID, pageID }
      if (idempotencyKey) actionResults.set(idempotencyKey, completed)
      await events.action(session, page, action, completed.status === "completed" ? "browser.action.completed" : "browser.action.failed", completed)
      return completed
    },
  }

  async function closePage(pageID: string, caller?: NexumBrowserCallerContext): Promise<void> {
    const page = requirePage(pages, pageID)
    const session = requireSession(sessions, page.browserSessionID)
    assertOwner(session, caller)
    await options.backend.closePage?.(session, page)
    pages.delete(pageID)
    observations.delete(pageID)
    await events.page(session, page, "browser.page.closed")
  }
}

function requireSession(sessions: Map<string, BrowserSession>, sessionID: string): BrowserSession {
  const session = sessions.get(sessionID)
  if (!session) throw new NexumBrowserError("browser_session_not_found", "Browser Session 不存在", sessionID)
  return session
}

function requirePage(pages: Map<string, BrowserPage>, pageID: string): BrowserPage {
  const page = pages.get(pageID)
  if (!page) throw new NexumBrowserError("browser_page_not_found", "Browser Page 不存在", pageID)
  return page
}

function assertOwner(session: BrowserSession, caller: NexumBrowserCallerContext | undefined): void {
  if (caller?.workspaceID && caller.workspaceID !== session.workspaceID) {
    throw new NexumBrowserError("browser_ownership_denied", "Browser Session 不属于当前 Workspace", session.id)
  }
  if (session.ownerSessionID && caller?.callerSessionID !== session.ownerSessionID) {
    throw new NexumBrowserError("browser_ownership_denied", "Browser Session 不属于当前 Session", session.id)
  }
}

function assertSessionReady(session: BrowserSession): void {
  if (session.status !== "ready") throw new NexumBrowserError("browser_closed", "Browser Session 已关闭", session.id)
}

function requiresObservation(action: BrowserAction): action is Extract<BrowserAction, { readonly observationID: string }> {
  return action.type === "click" || action.type === "fill" || action.type === "press" || action.type === "scroll" || action.type === "wait"
}

function createID(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`
}

export { NexumBrowserError } from "./browser-port.js"
export type {
  NexumBrowserBackend,
  NexumBrowserCallerContext,
  NexumBrowserEventSink,
  NexumBrowserPermissionPolicy,
} from "./browser-port.js"

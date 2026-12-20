import { expect, test } from "bun:test"
import {
  createNexumBrowserController,
  NexumBrowserError,
  type NexumBrowserBackend,
} from "../src/browser-controller.ts"
import type {
  BrowserAction,
  BrowserActionResult,
  BrowserBackendDescriptor,
  BrowserObservation,
  BrowserPage,
  BrowserSession,
  BrowserSessionCreateInput,
} from "@nexum/protocol"

const createdAt = "2026-12-20T00:00:00.000Z"

test("BrowserController 隔离 owner，并为 observation/action 发布有序事件", async () => {
  const events: Array<{ readonly type: string; readonly data?: Record<string, unknown> }> = []
  const controller = createNexumBrowserController({
    backend: createFakeBackend(),
    events: {
      publish: async (event) => {
        events.push(event)
      },
    },
  })
  const session = await controller.createSession({
    workspaceID: "workspace_001",
    ownerSessionID: "session_a",
    backend: "headless-local",
  })
  const page = await controller.createPage(session.id, { url: "http://localhost:3000" }, { callerSessionID: "session_a" })
  const observation = await controller.observe(page.id, {}, { callerSessionID: "session_a" })
  const action: BrowserAction = {
    type: "click",
    actionID: "action_001",
    pageID: page.id,
    observationID: observation.observationID,
    revision: observation.revision,
    elementRef: "@e1",
  }

  await expect(controller.observe(page.id, {}, { callerSessionID: "session_b" })).rejects.toMatchObject({
    code: "browser_ownership_denied",
  })
  await expect(controller.act(page.id, action, { callerSessionID: "session_a" })).resolves.toMatchObject({
    status: "completed",
  })
  expect(events.map((event) => event.type)).toEqual([
    "browser.session.created",
    "browser.page.created",
    "browser.page.observed",
    "browser.action.started",
    "browser.action.completed",
  ])
})

test("旧 observation revision 被拒绝且不会调用 backend action", async () => {
  const backend = createFakeBackend()
  const controller = createNexumBrowserController({ backend })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-local" })
  const page = await controller.createPage(session.id, { url: "http://localhost:3000" })
  const first = await controller.observe(page.id)
  await controller.observe(page.id)
  const stale: BrowserAction = {
    type: "click",
    actionID: "action_stale",
    pageID: page.id,
    observationID: first.observationID,
    revision: first.revision,
    elementRef: "@e1",
  }

  await expect(controller.act(page.id, stale)).rejects.toBeInstanceOf(NexumBrowserError)
  await expect(controller.act(page.id, stale)).rejects.toMatchObject({ code: "browser_observation_stale" })
  expect(backend.actions).toHaveLength(0)
})

test("导航权限拒绝时不调用 backend，并返回稳定错误", async () => {
  const backend = createFakeBackend()
  const controller = createNexumBrowserController({
    backend,
    permission: {
      authorize: ({ action }) => action.type !== "navigate" || action.url.startsWith("http://localhost"),
    },
  })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-local" })
  const page = await controller.createPage(session.id, { url: "http://localhost:3000" })
  const action: BrowserAction = {
    type: "navigate",
    actionID: "action_denied",
    pageID: page.id,
    url: "https://external.example.com",
  }

  await expect(controller.act(page.id, action)).rejects.toMatchObject({ code: "browser_navigation_denied" })
  expect(backend.actions).toHaveLength(0)
})

function createFakeBackend(): NexumBrowserBackend & { readonly actions: BrowserAction[] } {
  const actions: BrowserAction[] = []
  const descriptor: BrowserBackendDescriptor = {
    backend: "headless-local",
    status: "available",
    headed: false,
    capabilities: ["browser.observe", "browser.click", "browser.navigate", "browser.screenshot"],
  }
  return {
    descriptor,
    actions,
    async createSession(input: BrowserSessionCreateInput & { readonly sessionID: string }): Promise<void> {
      void input
    },
    async closeSession(sessionID: string): Promise<void> {
      void sessionID
    },
    async createPage(session: BrowserSession, input): Promise<Omit<BrowserPage, "id" | "browserSessionID">> {
      return {
        url: input.url ?? "about:blank",
        status: "ready",
        createdAt,
      }
    },
    async observe(session: BrowserSession, page: BrowserPage): Promise<Omit<BrowserObservation, "observationID" | "revision">> {
      return {
        browserSessionID: session.id,
        pageID: page.id,
        url: page.url,
        title: "Demo",
        elementRefs: [{ ref: "@e1", role: "button", name: "Submit" }],
        occurredAt: createdAt,
      }
    },
    async act(session: BrowserSession, page: BrowserPage, action: BrowserAction): Promise<Omit<BrowserActionResult, "actionID" | "pageID">> {
      void session
      void page
      actions.push(action)
      return { status: "completed", completedAt: createdAt }
    },
  }
}

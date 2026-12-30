import { expect, test } from "bun:test"
import { createNexumBrowserController } from "@nexum/core"
import type { BrowserActionResult, BrowserObservation } from "@nexum/protocol"
import { createBrowserbaseBrowserAdapter } from "../src/index.ts"
import type { BrowserbaseTransport } from "../src/browserbase-browser.ts"

test("Browserbase Adapter 只通过 credentialRef 创建隔离 Session 并幂等释放", async () => {
  const transport = createTransport()
  const adapter = createBrowserbaseBrowserAdapter({ transport, credentialRef: "credential:browserbase", sessionTimeoutMs: 60_000 })
  expect(adapter.descriptor).toMatchObject({ adapterID: "browserbase", name: "Browserbase", modes: ["normalized"] })

  const backend = adapter.createBackend({ adapterID: "browserbase", mode: "normalized" })
  const controller = createNexumBrowserController({ backend, permission: { authorize: () => true } })
  const first = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-remote", profileID: "profile_a" })
  const second = await controller.createSession({ workspaceID: "workspace_002", backend: "headless-remote", profileID: "profile_b" })
  const page = await controller.createPage(first.id, { url: "https://example.test" })
  await controller.observe(page.id)
  await controller.act(page.id, { type: "navigate", actionID: "action-001", pageID: page.id, url: "https://example.test/next" })
  await controller.closeSession(first.id)
  await controller.closeSession(first.id)
  await controller.closeSession(second.id)

  expect(transport.sessions).toEqual([
    { credentialRef: "credential:browserbase", workspaceID: "workspace_001", profileID: "profile_a", timeoutMs: 60_000 },
    { credentialRef: "credential:browserbase", workspaceID: "workspace_002", profileID: "profile_b", timeoutMs: 60_000 },
  ])
  expect(transport.closed).toEqual(["remote-1", "remote-2"])
  expect(transport.calls).toEqual(["createPage", "observe", "act"])
})

test("Browserbase Adapter 不接受缺失 credentialRef，并归一化 Transport 失败", async () => {
  const missing = createBrowserbaseBrowserAdapter({ transport: createTransport(), credentialRef: "" })
  const missingBackend = missing.createBackend({ adapterID: "browserbase", mode: "normalized" })
  const missingController = createNexumBrowserController({ backend: missingBackend, permission: { authorize: () => true } })
  await expect(missingController.createSession({ workspaceID: "workspace_001", backend: "headless-remote" })).rejects.toMatchObject({ code: "browser_credential_not_configured" })

  const failing = createBrowserbaseBrowserAdapter({ transport: createTransport({ fail: true }), credentialRef: "credential:browserbase" })
  const failingBackend = failing.createBackend({ adapterID: "browserbase", mode: "normalized" })
  const failingController = createNexumBrowserController({ backend: failingBackend, permission: { authorize: () => true } })
  await expect(failingController.createSession({ workspaceID: "workspace_001", backend: "headless-remote" })).rejects.toMatchObject({ code: "browser_upstream_failed" })
})

test("Browserbase Adapter 的 close 只释放 Transport 一次", async () => {
  let closeCalls = 0
  const transport = createTransport({ close: async () => { closeCalls += 1 } })
  const adapter = createBrowserbaseBrowserAdapter({ transport, credentialRef: "credential:browserbase" })
  const backend = adapter.createBackend({ adapterID: "browserbase", mode: "normalized" })

  await backend.close?.()
  await backend.close?.()

  expect(closeCalls).toBe(1)
})

function createTransport(options: { readonly fail?: boolean; readonly close?: () => Promise<void> } = {}): BrowserbaseTransport & {
  readonly sessions: Array<{ readonly credentialRef: string; readonly workspaceID: string; readonly profileID?: string; readonly timeoutMs?: number }>
  readonly closed: string[]
  readonly calls: string[]
} {
  const sessions: Array<{ readonly credentialRef: string; readonly workspaceID: string; readonly profileID?: string; readonly timeoutMs?: number }> = []
  const closed: string[] = []
  const calls: string[] = []
  return {
    sessions,
    closed,
    calls,
    async createSession(input) {
      if (options.fail) throw new Error("Browserbase unavailable")
      sessions.push(input)
      return { remoteSessionID: `remote-${sessions.length}` }
    },
    async closeSession(remoteSessionID) { closed.push(remoteSessionID) },
    async createPage(_remoteSessionID, _session, input) {
      calls.push("createPage")
      return { url: input.url ?? "about:blank", status: "ready", createdAt: new Date().toISOString() }
    },
    async observe(remoteSessionID, session, page): Promise<Omit<BrowserObservation, "observationID" | "revision">> {
      calls.push("observe")
      return { browserSessionID: session.id, pageID: page.id, url: page.url, elementRefs: [], occurredAt: new Date().toISOString() }
    },
    async act(): Promise<Omit<BrowserActionResult, "actionID" | "pageID">> {
      calls.push("act")
      return { status: "completed", completedAt: new Date().toISOString() }
    },
    close: options.close,
  }
}

import { expect, test } from "bun:test"
import { createCdpBrowserBackend, createHeadlessRemoteBrowserBackend } from "../src/remote-browser.ts"
import type { NexumRemoteBrowserTransport } from "../src/remote-browser.ts"

test("Remote Browser boundary 只切换声明的 Backend，不回退本地浏览器", async () => {
  const transport = createTransport()
  const cdp = createCdpBrowserBackend(transport)
  const remote = createHeadlessRemoteBrowserBackend(transport)
  expect(cdp.descriptor.backend).toBe("cdp-attach")
  expect(remote.descriptor.backend).toBe("headless-remote")
  await cdp.createSession({ workspaceID: "workspace_001", backend: "cdp-attach", sessionID: "browser-session-001" })
  expect(transport.calls).toEqual(["createSession"])
})

function createTransport(): NexumRemoteBrowserTransport & { readonly calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    descriptor: { backend: "headless-remote", status: "available", headed: false, capabilities: ["browser.observe"] },
    createSession: async () => { calls.push("createSession") },
    closeSession: async () => {},
    createPage: async () => ({ url: "about:blank", status: "ready", createdAt: new Date().toISOString() }),
    observe: async (session, page) => ({ browserSessionID: session.id, pageID: page.id, url: "about:blank", elementRefs: [], occurredAt: new Date().toISOString() }),
    act: async () => ({ status: "completed", completedAt: new Date().toISOString() }),
  }
}

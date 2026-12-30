import { expect, test } from "bun:test"
import { createNexumBrowserController } from "@nexum/core"
import type { BrowserActionResult, BrowserBackendDescriptor, BrowserDiagnostic, BrowserDiagnosticInput, BrowserObservation, BrowserPage, BrowserSession } from "@nexum/protocol"
import { createChromeDevToolsBrowserAdapter } from "../src/index.ts"
import type { NexumRemoteBrowserTransport } from "../src/remote-browser.ts"

test("Chrome DevTools Adapter 复用 CDP Remote Backend 并保持生命周期", async () => {
  const transport = createTransport()
  const adapter = createChromeDevToolsBrowserAdapter({ transport })
  expect(adapter.descriptor).toMatchObject({ adapterID: "chrome-devtools", name: "Chrome DevTools", modes: ["normalized"] })

  const backend = adapter.createBackend({ adapterID: "chrome-devtools", mode: "normalized" })
  expect(backend.descriptor.backend).toBe("cdp-attach")
  const controller = createNexumBrowserController({ backend, permission: { authorize: () => true } })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "cdp-attach" })
  const page = await controller.createPage(session.id, { url: "https://example.test" })
  const observation = await controller.observe(page.id)
  await controller.act(page.id, { type: "navigate", actionID: "action-001", pageID: page.id, url: "https://example.test/next" })
  await backend.diagnostics?.(session, page, { kinds: ["console"] })
  expect(observation.url).toBe("https://example.test")
  expect(transport.calls).toEqual(["createSession", "createPage", "observe", "navigate", "diagnostics"])
  await controller.closeSession(session.id)
  await backend.close?.()
  expect(transport.calls).toEqual(["createSession", "createPage", "observe", "navigate", "diagnostics", "closePage", "closeSession", "close"])
})

test("Chrome DevTools Adapter 将上游失败转换为稳定错误", async () => {
  const transport = createTransport({ failCreatePage: true })
  const adapter = createChromeDevToolsBrowserAdapter({ transport })
  const backend = adapter.createBackend({ adapterID: "chrome-devtools", mode: "normalized" })
  const controller = createNexumBrowserController({ backend, permission: { authorize: () => true } })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "cdp-attach" })

  await expect(controller.createPage(session.id, { url: "https://example.test" })).rejects.toMatchObject({ code: "browser_upstream_failed" })
})

test("Chrome DevTools Adapter 为 diagnostics 上游失败保持稳定错误", async () => {
  const transport = createTransport({ failDiagnostics: true })
  const adapter = createChromeDevToolsBrowserAdapter({ transport })
  const backend = adapter.createBackend({ adapterID: "chrome-devtools", mode: "normalized" })
  const controller = createNexumBrowserController({ backend, permission: { authorize: () => true } })
  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "cdp-attach" })
  const page = await controller.createPage(session.id, { url: "https://example.test" })

  await expect(backend.diagnostics?.(session, page, { kinds: ["console"] })).rejects.toMatchObject({ code: "browser_upstream_failed" })
})

function createTransport(options: { readonly failCreatePage?: boolean; readonly failDiagnostics?: boolean } = {}): NexumRemoteBrowserTransport & { readonly calls: string[] } {
  const calls: string[] = []
  const descriptor: BrowserBackendDescriptor = {
    backend: "cdp-attach",
    status: "available",
    headed: true,
    capabilities: ["browser.session.create", "browser.session.close", "browser.page.create", "browser.page.close", "browser.observe", "browser.navigate"],
  }
  return {
    calls,
    descriptor,
    createSession: async () => { calls.push("createSession") },
    closeSession: async () => { calls.push("closeSession") },
    createPage: async (_session: BrowserSession, input) => {
      calls.push("createPage")
      if (options.failCreatePage) throw new Error("CDP disconnected")
      return { url: input.url ?? "about:blank", status: "ready", createdAt: new Date().toISOString() }
    },
    closePage: async () => { calls.push("closePage") },
    observe: async (session: BrowserSession, page: BrowserPage): Promise<Omit<BrowserObservation, "observationID" | "revision">> => {
      calls.push("observe")
      return { browserSessionID: session.id, pageID: page.id, url: page.url, elementRefs: [], occurredAt: new Date().toISOString() }
    },
    act: async (): Promise<Omit<BrowserActionResult, "actionID" | "pageID">> => {
      calls.push("navigate")
      return { status: "completed", completedAt: new Date().toISOString() }
    },
    diagnostics: async (_session: BrowserSession, _page: BrowserPage, _input: BrowserDiagnosticInput): Promise<readonly BrowserDiagnostic[]> => {
      calls.push("diagnostics")
      if (options.failDiagnostics) throw new Error("CDP diagnostics disconnected")
      return []
    },
    close: async () => { calls.push("close") },
  }
}

import { expect, test } from "bun:test"
import { createNexumBrowserAdapterRegistry, type NexumBrowserBackend } from "@nexum/core"
import type { BrowserAdapterSelection, BrowserBackendDescriptor, BrowserObservation, BrowserPage, BrowserSession } from "@nexum/protocol"
import { createEmbeddedRuntime, createNexumApplicationBrowserRuntime } from "../src/index.ts"

test("Application 只初始化用户选择的 Browser Adapter", async () => {
  const backend = createBackend()
  const selection: BrowserAdapterSelection = { adapterID: "selected", mode: "normalized" }
  const registry = createNexumBrowserAdapterRegistry({
    adapters: [{
      descriptor: {
        adapterID: selection.adapterID,
        name: "Selected Browser Adapter",
        status: "available",
        modes: [selection.mode],
        capabilities: ["browser.observe", "browser.navigate"],
      },
      createBackend: () => backend,
    }],
  })

  const runtime = createNexumApplicationBrowserRuntime({ adapterRegistry: registry, adapterSelection: selection })

  expect(runtime.backend).toBe(backend)
  expect(runtime.adapter?.adapterID).toBe(selection.adapterID)
  await runtime.close()
})

test("未配置 Browser 时 Embedded Runtime 不创建 Browser Runtime", () => {
  expect(createEmbeddedRuntime().browserRuntime).toBeUndefined()
})

function createBackend(): NexumBrowserBackend {
  const descriptor: BrowserBackendDescriptor = {
    backend: "headless-local",
    status: "available",
    headed: false,
    capabilities: ["browser.observe", "browser.navigate"],
  }
  return {
    descriptor,
    createSession: async () => {},
    closeSession: async () => {},
    createPage: async (_session: BrowserSession, input) => ({ url: input.url ?? "about:blank", status: "ready", createdAt: new Date().toISOString() }),
    observe: async (session: BrowserSession, page: BrowserPage): Promise<Omit<BrowserObservation, "observationID" | "revision">> => ({
      browserSessionID: session.id,
      pageID: page.id,
      url: page.url,
      elementRefs: [],
      occurredAt: new Date().toISOString(),
    }),
    act: async () => ({ status: "completed", completedAt: new Date().toISOString() }),
  }
}

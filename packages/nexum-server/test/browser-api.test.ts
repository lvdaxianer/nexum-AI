import { expect, test } from "bun:test"
import { startNexumServer } from "../src/index.ts"
import type { NexumBrowserBackend } from "@nexum/core"
import type { BrowserActionResult, BrowserBackendDescriptor, BrowserObservation, BrowserPage, BrowserSession } from "@nexum/protocol"

test("Experimental Browser API 保持 Session ownership、snapshot 和 action 边界", async () => {
  const server = await startNexumServer({ port: 0, browser: { backend: createFakeBackend() } })
  try {
    const created = await fetch(new URL("/api/nexum/session", server.url), json("POST", { directory: process.cwd() }))
    const sessionID = ((await created.json()) as { data: { id: string } }).data.id
    const browser = await fetch(new URL(`/api/experimental/nexum/session/${sessionID}/browser`, server.url), json("POST", {}))
    expect(browser.status).toBe(200)
    const browserSessionID = ((await browser.json()) as { data: { id: string } }).data.id
    const pageResponse = await fetch(new URL(`/api/experimental/nexum/session/${sessionID}/browser/${browserSessionID}/page`, server.url), json("POST", { url: "about:blank" }))
    const pageID = ((await pageResponse.json()) as { data: { id: string } }).data.id
    const observation = await fetch(new URL(`/api/experimental/nexum/session/${sessionID}/browser/${browserSessionID}/page/${pageID}/observe`, server.url), json("POST", {}))
    expect(observation.status).toBe(200)
    const action = await fetch(new URL(`/api/experimental/nexum/session/${sessionID}/browser/${browserSessionID}/page/${pageID}/action`, server.url), json("POST", {
      type: "navigate",
      actionID: "action_001",
      pageID,
      url: "http://localhost:3000",
    }))
    expect(action.status).toBe(200)
    const foreign = await fetch(new URL(`/api/experimental/nexum/session/foreign/browser/${browserSessionID}`, server.url), { method: "GET" })
    expect(foreign.status).toBe(404)
  } finally {
    await server.stop(true)
  }
})

test("Browser 错误响应保留类型并隐藏原始异常内容", async () => {
  const server = await startNexumServer({ port: 0, browser: { backend: createFakeBackend(new Error("password=secret body=private stack=private")) } })
  try {
    const created = await fetch(new URL("/api/nexum/session", server.url), json("POST", { directory: process.cwd() }))
    const sessionID = ((await created.json()) as { data: { id: string } }).data.id
    const browser = await fetch(new URL(`/api/experimental/nexum/session/${sessionID}/browser`, server.url), json("POST", {}))
    const browserSessionID = ((await browser.json()) as { data: { id: string } }).data.id
    const pageResponse = await fetch(new URL(`/api/experimental/nexum/session/${sessionID}/browser/${browserSessionID}/page`, server.url), json("POST", { url: "about:blank" }))
    const body = await pageResponse.text()
    const parsed = JSON.parse(body) as { errorCode: string; error: { type: string } }

    expect(pageResponse.status).toBe(400)
    expect(parsed.errorCode).toBe("NEXUM_BROWSER_UPSTREAM_FAILED")
    expect(parsed.error.type).toBe("http")
    expect(body).not.toContain("password=secret")
    expect(body).not.toContain("body=private")
    expect(body).not.toContain("stack=private")
  } finally {
    await server.stop(true)
  }
})

function json(method: string, body: unknown): RequestInit {
  return { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
}

function createFakeBackend(createPageError?: Error): NexumBrowserBackend {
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
    createPage: async (_session, input) => {
      if (createPageError) throw createPageError
      return { url: input.url ?? "about:blank", status: "ready", createdAt: new Date().toISOString() }
    },
    observe: async (session: BrowserSession, page: BrowserPage): Promise<Omit<BrowserObservation, "observationID" | "revision">> => ({
      browserSessionID: session.id,
      pageID: page.id,
      url: page.url,
      elementRefs: [],
      occurredAt: new Date().toISOString(),
    }),
    act: async (): Promise<Omit<BrowserActionResult, "actionID" | "pageID">> => ({ status: "completed", completedAt: new Date().toISOString() }),
  }
}

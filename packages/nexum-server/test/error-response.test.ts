import { expect, test } from "bun:test"
import { createNexumSessionService } from "@nexum/core"
import { createInMemorySessionStore } from "@nexum/persistence-memory"
import { createNexumEventHub } from "../src/events.ts"
import { startNexumServer } from "../src/index.ts"

test("HTTP fallback error carries a typed safe error without raw exception data", async () => {
  const base = createNexumSessionService({ store: createInMemorySessionStore() })
  const sessionService = { ...base, get: async () => { throw new Error("password=secret body=raw stack=private") } }
  const server = await startNexumServer({ port: 0, sessionService })
  try {
    const response = await fetch(new URL("/api/nexum/session/session-001/state", server.url))
    const body = await response.text()
    const parsed = JSON.parse(body) as { errorCode: string; error: { type: string; diagnostics: Record<string, unknown> }; traceId: string }
    const responseTraceId = response.headers.get("x-trace-id")
    if (!responseTraceId) throw new Error("响应缺少 x-trace-id")

    expect(response.status).toBe(500)
    expect(parsed.errorCode).toBe("NEXUM_INTERNAL_ERROR")
    expect(parsed.error.type).toBe("internal")
    expect(parsed.traceId).toBe(responseTraceId)
    expect(body).not.toContain("password=secret")
    expect(body).not.toContain("body=raw")
    expect(body).not.toContain("stack=private")
  } finally {
    await server.stop(true)
  }
})

test("replayed events strip raw error body, credentials and stack", async () => {
  const eventHub = createNexumEventHub()
  const sessionService = createNexumSessionService({ store: createInMemorySessionStore() })
  const session = await sessionService.create({ directory: process.cwd() })
  await eventHub.append({
    eventID: "event-sensitive-001",
    sessionID: session.sessionID,
    runID: "run-001",
    type: "run.failed",
    occurredAt: new Date().toISOString(),
    data: {
      error: new Error("authorization=secret-token body=private stack=private"),
      body: "private-request-body",
      authorization: "Bearer secret-token",
    },
  })
  const server = await startNexumServer({ port: 0, sessionService, eventHub })
  try {
    const response = await fetch(new URL(`/api/experimental/nexum/session/${session.sessionID}/events?limit=10`, server.url))
    const body = await response.text()

    expect(response.status).toBe(200)
    expect(body).not.toContain("secret-token")
    expect(body).not.toContain("private-request-body")
    expect(body).not.toContain("stack=private")
  } finally {
    await server.stop(true)
  }
})

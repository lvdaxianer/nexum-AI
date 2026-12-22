import { expect, test } from "bun:test"
import { createNexumBrowserController, type NexumBrowserEventSink, type NexumSessionService } from "@nexum/core"
import { createCodexAgentAdapter, createPlaywrightBrowserBackend } from "@nexum/integrations"
import { createNexumBrowserToolRuntime } from "../src/browser-tool-runtime.ts"
import type { CodexAppServerTransport } from "@nexum/integrations"

test("Codex Adapter 通过协议事件触发 Browser Tool，并收到 Playwright Browser Event", async () => {
  const browserEvents: string[] = []
  const backend = createPlaywrightBrowserBackend()
  const sessions = createSessions()
  const browserRuntime = createNexumBrowserToolRuntime({
    controller: createNexumBrowserController({ backend, events: eventSink(browserEvents), permission: { authorize: () => true } }),
    sessions,
    backend: "headless-local",
  })
  const adapter = createCodexAgentAdapter({ transport: createTransport() })
  const session = await sessions.create({ directory: process.cwd(), sessionID: "codex-session" })
  const codex = await adapter.start({ taskID: "task_001", dispatchID: "dispatch_001", agentID: adapter.descriptor.id, text: "browser_snapshot", workingDirectory: process.cwd() })
  try {
    for await (const event of codex.events) {
      if (event.type !== "agent.tool.started" || event.data.inputSummary !== "browser_snapshot") continue
      const result = await browserRuntime.execute({ sessionID: session.sessionID, toolName: "browser_snapshot", action: "browser_snapshot", resource: "browser_snapshot", input: {} })
      expect(result.ok).toBe(true)
    }
    expect(browserEvents).toEqual(["browser.session.created", "browser.page.created", "browser.page.observed"])
  } finally {
    await browserRuntime.close()
    await codex.close()
  }
})

function eventSink(events: string[]): NexumBrowserEventSink {
  return { publish: async (event) => { events.push(event.type) } }
}

function createTransport(): CodexAppServerTransport {
  return {
    request: async (method) => method === "thread/start" ? { thread: { id: "thread_001" } } : method === "turn/start" ? { turn: { id: "turn_001" } } : {},
    notify: async () => {},
    respond: async () => {},
    notifications: async function* () {
      yield { method: "item/started", params: { threadId: "thread_001", turnId: "turn_001", item: { id: "tool_001", type: "commandExecution", command: "browser_snapshot" } } }
      yield { method: "turn/completed", params: { threadId: "thread_001", turnId: "turn_001", turn: { id: "turn_001", status: "completed" } } }
    },
  }
}

function createSessions(): NexumSessionService {
  const records = new Map<string, { sessionID: string; name: string; directory: string; status: "idle"; createdAt: string; updatedAt: string }>()
  return {
    create: async (input) => {
      const session = { sessionID: input.sessionID ?? crypto.randomUUID(), name: input.name ?? "codex-browser", directory: input.directory, status: "idle" as const, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
      records.set(session.sessionID, session)
      return session
    },
    get: async (sessionID) => records.get(sessionID),
    list: async () => [...records.values()],
    update: async () => { throw new Error("not implemented") },
    setMode: async () => { throw new Error("not implemented") },
    setGoalMode: async () => { throw new Error("not implemented") },
    setStatus: async () => { throw new Error("not implemented") },
    delete: async (sessionID) => { records.delete(sessionID) },
  }
}

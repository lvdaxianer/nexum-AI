import { afterEach, expect, test } from "bun:test"
import type { NexumSubagentCoordinator, NexumSubagentEntry } from "@nexum/core"
import { createNexumSessionService } from "./test-ports.ts"
import { startNexumServer, type NexumServer } from "../src/index.ts"

const servers: NexumServer[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
})

test("lists, starts, prompts, and cancels subagents through experimental Protocol routes", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const parent = await sessions.create({ directory: "/tmp/nexum-server", name: "parent" })
  const otherParent = await sessions.create({ directory: "/tmp/nexum-server", name: "other-parent" })
  const entries = new Map<string, NexumSubagentEntry>()
  const coordinator: NexumSubagentCoordinator = {
    isOrchestrating: async () => false,
    async list(parentSessionID) {
      return Array.from(entries.values()).filter((entry) => entry.parentSessionID === parentSessionID)
    },
    get: async (childSessionID) => entries.get(childSessionID),
    async spawn(input) {
      const entry = createEntry(input.parentSessionID, "child_001", input.name, input.text)
      entries.set(entry.childSessionID, entry)
      return { parentSessionID: input.parentSessionID, childSessionID: entry.childSessionID, name: entry.name, mode: entry.mode, status: "started", executionID: "exec_001", idempotent: false }
    },
    async fork(input) {
      return this.spawn(input)
    },
    async prompt(input) {
      const entry = entries.get(input.childSessionID)
      if (!entry) throw new Error("not found")
      const updated = { ...entry, taskPreview: input.text, status: "running" as const, lastExecutionID: "exec_002", updatedAt: new Date().toISOString() }
      entries.set(entry.childSessionID, updated)
      return { parentSessionID: input.parentSessionID, childSessionID: entry.childSessionID, name: entry.name, mode: entry.mode, status: "started", executionID: "exec_002", idempotent: false }
    },
    async cancel(childSessionID) {
      const entry = entries.get(childSessionID)!
      const updated = { ...entry, status: "cancelled" as const, updatedAt: new Date().toISOString() }
      entries.set(childSessionID, updated)
      return updated
    },
    closeChildren: async () => undefined,
    flushSettlements: async () => undefined,
    integrateWorkspace: async (input) => entries.get(input.childSessionID)!,
    cleanupWorkspace: async (input) => entries.get(input.childSessionID)!,
    async close(input) {
      const entry = entries.get(input.childSessionID)!
      if (entry.parentSessionID !== input.parentSessionID) throw new Error("parent mismatch")
      if (entry.closedAt) return { parentSessionID: input.parentSessionID, childSessionID: input.childSessionID, status: "closed" as const, closedAt: entry.closedAt, idempotent: true }
      const updated = { ...entry, updatedAt: new Date().toISOString(), closedAt: new Date().toISOString(), activityState: "closed" as const }
      entries.set(input.childSessionID, updated)
      return { parentSessionID: input.parentSessionID, childSessionID: input.childSessionID, status: "closed" as const, closedAt: updated.closedAt, idempotent: false }
    },
    async collect(input) {
      return {
        resultID: `${input.childSessionID}:exec_001`,
        parentSessionID: input.parentSessionID,
        childSessionID: input.childSessionID,
        executionID: "exec_001",
        status: "completed",
        summary: "完成",
        completedAt: new Date().toISOString(),
        version: 1,
      }
    },
    listPermissions: async () => [],
    replyPermission: async () => "allow_once",
    recover: async () => [],
  }
  const server = await startNexumServer({ port: 0, sessionService: sessions, subagentCoordinator: coordinator })
  servers.push(server)
  const prefix = `/api/experimental/nexum/session/${parent.sessionID}/subagents`

  const started = await fetch(new URL(prefix, server.url), {
    method: "POST",
    headers: { "content-type": "application/json", "x-trace-id": "trace_subagent" },
    body: JSON.stringify({ kind: "spawn", name: "worker", text: "inspect files", mode: "continuable" }),
  })
  expect(started.status).toBe(200)
  expect(await started.json()).toMatchObject({ data: { childSessionID: "child_001", executionID: "exec_001" }, meta: { traceId: "trace_subagent" } })

  const listed = await fetch(new URL(prefix, server.url))
  expect(await listed.json()).toMatchObject({ data: { subagents: [{ taskPreview: "inspect files", childSessionID: "child_001" }] } })

  const prompted = await fetch(new URL(`${prefix}/child_001/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "inspect tests" }),
  })
  expect(prompted.status).toBe(200)

  const cancelled = await fetch(new URL(`${prefix}/child_001/cancel`, server.url), { method: "POST" })
  expect(await cancelled.json()).toMatchObject({ data: { childSessionID: "child_001", status: "cancelled" } })

  const closed = await fetch(new URL(`${prefix}/child_001/close`, server.url), { method: "POST" })
  expect(closed.status).toBe(200)
  expect(await closed.json()).toMatchObject({ data: { childSessionID: "child_001", status: "closed", idempotent: false } })

  const closedAgain = await fetch(new URL(`${prefix}/child_001/close`, server.url), { method: "POST" })
  expect(closedAgain.status).toBe(200)
  expect(await closedAgain.json()).toMatchObject({ data: { childSessionID: "child_001", status: "closed", idempotent: true } })

  const mismatch = await fetch(new URL(`/api/experimental/nexum/session/${otherParent.sessionID}/subagents/child_001/close`, server.url), { method: "POST" })
  expect(mismatch.status).toBe(404)

  const result = await fetch(new URL(`${prefix}/child_001/result`, server.url))
  expect(result.status).toBe(200)
  expect(await result.json()).toMatchObject({ data: { childSessionID: "child_001", status: "completed", version: 1 } })

  const permissions = await fetch(new URL(`${prefix}/child_001/permissions`, server.url))
  expect(permissions.status).toBe(200)
  expect(await permissions.json()).toMatchObject({ data: [] })

  const permissionReply = await fetch(new URL(`${prefix}/child_001/permissions/permission_001/reply`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ decision: "allow_once" }),
  })
  expect(permissionReply.status).toBe(200)
  expect(await permissionReply.json()).toMatchObject({ data: { childSessionID: "child_001", requestID: "permission_001", status: "approved" } })

  const unknown = await fetch(new URL(`${prefix}/unknown-child`, server.url))
  expect(unknown.status).toBe(404)
  expect(await unknown.json()).toMatchObject({ errorCode: "NEXUM_SUBAGENT_NOT_FOUND" })
})

function createEntry(parentSessionID: string, childSessionID: string, name: string, text: string): NexumSubagentEntry {
  const timestamp = new Date().toISOString()
  return { parentSessionID, childSessionID, name, taskPreview: text, mode: "continuable", status: "starting", depth: 1, createdAt: timestamp, updatedAt: timestamp }
}

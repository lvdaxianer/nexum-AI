import { afterEach, expect, test } from "bun:test"
import type { NexumSubagentCoordinator, NexumSubagentEntry, NexumSubagentWorkspace } from "@nexum/core"
import { createNexumSessionService } from "./test-ports.ts"
import { createNexumEventHub } from "../src/events.ts"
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
  const eventHub = createNexumEventHub()
  const workspace = {
    workspaceID: "workspace_001",
    path: "/tmp/nexum-workspace-001",
    backend: "filesystem" as const,
    cleanupStatus: "active" as const,
    lifecycleStatus: "awaiting_review" as const,
  } satisfies NexumSubagentWorkspace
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
    async integrateWorkspace(input) {
      const entry = entries.get(input.childSessionID)!
      if (entry.workspace?.lifecycleStatus === "integrated") return entry
      const updated = { ...entry, status: "completed" as const, workspace: { ...workspace, lifecycleStatus: "integrated" as const }, updatedAt: new Date().toISOString() }
      entries.set(input.childSessionID, updated)
      await eventHub.append({
        eventID: "workspace_integration_event",
        runID: "exec_001",
        sessionID: input.parentSessionID,
        type: "subagent.workspace.integration.completed",
        occurredAt: new Date().toISOString(),
        ...(input.requestId ? { requestId: input.requestId } : {}),
        ...(input.traceId ? { traceId: input.traceId } : {}),
        data: { workspaceID: workspace.workspaceID, workspaceStatus: "integrated" },
      })
      return updated
    },
    async cleanupWorkspace(input) {
      const entry = entries.get(input.childSessionID)!
      if (entry.workspace?.lifecycleStatus === "cleaned") return entry
      const updated = { ...entry, status: "completed" as const, workspace: { ...workspace, lifecycleStatus: "cleaned" as const, cleanupStatus: "cleaned" as const }, updatedAt: new Date().toISOString() }
      entries.set(input.childSessionID, updated)
      await eventHub.append({
        eventID: "workspace_cleanup_event",
        runID: "exec_001",
        sessionID: input.parentSessionID,
        type: "subagent.workspace.cleanup.completed",
        occurredAt: new Date().toISOString(),
        ...(input.requestId ? { requestId: input.requestId } : {}),
        ...(input.traceId ? { traceId: input.traceId } : {}),
        data: { workspaceID: workspace.workspaceID, workspaceStatus: "cleaned" },
      })
      return updated
    },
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
  const server = await startNexumServer({ port: 0, sessionService: sessions, subagentCoordinator: coordinator, eventHub })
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

  const integrated = await fetch(new URL(`${prefix}/child_001/workspace/integrate`, server.url), {
    method: "POST",
    headers: { "x-trace-id": "trace_workspace_integrate", "x-request-id": "request_workspace_integrate" },
  })
  expect(integrated.status).toBe(200)
  expect(integrated.headers.get("x-trace-id")).toBe("trace_workspace_integrate")
  expect(await integrated.json()).toMatchObject({ data: { workspace: { workspaceID: "workspace_001", lifecycleStatus: "integrated" } } })

  const integratedAgain = await fetch(new URL(`${prefix}/child_001/workspace/integrate`, server.url), { method: "POST" })
  expect(integratedAgain.status).toBe(200)
  expect(await integratedAgain.json()).toMatchObject({ data: { workspace: { lifecycleStatus: "integrated" } } })

  const cleaned = await fetch(new URL(`${prefix}/child_001/workspace/cleanup`, server.url), {
    method: "POST",
    headers: { "x-trace-id": "trace_workspace_cleanup" },
  })
  expect(cleaned.status).toBe(200)
  expect(await cleaned.json()).toMatchObject({ data: { workspace: { lifecycleStatus: "cleaned", cleanupStatus: "cleaned" } } })

  const lifecycleEvents = await eventHub.replay(parent.sessionID)
  expect(lifecycleEvents.map((event) => event.type)).toEqual([
    "subagent.workspace.integration.completed",
    "subagent.workspace.cleanup.completed",
  ])
  expect(lifecycleEvents[0]).toMatchObject({ traceId: "trace_workspace_integrate", requestId: "request_workspace_integrate" })
  expect(lifecycleEvents[1]).toMatchObject({ traceId: "trace_workspace_cleanup" })

  const stream = await fetch(new URL(`/api/nexum/session/${parent.sessionID}/events`, server.url))
  const reader = stream.body!.getReader()
  const decoder = new TextDecoder()
  let streamed = ""
  for (let index = 0; index < 5 && !streamed.includes("subagent.workspace.cleanup.completed"); index += 1) {
    const chunk = await reader.read()
    if (chunk.done) break
    streamed += decoder.decode(chunk.value)
  }
  await reader.cancel()
  expect(streamed).toContain("subagent.workspace.integration.completed")
  expect(streamed).toContain("subagent.workspace.cleanup.completed")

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

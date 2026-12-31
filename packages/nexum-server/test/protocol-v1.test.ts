import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { NEXUM_EVENT_TYPES } from "@nexum/protocol"
import { createEmbeddedRuntime, type NexumOrchestrationExecutor } from "@nexum/application"
import type { NexumCodingLoop, NexumOrchestrationExecution } from "@nexum/core"
import { createMemoryPersistence } from "@nexum/persistence-memory"
import { createNexumSessionService } from "./test-ports.ts"
import { createNexumEventHub } from "../src/events.ts"
import { startNexumServer, type NexumServer } from "../src/index.ts"

const servers: NexumServer[] = []
const directories: string[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("exposes capabilities and v1 response metadata", async () => {
  const server = await startNexumServer({ port: 0 })
  servers.push(server)

  const response = await fetch(new URL("/api/nexum/capabilities", server.url), {
    headers: { "x-trace-id": "capability_trace" },
  })
  const body = (await response.json()) as {
    data: {
      protocolVersion: string
      transport: { events: string }
      features: readonly string[]
      eventTypes: readonly string[]
      capabilities: readonly { id: string; status: string; operations: readonly string[] }[]
    }
    meta: { protocolVersion: string; traceId: string }
  }

  expect(response.status).toBe(200)
  expect(body.meta).toEqual({ protocolVersion: "nexum.runtime.v1", traceId: "capability_trace" })
  expect(body.data.protocolVersion).toBe("nexum.runtime.v1")
  expect(body.data.transport.events).toBe("sse")
  expect(body.data.features).toContain("permission")
  expect(body.data.features).toContain("locale")
  expect(body.data.capabilities.find((capability) => capability.id === "locale")?.status).toBe("enabled")
  expect(body.data.capabilities.find((capability) => capability.id === "session")?.operations).toContain("fork")
  expect(body.data.capabilities.find((capability) => capability.id === "memory")?.status).toBe("disabled")
  expect(body.data.eventTypes).toEqual(NEXUM_EVENT_TYPES)
})

test("reads and updates global locale while preserving Session prompt snapshots", async () => {
  const firstDirectory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-locale-first-"))
  const secondDirectory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-locale-second-"))
  directories.push(firstDirectory, secondDirectory)
  const runtime = createEmbeddedRuntime({ locale: "zh-CN" })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)

  const initial = await fetch(new URL("/api/experimental/nexum/locale", server.url))
  expect(initial.status).toBe(200)
  const initialBody = (await initial.json()) as { data: { locale: string; promptProfile: Record<string, unknown> } }
  expect(initialBody).toMatchObject({
    data: { locale: "zh-CN", promptProfile: { locale: "zh-CN" } },
  })
  expect(initialBody.data.promptProfile).not.toHaveProperty("systemPrompt")

  const first = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory: firstDirectory }),
  })
  const firstBody = (await first.json()) as { data: { promptProfile: { locale: string } } }
  expect(firstBody.data.promptProfile.locale).toBe("zh-CN")

  const updated = await fetch(new URL("/api/experimental/nexum/locale", server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ locale: "ja-JP" }),
  })
  expect(updated.status).toBe(200)
  expect(await updated.json()).toMatchObject({ data: { locale: "ja-JP", promptProfile: { locale: "ja-JP" } } })

  const repeated = await fetch(new URL("/api/experimental/nexum/locale", server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ locale: "ja-JP" }),
  })
  expect(repeated.status).toBe(200)
  expect(await repeated.json()).toMatchObject({ data: { locale: "ja-JP" } })

  const second = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory: secondDirectory }),
  })
  const secondBody = (await second.json()) as { data: { promptProfile: { locale: string } } }
  expect(secondBody.data.promptProfile.locale).toBe("ja-JP")

  const listed = await fetch(new URL("/api/nexum/session", server.url))
  const sessions = (await listed.json() as { data: readonly { promptProfile: { locale: string } }[] }).data
  expect(new Set(sessions.map((session) => session.promptProfile.locale))).toEqual(new Set(["zh-CN", "ja-JP"]))

  const invalid = await fetch(new URL("/api/experimental/nexum/locale", server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ locale: "fr-FR" }),
  })
  expect(invalid.status).toBe(400)
  expect(await invalid.json()).toMatchObject({ errorCode: "NEXUM_INVALID_LOCALE" })
})

test("returns a session snapshot with pending collections and last sequence", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-state-"))
  directories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const server = await startNexumServer({ port: 0, sessionService })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/state`, server.url))
  const body = (await response.json()) as {
    data: { session: { id: string }; canCancel: boolean; pendingPermissions: unknown[]; pendingQuestions: unknown[]; lastSequence: number }
    meta: { protocolVersion: string }
  }

  expect(response.status).toBe(200)
  expect(body.data.session.id).toBe(session.sessionID)
  expect(body.data.canCancel).toBe(false)
  expect(body.data.pendingPermissions).toEqual([])
  expect(body.data.pendingQuestions).toEqual([])
  expect(body.data.lastSequence).toBe(0)
  expect(body.meta.protocolVersion).toBe("nexum.runtime.v1")

  await sessionService.setStatus(session.sessionID, "running")
  const runningResponse = await fetch(new URL(`/api/nexum/session/${session.sessionID}/state`, server.url))
  const runningBody = (await runningResponse.json()) as { data: { canCancel: boolean } }
  expect(runningBody.data.canCancel).toBe(true)

  await sessionService.setStatus(session.sessionID, "completed")
  const completedResponse = await fetch(new URL(`/api/nexum/session/${session.sessionID}/state`, server.url))
  const completedBody = (await completedResponse.json()) as { data: { canCancel: boolean } }
  expect(completedBody.data.canCancel).toBe(false)
})

test("does not expose manual continue while the Session is running", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-running-continue-"))
  directories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const codingLoop = {
    run: async () => session,
    cancel: async () => session,
    canContinue: async () => true,
  } satisfies NexumCodingLoop
  const server = await startNexumServer({ port: 0, sessionService, codingLoop })
  servers.push(server)

  await sessionService.setStatus(session.sessionID, "running")
  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/state`, server.url))
  const body = (await response.json()) as { data: { canContinue: boolean } }

  expect(response.status).toBe(200)
  expect(body.data.canContinue).toBe(false)
})

test("exposes orchestration barrier state in the Session snapshot", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-orchestration-state-"))
  directories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const task = {
    id: "task-api",
    title: "API contract",
    description: "verify the public state projection",
    dependsOn: [],
    parallelizable: true,
    inputs: ["session"],
    outputs: ["state snapshot"],
    acceptanceCriteria: ["state exposes the barrier"],
    priority: "high" as const,
  }
  const execution = {
    planID: "plan-api-state",
    parentExecution: { sessionID: session.sessionID, executionID: "parent-api-state" },
    strategy: "parallel-by-domain" as const,
    state: "waiting_children" as const,
    plan: {
      schemaVersion: "1" as const,
      planID: "plan-api-state",
      parentExecution: { sessionID: session.sessionID, executionID: "parent-api-state" },
      strategy: "parallel-by-domain" as const,
      worktreePolicy: "isolated" as const,
      state: "waiting_children" as const,
      tasks: [task],
      delegations: [{
        id: "delegation-api",
        name: "API state",
        mission: "project state",
        taskIDs: [task.id],
        scope: ["protocol"],
        dependsOn: [],
        deliverables: ["snapshot"],
        acceptanceCriteria: ["verified state"],
        state: "running" as const,
      }],
    },
    delegations: [{ id: "delegation-api", state: "running" as const, idempotencyKey: "plan-api-state:delegation-api", childSessionID: "child-api-state" }],
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:01:00.000Z",
  } satisfies NexumOrchestrationExecution
  const executor: NexumOrchestrationExecutor = {
    submit: async () => execution,
    reportWorkerDone: async () => execution,
    get: async () => execution,
    list: async (parentSessionID) => parentSessionID === session.sessionID ? [execution] : [],
    hasPending: async () => true,
    cancel: async () => execution,
    recover: async () => [],
    sweep: async () => [],
    integrate: async () => execution,
    cleanup: async () => execution,
    deleteSession: async () => undefined,
    close: async () => undefined,
  }
  const runtime = createEmbeddedRuntime({ orchestrationExecutor: executor, sessions: sessionService })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/state`, server.url))
  const body = await response.json() as { data: { orchestrations?: readonly { planID: string; state: string; totalTasks: number; verifiedTasks: number; completedTasks?: number; runningTasks?: number; queuedTasks?: number; blockedTasks?: number; failedTasks?: number; activeChildren: number; queuedChildren: number; failedChildren: number; updatedAt: string; tasks?: readonly { id: string; title: string; status: string; dependsOn: readonly string[]; updatedAt: string }[] }[] } }

  expect(response.status).toBe(200)
  expect(body.data.orchestrations).toEqual([{
    state: "waiting_children",
    totalTasks: 1,
    verifiedTasks: 0,
    completedTasks: 0,
    runningTasks: 1,
    queuedTasks: 0,
    blockedTasks: 0,
    failedTasks: 0,
    activeChildren: 1,
    queuedChildren: 0,
    failedChildren: 0,
    planID: "plan-api-state",
    updatedAt: "2026-12-20T00:01:00.000Z",
    tasks: [{ id: "task-api", title: "API contract", status: "running", dependsOn: [], updatedAt: "2026-12-20T00:01:00.000Z" }],
  }])
})

test("maps persisted task timing into Session state and recovery without changing legacy fields", async () => {
  const persistence = createMemoryPersistence()
  const directory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-task-state-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime({ persistence })
  const session = await runtime.sessionService.create({ directory })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)
  await persistence.executionStore.claim({
    executionID: "exec_state_timing",
    sessionID: session.sessionID,
    mode: "prompt",
    maxAttempts: 3,
    taskStartedAt: "2026-12-10T00:00:00.000Z",
  })

  const active = await fetch(new URL(`/api/nexum/session/${session.sessionID}/state`, server.url))
  const activeBody = (await active.json()) as { data: { task?: Record<string, unknown> } }
  expect(activeBody.data.task).toMatchObject({ executionID: "exec_state_timing", status: "running", taskStartedAt: "2026-12-10T00:00:00.000Z" })

  const recovery = await fetch(new URL(`/api/nexum/session/${session.sessionID}/recovery`, server.url))
  const recoveryBody = (await recovery.json()) as { data: readonly [{ task?: Record<string, unknown> }] }
  expect(recoveryBody.data[0]?.task).toMatchObject({ executionID: "exec_state_timing", status: "running" })

  await persistence.executionStore.settle("exec_state_timing", "recovery_waiting", "not_continuable")
  const waiting = await fetch(new URL(`/api/nexum/session/${session.sessionID}/recovery`, server.url))
  const waitingBody = (await waiting.json()) as { data: readonly [{ task?: Record<string, unknown>; status: string }] }
  expect(waitingBody.data[0]).toMatchObject({ status: "recovery_waiting", task: { status: "waiting" } })
  expect(waitingBody.data[0]?.task).not.toHaveProperty("taskCompletedAt")
  expect(waitingBody.data[0]?.task).not.toHaveProperty("taskElapsedMs")

  await persistence.executionStore.settle("exec_state_timing", "recovery_exhausted", "attempt_limit")
  const finalState = await fetch(new URL(`/api/nexum/session/${session.sessionID}/state`, server.url))
  const finalBody = (await finalState.json()) as { data: { task?: Record<string, unknown> } }
  expect(finalBody.data.task).toMatchObject({ executionID: "exec_state_timing", status: "final", taskElapsedMs: expect.any(Number) })

  await runtime.close()
})

test("returns the latest active runtime phase in Session state only while running", async () => {
  const persistence = createMemoryPersistence()
  const directory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-runtime-phase-state-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime({ persistence })
  const session = await runtime.sessionService.create({ directory })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)
  await persistence.executionStore.claim({
    executionID: "exec_runtime_phase_state",
    sessionID: session.sessionID,
    mode: "prompt",
    maxAttempts: 3,
  })
  await runtime.sessionService.setStatus(session.sessionID, "running")
  await runtime.eventHub.publish({
    type: "run.phase",
    sessionID: session.sessionID,
    runID: "exec_runtime_phase_state",
    sequence: 1,
    occurredAt: "2026-12-27T01:02:03.000Z",
    data: { executionID: "exec_runtime_phase_state", phase: "waiting_model", step: 1 },
  })

  const active = await fetch(new URL(`/api/nexum/session/${session.sessionID}/state`, server.url))
  const activeBody = (await active.json()) as { data: { activity?: Record<string, unknown> } }
  expect(activeBody.data.activity).toEqual({
    executionID: "exec_runtime_phase_state",
    phase: "waiting_model",
    updatedAt: "2026-12-27T01:02:03.000Z",
    step: 1,
  })

  await persistence.executionStore.settle("exec_runtime_phase_state", "completed")
  await runtime.sessionService.setStatus(session.sessionID, "completed")
  const terminal = await fetch(new URL(`/api/nexum/session/${session.sessionID}/state`, server.url))
  const terminalBody = (await terminal.json()) as { data: { activity?: Record<string, unknown> } }
  expect(terminalBody.data.activity).toBeUndefined()

  await runtime.close()
})

test("projects a terminal Session task as final when an old recovery record is waiting", async () => {
  const persistence = createMemoryPersistence()
  const directory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-terminal-task-state-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime({ persistence })
  const session = await runtime.sessionService.create({ directory })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)
  await persistence.executionStore.claim({
    executionID: "exec_terminal_waiting",
    sessionID: session.sessionID,
    mode: "prompt",
    maxAttempts: 3,
    taskStartedAt: "2026-12-10T00:00:00.000Z",
  })
  await persistence.executionStore.settle("exec_terminal_waiting", "recovery_waiting", "not_continuable")
  await runtime.sessionService.setStatus(session.sessionID, "cancelled")

  const state = await fetch(new URL(`/api/nexum/session/${session.sessionID}/state`, server.url))
  const stateBody = (await state.json()) as { data: { task?: Record<string, unknown> } }
  expect(stateBody.data.task).toMatchObject({ executionID: "exec_terminal_waiting", status: "final", taskElapsedMs: expect.any(Number) })

  const recovery = await fetch(new URL(`/api/nexum/session/${session.sessionID}/recovery`, server.url))
  const recoveryBody = (await recovery.json()) as { data: readonly [{ task?: Record<string, unknown>; status: string }] }
  expect(recoveryBody.data[0]).toMatchObject({ status: "recovery_waiting", task: { status: "waiting" } })

  await runtime.close()
})

test("creates a Session with the requested Agent mode through Protocol", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-create-mode-"))
  directories.push(directory)
  const sessionService = createNexumSessionService()
  const server = await startNexumServer({ port: 0, sessionService })
  servers.push(server)

  const response = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory, mode: "plan" }),
  })
  const body = (await response.json()) as { data: { mode: string; id: string } }

  expect(response.status).toBe(200)
  expect(body.data.mode).toBe("plan")
  expect(await sessionService.get(body.data.id)).toMatchObject({ mode: "plan" })
})

test("preserves the opaque Session extension context through Protocol", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-extension-context-"))
  directories.push(directory)
  const sessionService = createNexumSessionService()
  const server = await startNexumServer({ port: 0, sessionService })
  servers.push(server)
  const extensionContext = { tenant: { key: "tenant-a" }, project: "project-a", dimensions: ["custom"] }

  const response = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory, extensionContext }),
  })
  const body = await response.json() as { data: { id: string; extensionContext: Record<string, unknown> } }

  expect(response.status).toBe(200)
  expect(body.data.extensionContext).toEqual(extensionContext)
  await expect(sessionService.get(body.data.id)).resolves.toMatchObject({ extensionContext })

  const invalid = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory, extensionContext: ["not-an-object"] }),
  })
  expect(invalid.status).toBe(400)
})

test("creates, lists, updates, and clears a Session prompt through Protocol", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-session-prompt-"))
  directories.push(directory)
  const sessionService = createNexumSessionService()
  const server = await startNexumServer({ port: 0, sessionService })
  servers.push(server)
  const headers = { "content-type": "application/json" }

  const invalidCreate = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers,
    body: JSON.stringify({ directory, sessionPrompt: 42 }),
  })
  expect(invalidCreate.status).toBe(400)
  expect(await invalidCreate.json()).toMatchObject({ errorCode: "NEXUM_INVALID_REQUEST" })

  const created = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers,
    body: JSON.stringify({ directory, sessionPrompt: "只输出结论" }),
  })
  const createdBody = (await created.json()) as { data: { id: string; sessionPrompt?: string } }
  expect(created.status).toBe(200)
  expect(createdBody.data.sessionPrompt).toBe("只输出结论")

  const listed = await fetch(new URL("/api/nexum/session", server.url))
  const listedBody = (await listed.json()) as { data: readonly { id: string; sessionPrompt?: string }[] }
  expect(listedBody.data).toContainEqual(expect.objectContaining({ id: createdBody.data.id, sessionPrompt: "只输出结论" }))

  const updated = await fetch(new URL(`/api/nexum/session/${createdBody.data.id}`, server.url), {
    method: "PUT",
    headers,
    body: JSON.stringify({ sessionPrompt: "使用表格输出" }),
  })
  expect(updated.status).toBe(200)
  expect((await updated.json() as { data: { sessionPrompt?: string } }).data.sessionPrompt).toBe("使用表格输出")

  const cleared = await fetch(new URL(`/api/nexum/session/${createdBody.data.id}`, server.url), {
    method: "PUT",
    headers,
    body: JSON.stringify({ sessionPrompt: null }),
  })
  expect(cleared.status).toBe(200)
  expect((await cleared.json() as { data: { sessionPrompt?: string } }).data).not.toHaveProperty("sessionPrompt")

  const invalid = await fetch(new URL(`/api/nexum/session/${createdBody.data.id}`, server.url), {
    method: "PUT",
    headers,
    body: JSON.stringify({ sessionPrompt: 42 }),
  })
  expect(invalid.status).toBe(400)
  expect(await invalid.json()).toMatchObject({ errorCode: "NEXUM_INVALID_REQUEST" })
})

test("exposes and updates the Session Agent mode", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-mode-"))
  directories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory, mode: "plan" })
  const server = await startNexumServer({ port: 0, sessionService })
  servers.push(server)

  const listed = await fetch(new URL("/api/nexum/session", server.url))
  const listedBody = (await listed.json()) as { data: readonly [{ id: string; mode?: string }] }
  expect(listedBody.data[0]).toMatchObject({ id: session.sessionID, mode: "plan" })

  const changed = await fetch(new URL(`/api/nexum/session/${session.sessionID}/mode`, server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: "build" }),
  })
  const changedBody = (await changed.json()) as { data: { mode?: string } }
  expect(changed.status).toBe(200)
  expect(changedBody.data.mode).toBe("build")

  const state = await fetch(new URL(`/api/nexum/session/${session.sessionID}/state`, server.url))
  const stateBody = (await state.json()) as { data: { session: { mode?: string } } }
  expect(stateBody.data.session.mode).toBe("build")

  const invalid = await fetch(new URL(`/api/nexum/session/${session.sessionID}/mode`, server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: "unknown" }),
  })
  expect(invalid.status).toBe(400)
  expect(((await invalid.json()) as { errorCode: string }).errorCode).toBe("NEXUM_INVALID_REQUEST")

  await sessionService.setStatus(session.sessionID, "running")
  const busy = await fetch(new URL(`/api/nexum/session/${session.sessionID}/mode`, server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: "plan" }),
  })
  expect(busy.status).toBe(409)
  expect(((await busy.json()) as { errorCode: string }).errorCode).toBe("NEXUM_SESSION_RUN_CONFLICT")
})

test("exposes and updates Session goal mode through Protocol", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-goal-mode-"))
  directories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const runtime = createEmbeddedRuntime({ sessions: sessionService })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)

  const listed = await fetch(new URL("/api/nexum/session", server.url))
  const listedBody = (await listed.json()) as { data: readonly [{ id: string; goalMode?: boolean }] }
  expect(listedBody.data[0]).toMatchObject({ id: session.sessionID, goalMode: false })

  const pending = runtime.questionPort.ask({
    id: "protocol-goal-question",
    sessionID: session.sessionID,
    toolCallID: "call-protocol-goal-question",
    questions: [{
      header: "目录",
      question: "选择目录",
      options: [
        { label: "src", description: "源代码" },
        { label: "app", description: "推荐" },
      ],
    }],
  })
  await Bun.sleep(0)
  await expect(runtime.questionPort.list(session.sessionID)).resolves.toHaveLength(1)

  const changed = await fetch(new URL(`/api/nexum/session/${session.sessionID}/goal-mode`, server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ enabled: true }),
  })
  const changedBody = (await changed.json()) as { data: { goalMode?: boolean } }
  expect(changed.status).toBe(200)
  expect(changedBody.data.goalMode).toBe(true)
  await expect(sessionService.get(session.sessionID)).resolves.toMatchObject({ goalMode: true })
  await expect(pending).resolves.toMatchObject({
    ok: true,
    output: JSON.stringify({ requestID: "protocol-goal-question", answers: [["app"]] }),
  })
  await expect(runtime.questionPort.list(session.sessionID)).resolves.toEqual([])

  const invalid = await fetch(new URL(`/api/nexum/session/${session.sessionID}/goal-mode`, server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ enabled: "yes" }),
  })
  expect(invalid.status).toBe(400)
  expect(((await invalid.json()) as { errorCode: string }).errorCode).toBe("NEXUM_INVALID_REQUEST")
  await runtime.close()
})

test("emits SSE event and id fields and replays after Last-Event-ID", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-events-"))
  directories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const eventHub = createNexumEventHub()
  await eventHub.publish({
    eventID: "event_001",
    runID: "run_001",
    sessionID: session.sessionID,
    type: "assistant.text",
    sequence: 1,
    occurredAt: "2026-11-20T03:00:00.000Z",
    data: { content: "第一条" },
  })
  const server = await startNexumServer({ port: 0, sessionService, eventHub })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/events`, server.url), {
    headers: { "last-event-id": "event_000" },
  })
  const reader = response.body?.getReader()
  if (!reader) throw new Error("SSE 响应缺少可读流")
  const chunk = await Promise.race([
    reader.read(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("SSE 重放超时")), 1_000)),
  ])
  const text = new TextDecoder().decode(chunk.value)

  expect(text).toContain("event: assistant.text")
  expect(text).toContain("id: event_001")
  expect(text).toContain('"eventID":"event_001"')
  await reader.cancel()
})

test("returns safe execution recovery status for a session", async () => {
  const persistence = createMemoryPersistence()
  const directory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-recovery-"))
  directories.push(directory)
  const bootstrapSessions = createNexumSessionService({ store: persistence.sessionStore })
  const session = await bootstrapSessions.create({ directory })
  await persistence.messageStore.save(session.sessionID, [{ role: "assistant", content: "已完成" }])
  await persistence.executionStore.claim({
    executionID: "exec_safe",
    sessionID: session.sessionID,
    mode: "prompt",
    maxAttempts: 3,
  })
  const runtime = createEmbeddedRuntime({
    persistence,
    model: {
      async *prompt() {
        yield { type: "completed" }
      },
    },
  })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/recovery`, server.url))
  const body = (await response.json()) as {
    data: readonly [{ executionID: string; status: string; errorCode?: string; directory?: string; task?: Record<string, unknown> }]
  }

  expect(response.status).toBe(200)
  expect(body.data[0]).toMatchObject({ executionID: "exec_safe", status: "recovery_waiting", errorCode: "not_continuable" })
  expect(body.data[0]?.directory).toBeUndefined()
  expect(body.data[0]?.task).toBeUndefined()
  await runtime.close()
})

test("decorates lifecycle SSE terminal events with stable task timing and preserves run elapsedMs", async () => {
  const persistence = createMemoryPersistence()
  const directory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-task-events-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime({ persistence })
  const session = await runtime.sessionService.create({ directory })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)
  await persistence.executionStore.claim({
    executionID: "exec_event_timing",
    sessionID: session.sessionID,
    mode: "prompt",
    maxAttempts: 3,
    taskStartedAt: "2026-12-10T00:00:00.000Z",
  })

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/events`, server.url))
  const reader = response.body?.getReader()
  if (!reader) throw new Error("SSE 响应缺少可读流")
  await reader.read()

  const startedRead = reader.read()
  await runtime.eventHub.publish({ type: "run.started", sessionID: session.sessionID, runID: "exec_event_timing", sequence: 1 })
  const started = JSON.parse(new TextDecoder().decode((await startedRead).value).split("data: ")[1]!.split("\n")[0]!) as { data?: { task?: Record<string, unknown> } }
  expect(started.data?.task).toMatchObject({ executionID: "exec_event_timing", status: "running", taskStartedAt: "2026-12-10T00:00:00.000Z" })

  const settled = await persistence.executionStore.settle("exec_event_timing", "completed")
  const terminalRead = reader.read()
  await runtime.eventHub.publish({ type: "run.completed", sessionID: session.sessionID, runID: "exec_event_timing", sequence: 2, occurredAt: settled.taskCompletedAt, data: { elapsedMs: 17 } })
  const terminal = JSON.parse(new TextDecoder().decode((await terminalRead).value).split("data: ")[1]!.split("\n")[0]!) as { data?: { task?: Record<string, unknown>; elapsedMs?: number } }
  expect(terminal.data).toMatchObject({ elapsedMs: 17, task: { executionID: "exec_event_timing", status: "final", taskElapsedMs: settled.taskElapsedMs } })
  const duplicateRead = reader.read()
  await runtime.eventHub.publish({ type: "run.settled", sessionID: session.sessionID, runID: "exec_event_timing", sequence: 3, data: { result: "completed", elapsedMs: 17 } })
  const duplicate = JSON.parse(new TextDecoder().decode((await duplicateRead).value).split("data: ")[1]!.split("\n")[0]!) as { data?: { task?: Record<string, unknown> } }
  expect(duplicate.data?.task).toEqual(terminal.data?.task)
  await reader.cancel()
  await runtime.close()
})

test("keeps recovery-waiting lifecycle events in waiting state", async () => {
  const persistence = createMemoryPersistence()
  const directory = await mkdtemp(join(tmpdir(), "nexum-protocol-v1-recovery-event-"))
  directories.push(directory)
  const runtime = createEmbeddedRuntime({ persistence })
  const session = await runtime.sessionService.create({ directory })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)
  await persistence.executionStore.claim({
    executionID: "exec_recovery_event",
    sessionID: session.sessionID,
    mode: "prompt",
    maxAttempts: 3,
    taskStartedAt: "2026-12-10T00:00:00.000Z",
  })

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/events`, server.url))
  const reader = response.body?.getReader()
  if (!reader) throw new Error("SSE 响应缺少可读流")
  await reader.read()

  const eventRead = reader.read()
  await persistence.executionStore.settle("exec_recovery_event", "recovery_waiting", "timeout")
  await runtime.eventHub.publish({
    type: "run.settled",
    sessionID: session.sessionID,
    runID: "exec_recovery_event",
    sequence: 1,
    data: { result: "recovery_waiting" },
  })
  const event = JSON.parse(new TextDecoder().decode((await eventRead).value).split("data: ")[1]!.split("\n")[0]!) as { data?: { result?: string; task?: Record<string, unknown> } }

  expect(event.data).toMatchObject({ result: "recovery_waiting", task: { status: "waiting" } })
  expect(event.data?.task).not.toHaveProperty("taskCompletedAt")
  await reader.cancel()
  await runtime.close()
})

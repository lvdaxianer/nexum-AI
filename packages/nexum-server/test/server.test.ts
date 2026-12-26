import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import {
  NEXUM_PRODUCT_CONTEXT,
  createNexumPromptProfile,
  loadNexumDefaultRolePrompt,
  NexumModelResolutionError,
  NexumSessionError,
  type NexumCodingLoopInput,
  type NexumSubagentEntry,
  type MessageStore,
  type SessionRecord,
  type SessionStore,
  type ContextCompactionPort,
  type EventSink,
  type ModelPort,
  type NexumSessionTitleGenerator,
  type PermissionPort,
  type ToolPort,
} from "@nexum/core"
import { createNexumCodingLoop, createNexumPermissionBroker, createNexumSessionService } from "./test-ports.ts"
import {
  createFilePersistence,
  createFileInteractionStore,
  createFileSessionStore,
} from "@nexum/persistence-file"
import {
  createInMemoryMessageStore,
  createInMemorySessionStore,
  createMemoryPersistence,
  createNexumModelConfigStore,
} from "@nexum/persistence-memory"
import { createEmbeddedRuntime, createNexumQuestionPort } from "@nexum/application"
import { createNexumEventHub } from "../src/events.ts"
import { createNexumLogger } from "../src/logger.ts"
import { startNexumServer, type NexumServer } from "../src/index.ts"

const FORBIDDEN_SURFACE_PACKAGES = ["@nexum/surfaces"]
const servers: NexumServer[] = []
const upstreamServers: Array<ReturnType<typeof Bun.serve>> = []
const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
  await Promise.all(upstreamServers.splice(0).map((server) => server.stop(true)))
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("nexum server starts independently and exposes liveness and readiness", async () => {
  const server = await startNexumServer({ port: 0 })
  servers.push(server)

  const liveResponse = await fetch(new URL("/health/live", server.url))
  const readyResponse = await fetch(new URL("/health/ready", server.url))
  const tracedResponse = await fetch(new URL("/health/live", server.url), {
    headers: { "x-trace-id": "client_trace_001" },
  })

  expect(liveResponse.status).toBe(200)
  expect(readyResponse.status).toBe(200)
  expect(tracedResponse.headers.get("x-trace-id")).toBe("client_trace_001")
  expect(liveResponse.headers.get("x-trace-id")).toBeString()
  expect(await liveResponse.json()).toEqual({
    service: "nexum-server",
    status: "ok",
  })
  expect(await readyResponse.json()).toEqual({
    service: "nexum-server",
    status: "ready",
  })
})

test("requires an authentication token before binding a non-loopback host", async () => {
  await expect(startNexumServer({ hostname: "0.0.0.0", port: 0 })).rejects.toThrow("authToken")
})

test("protects non-loopback API requests with a bearer token", async () => {
  const server = await startNexumServer({ hostname: "0.0.0.0", port: 0, authToken: "test-auth-token" })
  servers.push(server)
  const apiUrl = new URL(`/api/nexum/capabilities`, `http://127.0.0.1:${server.url.port}`)

  const unauthorized = await fetch(apiUrl)
  const authorized = await fetch(apiUrl, { headers: { authorization: "Bearer test-auth-token" } })
  const live = await fetch(new URL("/health/live", apiUrl))

  expect(unauthorized.status).toBe(401)
  expect(await unauthorized.json()).toMatchObject({ errorCode: "NEXUM_AUTH_REQUIRED" })
  expect(authorized.status).toBe(200)
  expect(live.status).toBe(200)
})

test("uses SQLite by default and restores sessions after a server restart", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-sqlite-workspace-"))
  const dataDirectory = await mkdtemp(join(tmpdir(), "nexum-server-sqlite-data-"))
  temporaryDirectories.push(directory, dataDirectory)
  const databasePath = join(dataDirectory, "nexum.db")
  const first = await startNexumServer({ port: 0, databasePath })
  const created = await fetch(new URL("/api/nexum/session", first.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory }),
  })
  expect(created.status).toBe(200)
  await first.stop(true)

  const second = await startNexumServer({ port: 0, databasePath })
  servers.push(second)
  const restored = await fetch(new URL("/api/nexum/session", second.url))
  expect(restored.status).toBe(200)
  const restoredBody = (await restored.json()) as { data: readonly unknown[] }
  expect(restoredBody.data).toHaveLength(1)
})

test("uses an injected persistence composition when creating the server runtime", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-persistence-"))
  temporaryDirectories.push(directory)
  const persistence = createMemoryPersistence()
  const server = await startNexumServer({ port: 0, persistence })
  servers.push(server)

  const response = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory }),
  })

  expect(response.status).toBe(200)
  expect(await persistence.sessionStore.list()).toHaveLength(1)
})

test("top-level Session list excludes child Sessions but keeps child state accessible", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-session-hierarchy-"))
  temporaryDirectories.push(directory)
  const persistence = createMemoryPersistence()
  const sessionService = createNexumSessionService({ store: persistence.sessionStore })
  const parent = await sessionService.create({ directory, name: "顶级会话" })
  const child = await sessionService.create({ directory, name: "子代理会话" })
  const sibling = await sessionService.create({ directory, name: "另一个顶级会话" })
  const timestamp = new Date().toISOString()
  const entry: NexumSubagentEntry = {
    parentSessionID: parent.sessionID,
    childSessionID: child.sessionID,
    name: child.name,
    mode: "one_shot",
    status: "completed",
    depth: 1,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  await persistence.subagentStore.save(entry)

  const server = await startNexumServer({ port: 0, persistence, sessionService })
  servers.push(server)

  const listed = await fetch(new URL("/api/nexum/session", server.url))
  const body = (await listed.json()) as { data: readonly { id: string }[] }
  const childState = await fetch(new URL(`/api/nexum/session/${child.sessionID}/state`, server.url))

  expect(listed.status).toBe(200)
  expect(body.data.map((session) => session.id).sort()).toEqual([parent.sessionID, sibling.sessionID].sort())
  expect(childState.status).toBe(200)
})

test("allows the local nexum UI origin and answers CORS preflight", async () => {
  const server = await startNexumServer({ port: 0 })
  servers.push(server)

  const preflight = await fetch(new URL("/api/nexum/session", server.url), {
    method: "OPTIONS",
    headers: {
      origin: "http://127.0.0.1:5173",
      "access-control-request-method": "POST",
      "access-control-request-headers": "content-type",
    },
  })
  const response = await fetch(new URL("/health/live", server.url), {
    headers: { origin: "http://127.0.0.1:5173" },
  })

  expect(preflight.status).toBe(204)
  expect(preflight.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:5173")
  expect(preflight.headers.get("access-control-allow-methods")).toContain("POST")
  expect(preflight.headers.get("access-control-allow-methods")).toContain("PATCH")
  expect(response.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:5173")
})

test("unknown routes return a stable caller-safe error", async () => {
  const server = await startNexumServer({ port: 0 })
  servers.push(server)

  const response = await fetch(new URL("/unknown", server.url))
  const body = (await response.json()) as {
    errorCode: string
    message: string
    traceId: string
  }
  const traceId = response.headers.get("x-trace-id")

  if (!traceId) throw new Error("响应缺少 x-trace-id")

  expect(response.status).toBe(404)
  expect(body.errorCode).toBe("NEXUM_ROUTE_NOT_FOUND")
  expect(body.message).toBe("请求路径不存在")
  expect(body.traceId).toBe(traceId)
})

test("creates a session through the independent nexum service", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-session-"))
  temporaryDirectories.push(directory)
  const server = await startNexumServer({ port: 0 })
  servers.push(server)

  const response = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory }),
  })
  const body = (await response.json()) as { data: { id: string; directory: string; status: string } }

  expect(response.status).toBe(200)
  expect(body.data).toMatchObject({ directory, status: "idle" })
  expect(body.data.id).toMatch(/^[0-9a-f-]{36}$/)
})

test("accepts goalMode when creating a session through the public API", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-session-goal-mode-"))
  temporaryDirectories.push(directory)
  const server = await startNexumServer({ port: 0 })
  servers.push(server)

  const response = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory, goalMode: true }),
  })
  const body = (await response.json()) as { data: { goalMode: boolean } }

  expect(response.status).toBe(200)
  expect(body.data.goalMode).toBe(true)

  const invalid = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory, goalMode: "true" }),
  })

  expect(invalid.status).toBe(400)
})

test("lists sessions for page-level recovery", async () => {
  const firstDirectory = await mkdtemp(join(tmpdir(), "nexum-server-list-first-"))
  const secondDirectory = await mkdtemp(join(tmpdir(), "nexum-server-list-second-"))
  temporaryDirectories.push(firstDirectory, secondDirectory)
  const server = await startNexumServer({ port: 0, persistence: createMemoryPersistence() })
  servers.push(server)

  for (const directory of [firstDirectory, secondDirectory]) {
    const response = await fetch(new URL("/api/nexum/session", server.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ directory }),
    })
    expect(response.status).toBe(200)
  }

  const response = await fetch(new URL("/api/nexum/session", server.url))
  const body = (await response.json()) as { data: Array<{ id: string; directory: string; status: string }> }

  expect(response.status).toBe(200)
  expect(new Set(body.data.map((item) => item.directory))).toEqual(new Set([firstDirectory, secondDirectory]))
  expect(body.data.every((item) => item.status === "idle")).toBe(true)
})

test("creates and updates independently named sessions", async () => {
  const firstDirectory = await mkdtemp(join(tmpdir(), "nexum-server-named-a-"))
  const secondDirectory = await mkdtemp(join(tmpdir(), "nexum-server-named-b-"))
  temporaryDirectories.push(firstDirectory, secondDirectory)
  const server = await startNexumServer({ port: 0 })
  servers.push(server)

  const firstResponse = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "前端", directory: firstDirectory }),
  })
  const first = (await firstResponse.json()) as { data: { id: string; name: string; directory: string } }
  const secondResponse = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory: secondDirectory }),
  })
  const second = (await secondResponse.json()) as { data: { id: string; name: string; directory: string } }

  expect(first.data.name).toBe("前端")
  expect(second.data.name).toBeString()
  expect(second.data.directory).toBe(secondDirectory)

  const update = await fetch(new URL(`/api/nexum/session/${first.data.id}`, server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "前端应用" }),
  })
  const updateBody = (await update.json()) as { data: { id: string; name: string; directory: string } }
  expect(updateBody.data).toMatchObject({ id: first.data.id, name: "前端应用", directory: firstDirectory })
})

test("captures a Session model snapshot and keeps it across default model changes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-model-snapshot-"))
  temporaryDirectories.push(directory)
  const modelConfigStore = createNexumModelConfigStore()
  await modelConfigStore.upsert({
    id: "model-a",
    kind: "llm",
    capabilities: ["text", "streaming"],
    baseUrl: "https://model-a.example.com/v1",
    model: "model-a-v1",
    credential: "secret-a",
  })
  await modelConfigStore.upsert({
    id: "model-b",
    kind: "llm",
    capabilities: ["text", "streaming"],
    baseUrl: "https://model-b.example.com/v1",
    model: "model-b-v1",
    credential: "secret-b",
  })
  await modelConfigStore.setDefault("model-a")
  const eventHub = createNexumEventHub()
  const server = await startNexumServer({ port: 0, modelConfigStore, eventHub })
  servers.push(server)

  const createdResponse = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory, modelSnapshot: { modelID: "forged", configDigest: "forged" } }),
  })
  const created = (await createdResponse.json()) as { data: { id: string; modelSnapshot: { modelID: string; configDigest: string } } }
  await modelConfigStore.setDefault("model-b")
  const listed = (await (await fetch(new URL("/api/nexum/session", server.url))).json()) as {
    data: Array<{ id: string; modelSnapshot: { modelID: string; configDigest: string } }>
  }
  const changedResponse = await fetch(new URL(`/api/nexum/session/${created.data.id}/model`, server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ modelID: "model-b" }),
  })
  const changed = (await changedResponse.json()) as { data: { modelSnapshot: { modelID: string } } }

  expect(createdResponse.status).toBe(200)
  expect(created.data.modelSnapshot.modelID).toBe("model-a")
  expect(created.data.modelSnapshot.configDigest).toStartWith("sha256:")
  expect(listed.data.find((session) => session.id === created.data.id)?.modelSnapshot).toEqual(created.data.modelSnapshot)
  expect(changedResponse.status).toBe(200)
  expect(changed.data.modelSnapshot.modelID).toBe("model-b")
  expect(eventHub.lastSequence(created.data.id)).toBe(1)
})

test("migrates a legacy Session snapshot when its model ID is reconfigured", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-model-compatibility-"))
  temporaryDirectories.push(directory)
  const modelConfig = createNexumModelConfigStore()
  await modelConfig.update({
    baseUrl: "https://model.example.com/v1",
    model: "source-model",
    credential: "secret",
  })
  const runtime = createEmbeddedRuntime({
    modelConfig,
    model: {
      async *prompt() {
        yield { type: "completed" }
      },
    },
  })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)

  const createdResponse = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory }),
  })
  const created = (await createdResponse.json()) as { data: { id: string; modelSnapshot: { modelID: string; configDigest: string } } }
  await modelConfig.update({
    baseUrl: "https://model.example.com/v1",
    model: "replacement-model",
    credential: "secret",
  })
  const current = await runtime.modelSnapshotPort.capture(created.data.modelSnapshot.modelID)
  const response = await fetch(new URL(`/api/nexum/session/${created.data.id}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "继续运行" }),
  })
  const migrated = await runtime.sessionService.get(created.data.id)

  expect(createdResponse.status).toBe(200)
  expect(response.status).toBe(200)
  expect(current).toBeDefined()
  expect(migrated?.modelSnapshot?.modelID).toBe(created.data.modelSnapshot.modelID)
  expect(migrated?.modelSnapshot?.configDigest).toBe(current?.configDigest)
  expect(migrated?.modelSnapshot?.configDigest).not.toBe(created.data.modelSnapshot.configDigest)
})

test("forks a session with independent identity and copied canonical history", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-fork-project-"))
  temporaryDirectories.push(directory)
  const sessionStore = createInMemorySessionStore()
  const sessionService = createNexumSessionService({ store: sessionStore })
  const messageStore = createInMemoryMessageStore()
  const eventHub = createNexumEventHub()
  const source = await sessionService.create({
    directory,
    name: "源会话",
    mode: "plan",
    sessionPrompt: "Fork 继承的提示词",
    promptProfile: createNexumPromptProfile("zh-CN"),
  })
  const history = [
    { role: "user" as const, content: "原始任务" },
    { role: "assistant" as const, content: "原始回答", reasoningContent: "原始推理" },
  ]
  await messageStore.save(source.sessionID, history)
  await eventHub.publish({ sessionID: source.sessionID, sequence: 1, type: "assistant.text", data: { content: "原始事件" } })
  const server = await startNexumServer({ port: 0, sessionService, messageStore, eventHub })
  servers.push(server)

  const response = await fetch(new URL(`/api/experimental/nexum/session/${source.sessionID}/fork`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  })
  const body = (await response.json()) as {
    data: {
      id: string
      name: string
      directory: string
      mode: string
      status: string
      sessionPrompt: string
      promptProfile: { locale: string }
    }
  }

  expect(response.status).toBe(200)
  expect(body.data).toMatchObject({
    name: "源会话 (Fork)",
    directory,
    mode: "plan",
    status: "idle",
    sessionPrompt: "Fork 继承的提示词",
    promptProfile: { locale: "zh-CN" },
  })
  expect(body.data.id).not.toBe(source.sessionID)
  expect(await messageStore.load(body.data.id)).toEqual(history)
  expect(eventHub.lastSequence(body.data.id)).toBe(0)
  expect(await sessionService.get(source.sessionID)).toEqual(source)
})

test("validates Fork source and optional name", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-fork-validation-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const messageStore = createInMemoryMessageStore()
  const source = await sessionService.create({ directory, name: "源会话" })
  const server = await startNexumServer({ port: 0, sessionService, messageStore })
  servers.push(server)

  const missing = await fetch(new URL("/api/experimental/nexum/session/missing/fork", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  })
  const invalidName = await fetch(new URL(`/api/experimental/nexum/session/${source.sessionID}/fork`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "   " }),
  })
  const customName = await fetch(new URL(`/api/experimental/nexum/session/${source.sessionID}/fork`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "自定义 Fork" }),
  })
  const customBody = (await customName.json()) as { data: { name: string } }

  expect(missing.status).toBe(404)
  expect(((await missing.json()) as { errorCode: string }).errorCode).toBe("NEXUM_SESSION_NOT_FOUND")
  expect(invalidName.status).toBe(400)
  expect(((await invalidName.json()) as { errorCode: string }).errorCode).toBe("NEXUM_INVALID_REQUEST")
  expect(customName.status).toBe(200)
  expect(customBody.data.name).toBe("自定义 Fork")
})

test("cleans up the forked session when history copy fails", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-fork-failure-"))
  temporaryDirectories.push(directory)
  const sessionStore = createInMemorySessionStore()
  const sessionService = createNexumSessionService({ store: sessionStore })
  const backingStore = createInMemoryMessageStore()
  let sourceID = ""
  const messageStore: MessageStore = {
    load: (sessionID) => backingStore.load(sessionID),
    async save(sessionID, messages) {
      if (sessionID !== sourceID) throw new Error("history write failed")
      await backingStore.save(sessionID, messages)
    },
    delete: (sessionID) => backingStore.delete(sessionID),
  }
  const source = await sessionService.create({ directory, name: "源会话" })
  sourceID = source.sessionID
  await messageStore.save(source.sessionID, [{ role: "user", content: "原始任务" }])
  const server = await startNexumServer({ port: 0, sessionService, messageStore })
  servers.push(server)

  const response = await fetch(new URL(`/api/experimental/nexum/session/${source.sessionID}/fork`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "失败 Fork" }),
  })
  const body = (await response.json()) as { errorCode: string }

  expect(response.status).toBe(500)
  expect(body.errorCode).toBe("NEXUM_SESSION_FORK_FAILED")
  expect(await sessionStore.list()).toEqual([source])
})

test("returns one independent Fork Session for concurrent retries", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-fork-idempotency-"))
  temporaryDirectories.push(directory)
  const persistence = createMemoryPersistence()
  const sessionService = createNexumSessionService({ store: persistence.sessionStore })
  const source = await sessionService.create({ directory, name: "可重试源" })
  await persistence.messageStore.save(source.sessionID, [{ role: "user", content: "源历史" }])
  const server = await startNexumServer({ port: 0, persistence, sessionService })
  servers.push(server)

  const request = () => fetch(new URL(`/api/experimental/nexum/session/${source.sessionID}/fork`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "唯一 Fork", idempotencyKey: "fork_retry_001" }),
  })
  const [first, duplicate] = await Promise.all([request(), request()])
  const firstBody = (await first.json()) as { data: { id: string } }
  const duplicateBody = (await duplicate.json()) as { data: { id: string; idempotent?: boolean } }

  expect(first.status).toBe(200)
  expect(duplicate.status).toBe(200)
  expect(duplicateBody.data).toMatchObject({ id: firstBody.data.id, idempotent: true })
  expect((await sessionService.list()).filter((session) => session.sessionID !== source.sessionID)).toHaveLength(1)
  expect(await persistence.messageStore.load(firstBody.data.id)).toEqual([{ role: "user", content: "源历史" }])
})

test("replays a Fork after Runtime restart and rejects a fingerprint conflict", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-fork-restart-"))
  temporaryDirectories.push(directory)
  const persistence = createMemoryPersistence()
  const sessionService = createNexumSessionService({ store: persistence.sessionStore })
  const source = await sessionService.create({ directory, name: "重启源" })
  const first = await startNexumServer({ port: 0, persistence, sessionService })
  const firstResponse = await fetch(new URL(`/api/nexum/session/${source.sessionID}/fork`, first.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "重启 Fork", idempotencyKey: "fork_restart_001" }),
  })
  const firstBody = (await firstResponse.json()) as { data: { id: string } }
  await first.stop(true)

  const second = await startNexumServer({ port: 0, persistence, sessionService })
  servers.push(second)
  const replay = await fetch(new URL(`/api/nexum/session/${source.sessionID}/fork`, second.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "重启 Fork", idempotencyKey: "fork_restart_001" }),
  })
  const conflict = await fetch(new URL(`/api/nexum/session/${source.sessionID}/fork`, second.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "另一个 Fork", idempotencyKey: "fork_restart_001" }),
  })
  const replayBody = (await replay.json()) as { data: { id: string; idempotent?: boolean } }
  const conflictBody = (await conflict.json()) as { errorCode: string }

  expect(firstResponse.status).toBe(200)
  expect(replay.status).toBe(200)
  expect(replayBody.data).toMatchObject({ id: firstBody.data.id, idempotent: true })
  expect(conflict.status).toBe(409)
  expect(conflictBody.errorCode).toBe("NEXUM_IDEMPOTENCY_CONFLICT")
  expect((await sessionService.list()).filter((session) => session.sessionID !== source.sessionID)).toHaveLength(1)
})

test("deletes one session and its durable history while preserving the work directory", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-delete-project-"))
  const root = await mkdtemp(join(tmpdir(), "nexum-server-delete-data-"))
  temporaryDirectories.push(directory, root)
  const sessionStore = createInMemorySessionStore()
  const sessionService = createNexumSessionService({ store: sessionStore })
  const messageStore = createInMemoryMessageStore()
  const interactionStore = createFileInteractionStore({ filePath: join(root, "interactions.json") })
  const eventHub = createNexumEventHub()
  const session = await sessionService.create({ directory, name: "待删除" })
  await messageStore.save(session.sessionID, [{ role: "user", content: "需要删除的历史" }])
  await interactionStore.save({
    requestID: "delete-permission-001",
    sessionID: session.sessionID,
    status: "orphaned",
    createdAt: "2026-11-23T00:00:00.000Z",
    updatedAt: "2026-11-23T00:00:00.000Z",
    kind: "permission",
    action: "shell",
    resource: "pwd",
  })
  await eventHub.publish({
    type: "assistant.text",
    sessionID: session.sessionID,
    sequence: 1,
    eventID: "delete-event-001",
    data: { content: "需要删除的事件" },
  })
  const server = await startNexumServer({ port: 0, sessionService, messageStore, interactionStore, eventHub })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}`, server.url), { method: "DELETE" })
  const body = (await response.json()) as { data: { id: string; deleted: boolean } }

  expect(response.status).toBe(200)
  expect(body.data).toEqual({ id: session.sessionID, deleted: true })
  expect(await sessionService.get(session.sessionID)).toBeUndefined()
  expect(await messageStore.load(session.sessionID)).toEqual([])
  expect(await interactionStore.get("delete-permission-001")).toBeUndefined()
  expect(eventHub.lastSequence(session.sessionID)).toBe(0)
  expect((await stat(directory)).isDirectory()).toBe(true)

  const repeated = await fetch(new URL(`/api/nexum/session/${session.sessionID}`, server.url), { method: "DELETE" })
  expect(repeated.status).toBe(404)
  expect(((await repeated.json()) as { errorCode: string }).errorCode).toBe("NEXUM_SESSION_NOT_FOUND")
})

test("pages canonical session messages without exposing credential-shaped values", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-messages-project-"))
  temporaryDirectories.push(directory)
  const sessionStore = createInMemorySessionStore()
  const sessionService = createNexumSessionService({ store: sessionStore })
  const messageStore = createInMemoryMessageStore()
  const eventHub = createNexumEventHub()
  const session = await sessionService.create({ directory, name: "历史对话" })
  await eventHub.publish({ sessionID: session.sessionID, sequence: 1, type: "assistant.reasoning", data: { content: "正在恢复" } })
  await messageStore.save(session.sessionID, [
    { role: "user", content: "第一条 Prompt" },
    { role: "assistant", content: "第一条回答", reasoningContent: "先检查目录" },
    {
      role: "assistant",
      toolCalls: [
        {
          id: "tool-call-001",
          name: "shell",
          input: {
            command: "pwd",
            token: "secret-value",
            nested: [{ access_token: "access-secret", client_secret: "client-secret" }],
          },
        },
      ],
    },
    {
      role: "tool",
      toolCallID: "tool-call-001",
      content: 'tool output: {"access_token":"json secret","private_key":"private secret"}',
    },
    { role: "system", sourceID: "context:summary", content: "Context summary:\n已完成目录检查" },
    { role: "system", sourceID: "runtime:default-role", content: "内部角色提示词：必须隐藏" },
    {
      role: "user",
      content: "最新 Prompt",
      attachments: [
        { name: "screen.png", mime: "IMAGE/PNG", base64: "AQIDBA==" },
        { name: "notes.txt", mime: "text/plain", base64: "bm90ZXM=" },
      ],
    },
  ])
  const server = await startNexumServer({ port: 0, sessionService, messageStore, eventHub })
  servers.push(server)

  const firstResponse = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/messages?limit=3`, server.url),
  )
  const firstBody = (await firstResponse.json()) as {
    data: {
      messages: Array<{ index: number; message: Record<string, unknown> }>
      total: number
      hasMore: boolean
      nextBefore?: number
      snapshotID: string
      lastSequence?: number
    }
  }

  expect(firstResponse.status).toBe(200)
  expect(firstBody.data.total).toBe(7)
  expect(firstBody.data.snapshotID).toHaveLength(64)
  expect(firstBody.data.lastSequence).toBe(1)
  expect(firstBody.data.messages.map((item) => item.index)).toEqual([4, 5, 6])
  expect(firstBody.data.messages[0]?.message).toMatchObject({ role: "system", sourceID: "context:summary" })
  expect(firstBody.data.messages[1]?.message).toMatchObject({
    role: "system",
    sourceID: "context:hidden",
    content: "内部系统上下文未在对话历史中展示",
  })
  expect(firstBody.data.messages[2]?.message).toMatchObject({
    role: "user",
    attachments: [
      { name: "screen.png", mime: "image/png", kind: "image", status: "parsed" },
      { name: "notes.txt", mime: "text/plain", kind: "document", status: "parsed" },
    ],
  })
  expect(JSON.stringify(firstBody.data.messages[2]?.message)).not.toContain("AQIDBA==")
  expect(JSON.stringify(firstBody.data.messages[2]?.message)).not.toContain("bm90ZXM=")
  const attachmentResponse = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/messages/6/attachments/0`, server.url),
  )
  expect(attachmentResponse.status).toBe(200)
  expect(await attachmentResponse.json()).toMatchObject({
    data: { name: "screen.png", mime: "image/png", base64: "AQIDBA==" },
  })
  const defaultAttachmentResponse = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/messages/6/attachments`, server.url),
  )
  expect(defaultAttachmentResponse.status).toBe(200)
  expect(await defaultAttachmentResponse.json()).toMatchObject({
    data: { name: "screen.png", mime: "image/png", base64: "AQIDBA==" },
  })
  const secondAttachmentResponse = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/messages/6/attachments/1`, server.url),
  )
  expect(secondAttachmentResponse.status).toBe(404)
  expect(await secondAttachmentResponse.json()).toMatchObject({ errorCode: "NEXUM_ATTACHMENT_NOT_FOUND" })
  const missingAttachment = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/messages/6/attachments/2`, server.url),
  )
  expect(missingAttachment.status).toBe(404)
  const invalidMessageIndex = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/messages/not-a-number/attachments/0`, server.url),
  )
  const negativeMessageIndex = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/messages/-1/attachments/0`, server.url),
  )
  const invalidAttachmentIndex = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/messages/6/attachments/not-a-number`, server.url),
  )
  const negativeAttachmentIndex = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/messages/6/attachments/-1`, server.url),
  )
  const scientificMessageIndex = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/messages/6e0/attachments/0`, server.url),
  )
  const hexadecimalMessageIndex = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/messages/0x6/attachments/0`, server.url),
  )
  const decimalAttachmentIndex = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/messages/6/attachments/0.0`, server.url),
  )
  expect(invalidMessageIndex.status).toBe(400)
  expect(negativeMessageIndex.status).toBe(400)
  expect(invalidAttachmentIndex.status).toBe(400)
  expect(negativeAttachmentIndex.status).toBe(400)
  expect(scientificMessageIndex.status).toBe(400)
  expect(hexadecimalMessageIndex.status).toBe(400)
  expect(decimalAttachmentIndex.status).toBe(400)
  expect(await invalidMessageIndex.json()).toMatchObject({ errorCode: "NEXUM_INVALID_REQUEST" })
  expect(await negativeMessageIndex.json()).toMatchObject({ errorCode: "NEXUM_INVALID_REQUEST" })
  expect(await invalidAttachmentIndex.json()).toMatchObject({ errorCode: "NEXUM_INVALID_REQUEST" })
  expect(await negativeAttachmentIndex.json()).toMatchObject({ errorCode: "NEXUM_INVALID_REQUEST" })
  expect(await scientificMessageIndex.json()).toMatchObject({ errorCode: "NEXUM_INVALID_REQUEST" })
  expect(await hexadecimalMessageIndex.json()).toMatchObject({ errorCode: "NEXUM_INVALID_REQUEST" })
  expect(await decimalAttachmentIndex.json()).toMatchObject({ errorCode: "NEXUM_INVALID_REQUEST" })
  expect(firstBody.data.hasMore).toBe(true)
  expect(firstBody.data.nextBefore).toBe(4)

  const secondResponse = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/messages?before=4&limit=3`, server.url),
  )
  const secondBody = (await secondResponse.json()) as {
    data: { messages: Array<{ index: number; message: Record<string, unknown> }>; nextBefore?: number }
  }

  expect(secondResponse.status).toBe(200)
  expect(secondBody.data.messages.map((item) => item.index)).toEqual([1, 2, 3])
  expect(secondBody.data.messages[1]?.message).toMatchObject({
    role: "assistant",
    toolCalls: [
      {
        id: "tool-call-001",
        input: {
          token: "[REDACTED]",
          nested: [{ access_token: "[REDACTED]", client_secret: "[REDACTED]" }],
        },
      },
    ],
  })
  expect(secondBody.data.messages[2]?.message).toMatchObject({
    role: "tool",
    content: 'tool output: {"access_token":[REDACTED],"private_key":[REDACTED]}',
  })
  expect(JSON.stringify(secondBody.data.messages)).not.toContain("内部角色提示词")
  expect(secondBody.data.nextBefore).toBe(1)

  const expiredResponse = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/messages?before=4&snapshot=stale`, server.url),
  )
  expect(expiredResponse.status).toBe(409)
  expect(((await expiredResponse.json()) as { errorCode: string }).errorCode).toBe("NEXUM_HISTORY_SNAPSHOT_EXPIRED")

  const invalidResponse = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/messages?limit=0`, server.url),
  )
  expect(invalidResponse.status).toBe(400)
  expect(((await invalidResponse.json()) as { errorCode: string }).errorCode).toBe("NEXUM_INVALID_REQUEST")

  const missingResponse = await fetch(
    new URL("/api/experimental/nexum/session/missing-session/messages", server.url),
  )
  expect(missingResponse.status).toBe(404)
  expect(((await missingResponse.json()) as { errorCode: string }).errorCode).toBe("NEXUM_SESSION_NOT_FOUND")
})

test("rejects deletion for a running session with a stable conflict", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-delete-running-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  await sessionService.setStatus(session.sessionID, "running")
  const server = await startNexumServer({ port: 0, sessionService })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}`, server.url), { method: "DELETE" })
  const body = (await response.json()) as { errorCode: string; message: string }

  expect(response.status).toBe(409)
  expect(body).toMatchObject({
    errorCode: "NEXUM_SESSION_RUN_CONFLICT",
    message: "Session 当前正在运行，请先等待本轮完成后再删除",
  })
})

test("maps session deletion storage failures without exposing internals", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-delete-failure-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const messageStore: MessageStore = {
    async load() {
      return []
    },
    async save() {},
    async delete() {
      throw new Error("internal message store details")
    },
  }
  const server = await startNexumServer({ port: 0, sessionService, messageStore })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}`, server.url), { method: "DELETE" })
  const body = (await response.json()) as { errorCode: string; message: string }

  expect(response.status).toBe(500)
  expect(body).toEqual(expect.objectContaining({ errorCode: "NEXUM_SESSION_DELETE_FAILED", message: "Session 删除失败" }))
  expect(JSON.stringify(body)).not.toContain("internal message store details")
  expect(await sessionService.get(session.sessionID)).toEqual(session)
})

test("restores sessions from a file store after the server restarts", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-server-persistent-"))
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-persistent-project-"))
  temporaryDirectories.push(root, directory)
  const filePath = join(root, "sessions.json")
  const firstServer = await startNexumServer({ port: 0, sessionStore: createFileSessionStore({ filePath }) })
  const createResponse = await fetch(new URL("/api/nexum/session", firstServer.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "持久化项目", directory }),
  })
  expect(createResponse.status).toBe(200)
  await firstServer.stop(true)

  const secondServer = await startNexumServer({ port: 0, sessionStore: createFileSessionStore({ filePath }) })
  servers.push(secondServer)
  const listResponse = await fetch(new URL("/api/nexum/session", secondServer.url))
  const body = (await listResponse.json()) as { data: Array<{ name: string; directory: string }> }

  expect(body.data).toEqual([expect.objectContaining({ name: "持久化项目", directory })])
})

test("returns a stable JSON error when the session store fails during a request", async () => {
  const sessionStore: SessionStore = {
    async get() {
      return undefined
    },
    async list() {
      throw new Error("authorization=Bearer secret-token internal session store details")
    },
    async save() {},
    async delete() {},
  }
  const logLines: string[] = []
  const server = await startNexumServer({
    port: 0,
    sessionService: createNexumSessionService({ store: sessionStore }),
    logger: createNexumLogger({ write: (line) => logLines.push(line) }),
  })
  servers.push(server)

  const response = await fetch(new URL("/api/nexum/session", server.url))
  const body = (await response.json()) as {
    errorCode: string
    message: string
    traceId: string
    meta: { protocolVersion: string; traceId: string }
  }

  expect(response.status).toBe(500)
  expect(body).toMatchObject({ errorCode: "NEXUM_INTERNAL_ERROR", message: "Nexum Service 暂时不可用" })
  expect(JSON.stringify(body)).not.toContain("internal session store details")
  const failureLog = logLines
    .map((line) => JSON.parse(line) as { readonly event?: string; readonly level?: string; readonly failureCode?: string; readonly error?: { readonly name?: string; readonly message?: string; readonly stack?: string } })
    .find((line) => line.event === "nexum.request_failed")
  expect(failureLog).toMatchObject({
    level: "ERROR",
    failureCode: "NEXUM_INTERNAL_ERROR",
    errorName: "Error",
    error: {
      name: "Error",
      message: "authorization=Bearer [REDACTED] internal session store details",
      stack: expect.stringContaining("Error: authorization=Bearer [REDACTED] internal session store details"),
    },
  })
  expect(JSON.stringify(failureLog)).not.toContain("secret-token")
})

test("refuses to start with a corrupt persistent session file", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-server-corrupt-"))
  temporaryDirectories.push(root)
  const filePath = join(root, "sessions.json")
  await Bun.write(filePath, "not-json")

  await expect(startNexumServer({ port: 0, sessionStore: createFileSessionStore({ filePath }) })).rejects.toThrow()
})

test("probes the configured model without returning model content or credentials", async () => {
  const server = await startNexumServer({
    port: 0,
    modelProbe: {
      async probe(input) {
        if (!input) throw new Error("缺少 Probe 输入")
        expect(input.mode).toBe("both")
        expect(input.signal).toBeInstanceOf(AbortSignal)
        expect(input.timeoutMs).toBe(30_000)
        return { text: "pass", functionCalling: "pass" }
      },
    },
  })
  servers.push(server)

  const response = await fetch(new URL("/api/nexum/model/probe", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: "both" }),
  })
  const body = (await response.json()) as { data: { text: string; functionCalling: string } }

  expect(response.status).toBe(200)
  expect(body).toMatchObject({
    data: { text: "pass", functionCalling: "pass" },
    meta: { protocolVersion: "nexum.runtime.v1" },
  })
  expect(JSON.stringify(body)).not.toContain("credential")
})

test("rejects an invalid model probe mode with a stable error", async () => {
  const server = await startNexumServer({ port: 0 })
  servers.push(server)

  const response = await fetch(new URL("/api/nexum/model/probe", server.url), {
    method: "POST",
    headers: { "content-type": "application/json", "x-trace-id": "probe_invalid_trace" },
    body: JSON.stringify({ mode: "secret" }),
  })
  const body = (await response.json()) as { errorCode: string; message: string; traceId: string }

  expect(response.status).toBe(400)
  expect(body.errorCode).toBe("NEXUM_INVALID_MODEL_PROBE")
  expect(body.traceId).toBe("probe_invalid_trace")
})

test("rejects an invalid session directory at the HTTP boundary", async () => {
  const server = await startNexumServer({ port: 0 })
  servers.push(server)

  const response = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json", "x-trace-id": "session_create_trace" },
    body: JSON.stringify({ directory: join(tmpdir(), `missing-nexum-server-directory-${crypto.randomUUID()}`) }),
  })
  const body = (await response.json()) as { errorCode: string; message: string; traceId: string }

  expect(response.status).toBe(400)
  expect(body.errorCode).toBe("NEXUM_INVALID_DIRECTORY")
  expect(body.traceId).toBe("session_create_trace")
  expect(body.message).toBeString()
})

test("accepts a prompt and delegates it to the injected coding loop", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-prompt-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const prompts: NexumCodingLoopInput[] = []
  const eventHub = createNexumEventHub()
  const server = await startNexumServer({
    port: 0,
    sessionService,
    eventHub,
    codingLoop: {
      async run(input) {
        prompts.push(input)
        return (await sessionService.get(input.sessionID))!
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json", "x-request-id": "request_prompt", "x-trace-id": "trace_prompt" },
    body: JSON.stringify({ text: "请读取 README.md" }),
  })
  const body = (await response.json()) as { data: { status: string; promptID: string } }

  expect(response.status).toBe(200)
  expect(body.data.status).toBe("accepted")
  expect(body.data.promptID).toBeString()
  expect(prompts[0]).toMatchObject({ sessionID: session.sessionID, text: "请读取 README.md" })
  expect(typeof prompts[0]?.promptID).toBe("string")
  expect(prompts[0]?.promptID).toBe(body.data.promptID)
  expect(prompts[0]?.requestId).toBe("request_prompt")
  expect(prompts[0]?.traceId).toBe("trace_prompt")
  expect(await eventHub.replay(session.sessionID)).toContainEqual(expect.objectContaining({
    type: "prompt.submitted",
    data: expect.objectContaining({ promptID: body.data.promptID }),
  }))
  expect(response.headers.get("x-request-id")).toBe("request_prompt")
  expect(response.headers.get("x-trace-id")).toBe("trace_prompt")

  const cancelResponse = await fetch(
    new URL(`/api/nexum/session/${session.sessionID}/cancel`, server.url),
    {
      method: "POST",
    },
  )
  expect(cancelResponse.status).toBe(200)
  expect(await cancelResponse.json()).toMatchObject({
    data: { status: "cancelled" },
    meta: { protocolVersion: "nexum.runtime.v1" },
  })
})

test("generates a Session name once and publishes it over SSE", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-session-name-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  let titleCalls = 0
  const titleGenerator: NexumSessionTitleGenerator = {
    async generate(input) {
      titleCalls += 1
      expect(input.text).toBe("整理权限配置")
      return "权限配置整理"
    },
  }
  const server = await startNexumServer({
    port: 0,
    sessionService,
    eventHub: createNexumEventHub(),
    sessionTitleGenerator: titleGenerator,
    codingLoop: {
      async run(input) {
        return sessionService.setStatus(input.sessionID, "completed")
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const eventsResponse = await fetch(new URL(`/api/nexum/session/${session.sessionID}/events`, server.url))
  const reader = eventsResponse.body?.getReader()
  if (!reader) throw new Error("SSE 响应缺少可读流")
  await reader.read()
  const prompt = (text: string) => fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text }),
  })

  expect((await prompt("整理权限配置")).status).toBe(200)
  const eventText = await readSseUntil(reader, '"type":"session.name.updated"')
  expect(eventText).toContain('"name":"权限配置整理"')
  expect((await sessionService.get(session.sessionID))?.name).toBe("权限配置整理")
  expect(titleCalls).toBe(1)

  expect((await prompt("继续检查权限")).status).toBe(200)
  await new Promise((resolve) => setTimeout(resolve, 25))
  expect(titleCalls).toBe(1)
  await reader.cancel()
})

test("keeps Prompt accepted when Session title generation fails", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-session-name-failure-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const server = await startNexumServer({
    port: 0,
    sessionService,
    sessionTitleGenerator: { async generate() { throw new Error("title upstream failed") } },
    codingLoop: {
      async run(input) {
        return sessionService.setStatus(input.sessionID, "completed")
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "不会阻塞主任务" }),
  })

  expect(response.status).toBe(200)
  await new Promise((resolve) => setTimeout(resolve, 25))
  expect((await sessionService.get(session.sessionID))?.name).toBe(basename(directory))
})

test("does not let a late generated name overwrite a manual rename", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-session-name-race-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  let started!: () => void
  let release!: () => void
  const titleStarted = new Promise<void>((resolve) => { started = resolve })
  const titleReleased = new Promise<void>((resolve) => { release = resolve })
  const server = await startNexumServer({
    port: 0,
    sessionService,
    sessionTitleGenerator: {
      async generate() {
        started()
        await titleReleased
        return "迟到的模型名称"
      },
    },
    codingLoop: {
      async run(input) {
        return sessionService.setStatus(input.sessionID, "completed")
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "先生成名称" }),
  })
  expect(response.status).toBe(200)
  await titleStarted
  await sessionService.update(session.sessionID, { name: "用户手工名称" })
  release()
  await new Promise((resolve) => setTimeout(resolve, 25))

  expect((await sessionService.get(session.sessionID))?.name).toBe("用户手工名称")
})

test("validates and forwards bounded image attachments in a prompt", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-image-prompt-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const prompts: NexumCodingLoopInput[] = []
  const server = await startNexumServer({
    port: 0,
    sessionService,
    codingLoop: {
      async run(input) {
        prompts.push(input)
        return sessionService.setStatus(input.sessionID, "completed")
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)
  const image = { name: "screen.png", mime: "image/png" as const, base64: "AQIDBA==" }
  const accepted = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "请描述图片", attachments: [image] }),
  })

  expect(accepted.status).toBe(200)
  expect(prompts[0]).toMatchObject({ sessionID: session.sessionID, text: "请描述图片", attachments: [image] })
  expect(prompts[0]?.requestId).toEqual(expect.any(String))
  expect(prompts[0]?.traceId).toEqual(expect.any(String))

  const uppercase = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "请描述大写 MIME 图片", attachments: [{ ...image, mime: "IMAGE/PNG" }] }),
  })
  expect(uppercase.status).toBe(200)
  expect(prompts[1]?.attachments).toEqual([image])

  const mixed = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      text: "请处理混合附件",
      attachments: [image, { name: "notes.txt", mime: "text/plain", base64: "bm90ZXM=" }],
    }),
  })
  expect(mixed.status).toBe(200)
  expect(prompts[2]?.attachments).toEqual([image, { name: "notes.txt", mime: "text/plain", base64: "bm90ZXM=" }])
})

test("rejects invalid attachment batches before Coding Loop admission or message persistence", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-attachment-validation-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const messageStore = createInMemoryMessageStore()
  const session = await sessionService.create({ directory })
  const prompts: NexumCodingLoopInput[] = []
  const server = await startNexumServer({
    port: 0,
    attachmentMaxBatchBytes: 20 * 1024 * 1024,
    sessionService,
    messageStore,
    codingLoop: {
      async run(input) {
        prompts.push(input)
        return sessionService.setStatus(input.sessionID, "completed")
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)
  const post = (attachments: readonly unknown[]) => fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "校验附件", attachments }),
  })
  const tooMany = await post(Array.from({ length: 16 }, (_, index) => ({ name: `${index}.txt`, mime: "text/plain", base64: "AQ==" })))
  const tooLarge = await post([{ name: "large.bin", mime: "application/octet-stream", base64: "A".repeat(4 * 1024 * 1024 * 7) }])
  const malformed = await post([{ name: "bad.bin", mime: "application/octet-stream", base64: "not-base64" }])
  const nonCanonicalPadding = await post([{ name: "bad.bin", mime: "application/octet-stream", base64: "AB==" }])
  const invalidName = await post([{ name: "../bad.bin", mime: "application/octet-stream", base64: "AQ==" }])
  const invalidMime = await post([{ name: "bad.bin", mime: "not-a-mime", base64: "AQ==" }])

  expect(tooMany.status).toBe(400)
  expect(tooLarge.status).toBe(400)
  expect(malformed.status).toBe(400)
  expect(nonCanonicalPadding.status).toBe(400)
  expect(invalidName.status).toBe(400)
  expect(invalidMime.status).toBe(400)
  expect(prompts).toHaveLength(0)
  expect(await messageStore.load(session.sessionID)).toEqual([])
})

test("forwards only text-consistent structured Skill references", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-structured-skill-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const prompts: NexumCodingLoopInput[] = []
  const server = await startNexumServer({
    port: 0,
    sessionService,
    codingLoop: {
      async run(input) {
        prompts.push(input)
        return sessionService.setStatus(input.sessionID, "completed")
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const reference = { id: "known-skill", name: "Known Skill", namespace: "global" as const, mention: { start: 3, end: 15, text: "@known-skill" } }
  const accepted = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "说明 @known-skill", skills: [reference] }),
  })
  const rejected = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "说明 @known-skill", skills: [{ ...reference, mention: { ...reference.mention, start: 2 } }] }),
  })
  const invalidNamespace = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "说明 @known-skill", skills: [{ ...reference, namespace: "workspace" }] }),
  })

  expect(accepted.status).toBe(200)
  expect(rejected.status).toBe(400)
  expect(invalidNamespace.status).toBe(400)
  expect(prompts[0]).toMatchObject({ sessionID: session.sessionID, text: "说明 @known-skill", skills: [reference] })
  expect(prompts[0]?.requestId).toEqual(expect.any(String))
  expect(prompts[0]?.traceId).toEqual(expect.any(String))
})

test("accepts repeated cancellation after the session reaches a terminal status", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-terminal-cancel-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  await sessionService.setStatus(session.sessionID, "running")
  await sessionService.setStatus(session.sessionID, "completed")
  let cancelled = false
  const server = await startNexumServer({
    port: 0,
    sessionService,
    codingLoop: {
      async run(input) {
        return (await sessionService.get(input.sessionID))!
      },
      async cancel(sessionID) {
        cancelled = true
        return (await sessionService.get(sessionID))!
      },
    },
  })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/cancel`, server.url), { method: "POST" })
  const body = (await response.json()) as { data: { status: string; idempotent: boolean } }

  expect(response.status).toBe(200)
  expect(body.data).toEqual({ status: "cancelled", idempotent: true })
  expect(cancelled).toBe(false)
})

test("replays a Prompt admission for the same idempotency key", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-prompt-idempotency-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const persistence = createMemoryPersistence()
  let starts = 0
  let release!: () => void
  const execution = new Promise<void>((resolve) => { release = resolve })
  const server = await startNexumServer({
    port: 0,
    persistence,
    sessionService,
    codingLoop: {
      start(input) {
        starts += 1
        return {
          accepted: true,
          admission: sessionService
            .setStatus(input.sessionID, "running")
            .then(() => persistence.messageStore.save(input.sessionID, [{ role: "user", content: input.text }]).then(() => sessionService.get(input.sessionID)))
            .then((value) => value!),
          promise: execution.then(() => sessionService.setStatus(input.sessionID, "completed")),
        }
      },
      async run(input) {
        return sessionService.setStatus(input.sessionID, "completed")
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const request = () => fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "重复提交", idempotencyKey: "prompt_retry_001" }),
  })
  const [first, duplicate] = await Promise.all([request(), request()])
  const firstBody = (await first.json()) as { data: { status: string; executionID: string } }
  const duplicateBody = (await duplicate.json()) as { data: { status: string; executionID: string; idempotent?: boolean } }

  expect(first.status).toBe(200)
  expect(duplicate.status).toBe(200)
  expect(firstBody.data.status).toBe("accepted")
  expect(duplicateBody.data).toMatchObject({ status: "accepted", idempotent: true, executionID: firstBody.data.executionID })
  expect(starts).toBe(1)
  release()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await expect(persistence.messageStore.load(session.sessionID)).resolves.toEqual([{ role: "user", content: "重复提交" }])
  await expect(persistence.idempotencyStore.get({ operation: "prompt", scope: `session:${session.sessionID}`, key: "prompt_retry_001" })).resolves.toMatchObject({ status: "completed" })
})

test("rejects a Prompt idempotency key reused with a different payload", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-prompt-idempotency-conflict-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const server = await startNexumServer({
    port: 0,
    persistence: createMemoryPersistence(),
    sessionService,
    codingLoop: {
      async run(input) {
        return sessionService.setStatus(input.sessionID, "completed")
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const send = (text: string) => fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text, idempotencyKey: "prompt_conflict_001" }),
  })
  expect((await send("第一份内容")).status).toBe(200)
  const conflict = await send("第二份内容")

  expect(conflict.status).toBe(409)
  expect(await conflict.json()).toMatchObject({ errorCode: "NEXUM_IDEMPOTENCY_CONFLICT" })
})

test("replays a persisted Prompt idempotency record after Runtime restart", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "nexum-server-prompt-restart-workspace-"))
  const dataDirectory = await mkdtemp(join(tmpdir(), "nexum-server-prompt-restart-data-"))
  temporaryDirectories.push(workspace, dataDirectory)
  const persistence = createFilePersistence({ dataDirectory })
  const sessionService = createNexumSessionService({ store: persistence.sessionStore })
  const session = await sessionService.create({ directory: workspace })
  let firstStarts = 0
  const firstServer = await startNexumServer({
    port: 0,
    persistence,
    sessionService,
    sessionTitleGenerator: { async generate() { return undefined } },
    codingLoop: {
      start(input) {
        firstStarts += 1
        return {
          accepted: true,
          admission: sessionService.setStatus(input.sessionID, "running"),
          promise: new Promise<SessionRecord>(() => undefined),
        }
      },
      async run(input) {
        return sessionService.setStatus(input.sessionID, "completed")
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  const firstResponse = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, firstServer.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "Runtime 崩溃前已受理", idempotencyKey: "prompt_restart_001" }),
  })
  const firstBody = (await firstResponse.json()) as { data: { executionID: string } }
  await firstServer.stop(true)

  let secondStarts = 0
  const secondServer = await startNexumServer({
    port: 0,
    persistence,
    sessionService,
    sessionTitleGenerator: { async generate() { return undefined } },
    codingLoop: {
      start() {
        secondStarts += 1
        throw new Error("duplicate execution")
      },
      async run(input) {
        return sessionService.setStatus(input.sessionID, "completed")
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(secondServer)
  const retry = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, secondServer.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "Runtime 崩溃前已受理", idempotencyKey: "prompt_restart_001" }),
  })
  const retryBody = (await retry.json()) as { data: { executionID: string; idempotent: boolean } }

  expect(firstResponse.status).toBe(200)
  expect(firstStarts).toBe(1)
  expect(retry.status).toBe(200)
  expect(retryBody.data).toMatchObject({ executionID: firstBody.data.executionID, idempotent: true })
  expect(secondStarts).toBe(0)
})

test("rejects a JSON prompt above the multimodal body limit before starting the coding loop", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-body-limit-"))
  temporaryDirectories.push(directory)
  let started = false
  const server = await startNexumServer({
    port: 0,
    codingLoop: {
      async run(input) {
        started = true
        return {
          sessionID: input.sessionID,
          name: "body-limit",
          directory,
          status: "completed" as const,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }
      },
      async cancel() {
        throw new Error("cancel is not used in this test")
      },
    },
  })
  servers.push(server)
  const session = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory }),
  })
  const sessionBody = (await session.json()) as { data: { id: string } }

  const response = await fetch(new URL(`/api/nexum/session/${sessionBody.data.id}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "x".repeat(33 * 1024 * 1024) }),
  })

  expect(response.status).toBe(400)
  expect(await response.json()).toMatchObject({ errorCode: "NEXUM_INVALID_REQUEST" })
  expect(started).toBe(false)
})

test("reserves running before a legacy prompt adapter can race with deletion", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-prompt-legacy-race-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  let releaseRun = () => {}
  const runReleased = new Promise<void>((resolve) => {
    releaseRun = resolve
  })
  let finishRun = () => {}
  const runFinished = new Promise<void>((resolve) => {
    finishRun = resolve
  })
  const server = await startNexumServer({
    port: 0,
    sessionService,
    codingLoop: {
      async run(input) {
        await runReleased
        const completed = await sessionService.setStatus(input.sessionID, "completed")
        finishRun()
        return completed
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const promptResponse = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "legacy" }),
  })
  const deleteWhileRunning = await fetch(new URL(`/api/nexum/session/${session.sessionID}`, server.url), { method: "DELETE" })
  releaseRun()
  await runFinished
  const deleteAfterRun = await fetch(new URL(`/api/nexum/session/${session.sessionID}`, server.url), { method: "DELETE" })

  expect(promptResponse.status).toBe(200)
  expect(deleteWhileRunning.status).toBe(409)
  expect(deleteAfterRun.status).toBe(200)
})

test("rejects prompt admission failures before returning accepted", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-prompt-admission-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  let admissionError: unknown = new NexumSessionError("session_not_found", "内部 Session 错误", session.sessionID)
  const server = await startNexumServer({
    port: 0,
    sessionService,
    codingLoop: {
      async run(input) {
        return (await sessionService.get(input.sessionID))!
      },
      start() {
        const admission = Promise.reject<SessionRecord>(admissionError)
        return { accepted: true, admission, promise: admission.then(() => sessionService.get(session.sessionID).then((value) => value!)) }
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const cases = [
    { error: new NexumSessionError("session_not_found", "内部 Session 错误", session.sessionID), status: 404, errorCode: "NEXUM_SESSION_NOT_FOUND" },
    { error: new NexumSessionError("session_busy", "内部 Session 错误", session.sessionID), status: 409, errorCode: "NEXUM_SESSION_RUN_CONFLICT" },
    { error: new Error("internal admission details"), status: 500, errorCode: "NEXUM_INTERNAL_ERROR" },
  ] as const

  for (const current of cases) {
    admissionError = current.error
    const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
      method: "POST",
      headers: { "content-type": "application/json", "x-trace-id": "prompt_admission_trace" },
      body: JSON.stringify({ text: "提交任务" }),
    })
    const body = (await response.json()) as { errorCode: string; message: string; traceId: string }

    expect(response.status).toBe(current.status)
    expect(body).toMatchObject({ errorCode: current.errorCode, traceId: "prompt_admission_trace" })
    expect(body.message).not.toContain("内部 Session 错误")
    expect(body.message).not.toContain("internal admission details")
  }
})

test("rejects a prompt while the session is already running", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-prompt-conflict-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  await sessionService.setStatus(session.sessionID, "running")
  const server = await startNexumServer({
    port: 0,
    sessionService,
    codingLoop: {
      async run(input) {
        return (await sessionService.get(input.sessionID))!
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json", "x-trace-id": "prompt_conflict_trace" },
    body: JSON.stringify({ text: "第二次提交" }),
  })
  const body = (await response.json()) as {
    errorCode: string
    message: string
    traceId: string
    meta: { protocolVersion: string; traceId: string }
  }

  expect(response.status).toBe(409)
  expect(body).toEqual({
    errorCode: "NEXUM_SESSION_RUN_CONFLICT",
    message: "Session 当前正在运行，请等待本轮完成后再提交",
    traceId: "prompt_conflict_trace",
    meta: { protocolVersion: "nexum.runtime.v1", traceId: "prompt_conflict_trace" },
  })
})

test("accepts an experimental continue request without appending a new prompt", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-continue-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const continuations: string[] = []
  const server = await startNexumServer({
    port: 0,
    sessionService,
    codingLoop: {
      async run(input) {
        return (await sessionService.get(input.sessionID))!
      },
      async continueStart(sessionID) {
        continuations.push(sessionID)
        const admission = sessionService.setStatus(sessionID, "running")
        return { accepted: true, admission, promise: admission.then(() => sessionService.get(sessionID).then((value) => value!)) }
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const response = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/continue`, server.url),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    },
  )

  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({
    data: { status: "accepted" },
    meta: { protocolVersion: "nexum.runtime.v1" },
  })
  expect(continuations).toEqual([session.sessionID])
})

test("replays a Continue admission for the same idempotency key", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-continue-idempotency-"))
  temporaryDirectories.push(directory)
  const persistence = createMemoryPersistence()
  const sessionService = createNexumSessionService({ store: persistence.sessionStore })
  const session = await sessionService.create({ directory })
  await persistence.messageStore.save(session.sessionID, [{ role: "user", content: "继续这项任务" }])
  let starts = 0
  let release!: () => void
  const execution = new Promise<void>((resolve) => { release = resolve })
  const server = await startNexumServer({
    port: 0,
    persistence,
    sessionService,
    codingLoop: {
      async run(input) {
        return (await sessionService.get(input.sessionID))!
      },
      async continueStart(sessionID) {
        starts += 1
        return {
          accepted: true,
          admission: sessionService.setStatus(sessionID, "running"),
          promise: execution.then(() => sessionService.setStatus(sessionID, "completed")),
        }
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const request = () => fetch(new URL(`/api/experimental/nexum/session/${session.sessionID}/continue`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ idempotencyKey: "continue_retry_001" }),
  })
  const [first, duplicate] = await Promise.all([request(), request()])
  const firstBody = (await first.json()) as { data: { executionID: string } }
  const duplicateBody = (await duplicate.json()) as { data: { executionID: string; idempotent?: boolean } }

  expect(first.status).toBe(200)
  expect(duplicate.status).toBe(200)
  expect(duplicateBody.data).toMatchObject({ executionID: firstBody.data.executionID, idempotent: true })
  expect(starts).toBe(1)
  release()
})

test("rejects experimental continue admission failures before returning accepted", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-continue-admission-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  let admissionError: unknown = new NexumSessionError("session_not_found", "内部 Session 错误", session.sessionID)
  const server = await startNexumServer({
    port: 0,
    sessionService,
    codingLoop: {
      async run(input) {
        return (await sessionService.get(input.sessionID))!
      },
      async continueStart() {
        const admission = Promise.reject<SessionRecord>(admissionError)
        return { accepted: true, admission, promise: admission }
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const cases = [
    { error: admissionError, status: 404, errorCode: "NEXUM_SESSION_NOT_FOUND" },
    { error: new NexumSessionError("session_busy", "内部运行冲突", session.sessionID), status: 409, errorCode: "NEXUM_SESSION_RUN_CONFLICT" },
    { error: new Error("internal continue admission details"), status: 503, errorCode: "NEXUM_CONTINUE_FAILED" },
  ] as const

  for (const current of cases) {
    admissionError = current.error
    const response = await fetch(
      new URL(`/api/experimental/nexum/session/${session.sessionID}/continue`, server.url),
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-trace-id": "continue_admission_trace" },
        body: "{}",
      },
    )
    const body = (await response.json()) as { errorCode: string; message: string; traceId: string }

    expect(response.status).toBe(current.status)
    expect(body).toMatchObject({ errorCode: current.errorCode, traceId: "continue_admission_trace" })
    expect(body.message).not.toContain("internal continue admission details")
  }
})

test("rejects experimental continue while the session is running", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-continue-conflict-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  await sessionService.setStatus(session.sessionID, "running")
  const server = await startNexumServer({
    port: 0,
    sessionService,
    codingLoop: {
      async run(input) {
        return (await sessionService.get(input.sessionID))!
      },
      continueStart() {
        throw new Error("continue should not be called for a running session")
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const response = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/continue`, server.url),
    { method: "POST", body: "{}" },
  )
  const body = (await response.json()) as {
    errorCode: string
    message: string
    traceId: string
    meta: { protocolVersion: string; traceId: string }
  }

  expect(response.status).toBe(409)
  expect(body).toEqual({
    errorCode: "NEXUM_SESSION_RUN_CONFLICT",
    message: "Session 当前正在运行，请等待本轮完成后再继续",
    traceId: expect.any(String),
    meta: expect.objectContaining({ protocolVersion: "nexum.runtime.v1" }),
  })
})

test("rejects a legacy continue adapter without atomic admission", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-continue-legacy-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const server = await startNexumServer({
    port: 0,
    sessionService,
    codingLoop: {
      async run(input) {
        return (await sessionService.get(input.sessionID))!
      },
      async continue() {
        throw new Error("legacy continue should not be called")
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const response = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/continue`, server.url),
    { method: "POST", body: "{}" },
  )
  const body = (await response.json()) as { errorCode: string; message: string }

  expect(response.status).toBe(503)
  expect(body).toMatchObject({
    errorCode: "NEXUM_CONTINUE_NOT_CONFIGURED",
    message: "Nexum Continue 尚未配置",
  })
})

test("returns a stable error when no continuation context is available", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-continue-context-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const server = await startNexumServer({
    port: 0,
    sessionService,
    codingLoop: {
      async run(input) {
        return (await sessionService.get(input.sessionID))!
      },
      async continueStart() {
        return { accepted: false, reason: "not_continuable" as const }
      },
      async cancel(sessionID) {
        return sessionService.setStatus(sessionID, "cancelled")
      },
    },
  })
  servers.push(server)

  const response = await fetch(
    new URL(`/api/experimental/nexum/session/${session.sessionID}/continue`, server.url),
    { method: "POST", body: "{}" },
  )
  const body = (await response.json()) as { errorCode: string; message: string }

  expect(response.status).toBe(409)
  expect(body).toMatchObject({
    errorCode: "NEXUM_SESSION_NOT_CONTINUABLE",
    message: "Session 没有可继续的上下文",
  })
})

test("rejects concurrent prompts before the first run persists running", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-prompt-race-"))
  temporaryDirectories.push(directory)
  const baseSessionService = createNexumSessionService()
  const session = await baseSessionService.create({ directory })
  let getCount = 0
  let releaseGets = () => {}
  const getsReady = new Promise<void>((resolve) => {
    releaseGets = resolve
  })
  const sessionService = {
    ...baseSessionService,
    async get(sessionID: string) {
      const current = await baseSessionService.get(sessionID)
      getCount += 1
      if (getCount === 2) releaseGets()
      await getsReady
      return current
    },
  }
  const model: ModelPort = {
    async *prompt() {
      await new Promise((resolve) => setTimeout(resolve, 50))
      yield { type: "text", content: "完成" }
      yield { type: "completed" }
    },
  }
  const tool: ToolPort = {
    async execute() {
      return { ok: true, output: "" }
    },
  }
  const permission: PermissionPort = {
    async evaluate() {
      return "allow"
    },
  }
  const codingLoop = createNexumCodingLoop({
    model,
    tool,
    permission,
    sessions: baseSessionService,
    events: { async publish() {} },
  })
  const server = await startNexumServer({ port: 0, sessionService, codingLoop })
  servers.push(server)

  const prompt = (text: string) =>
    fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
    })
  const responses = await Promise.all([prompt("第一条"), prompt("第二条")])
  const statuses = responses.map((response) => response.status).sort((left, right) => left - right)

  expect(statuses).toEqual([200, 409])
  await new Promise((resolve) => setTimeout(resolve, 100))
})

test("composes the default coding loop when no runtime is injected", async () => {
  const modelRequests: Array<Record<string, unknown>> = []
  const upstream = Bun.serve({
    port: 0,
    async fetch(request) {
      modelRequests.push(JSON.parse(await request.text()) as Record<string, unknown>)
      return Response.json({ choices: [{ message: { content: "default runtime is alive" } }] })
    },
  })
  upstreamServers.push(upstream)
  const server = await startNexumServer({ port: 0 })
  servers.push(server)

  const modelResponse = await fetch(new URL("/api/nexum/model", server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      baseUrl: upstream.url.toString().replace(/\/$/, ""),
      model: "poc-model",
      contextWindow: 128_000,
      maxOutputTokens: 32_000,
      credential: "test-credential",
    }),
  })
  expect(modelResponse.status).toBe(200)

  const directory = await mkdtemp(join(tmpdir(), "nexum-server-default-runtime-"))
  temporaryDirectories.push(directory)
  const sessionResponse = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory }),
  })
  const sessionBody = (await sessionResponse.json()) as { data: { id: string } }
  expect(sessionBody.data).toMatchObject({
    modelSnapshot: {
      adapterID: "default",
      presetID: "default",
      modelType: "text-generation",
      inputModalities: ["text"],
      outputModalities: ["text"],
    },
  })
  const eventsResponse = await fetch(
    new URL(`/api/nexum/session/${sessionBody.data.id}/events`, server.url),
  )
  const reader = eventsResponse.body?.getReader()
  if (!reader) throw new Error("SSE 响应缺少可读流")
  await reader.read()

  const promptResponse = await fetch(
    new URL(`/api/nexum/session/${sessionBody.data.id}/prompt`, server.url),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "请输出运行状态" }),
    },
  )
  expect(promptResponse.status).toBe(200)

  let eventText = ""
  const decoder = new TextDecoder()
  for (let attempt = 0; attempt < 20 && !eventText.includes('"type":"session.completed"'); attempt++) {
    const event = await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("默认 Runtime 事件读取超时")), 1_000)),
    ])
    eventText += decoder.decode(event.value)
  }
  expect(eventText).toContain('"type":"assistant.text"')
  expect(eventText).toContain("default runtime is alive")
  expect(eventText).toContain('"type":"session.completed"')
  expect(modelRequests.filter((request) => Array.isArray(request.tools))).toHaveLength(1)

  const secondPromptResponse = await fetch(
    new URL(`/api/nexum/session/${sessionBody.data.id}/prompt`, server.url),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "请再运行一次" }),
    },
  )
  expect(secondPromptResponse.status).toBe(200)
  await readSseUntil(reader, '"type":"session.completed"')
  expect(modelRequests.filter((request) => Array.isArray(request.tools))).toHaveLength(2)
  await reader.cancel()
})

test("completes a function-calling task after an allow-once permission reply", async () => {
  const modelRequests: Array<Record<string, unknown>> = []
  const upstream = Bun.serve({
    port: 0,
    async fetch(request) {
      const body = JSON.parse(await request.text()) as Record<string, unknown>
      modelRequests.push(body)
      if (!Array.isArray(body.tools)) {
        return Response.json({ choices: [{ message: { content: "文件操作" } }] })
      }
      if (modelRequests.filter((requestBody) => Array.isArray(requestBody.tools)).length === 1) {
        return Response.json({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: "call_write_001",
                    type: "function",
                    function: {
                      name: "write",
                      arguments: JSON.stringify({ path: "notes.txt", content: "hello from function calling" }),
                    },
                  },
                ],
              },
            },
          ],
        })
      }

      return Response.json({ choices: [{ message: { content: "文件已写入" } }] })
    },
  })
  upstreamServers.push(upstream)
  const server = await startNexumServer({ port: 0 })
  servers.push(server)

  const modelResponse = await fetch(new URL("/api/nexum/model", server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      baseUrl: upstream.url.toString().replace(/\/$/, ""),
      model: "fixture-model",
      contextWindow: 128_000,
      maxOutputTokens: 32_000,
      credential: "test-credential",
    }),
  })
  expect(modelResponse.status).toBe(200)

  const directory = await mkdtemp(join(tmpdir(), "nexum-server-function-calling-"))
  temporaryDirectories.push(directory)
  const sessionResponse = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory }),
  })
  const sessionBody = (await sessionResponse.json()) as { data: { id: string } }
  const sessionID = sessionBody.data.id
  const eventsResponse = await fetch(new URL(`/api/nexum/session/${sessionID}/events`, server.url))
  const reader = eventsResponse.body?.getReader()
  if (!reader) throw new Error("SSE 响应缺少可读流")
  await reader.read()

  const promptResponse = await fetch(new URL(`/api/nexum/session/${sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "请写入 notes.txt" }),
  })
  expect(promptResponse.status).toBe(200)

  const toolEventText = await readSseUntil(reader, '"type":"tool.request"')
  expect(toolEventText).toContain('"toolCallID":"call_write_001"')

  const permissionListResponse = await fetch(
    new URL(`/api/nexum/session/${sessionID}/permission`, server.url),
  )
  const permissionBody = (await permissionListResponse.json()) as {
    data: Array<{ id: string; action: string; resource: string }>
  }
  expect(permissionBody.data).toHaveLength(1)
  expect(permissionBody.data[0]).toMatchObject({ action: "write", resource: "notes.txt" })

  const replyResponse = await fetch(
    new URL(
      `/api/nexum/session/${sessionID}/permission/${permissionBody.data[0]!.id}/reply`,
      server.url,
    ),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision: "allow_once" }),
    },
  )
  expect(replyResponse.status).toBe(200)

  const completionText = await readSseUntil(reader, '"type":"session.completed"')
  const notes = await Bun.file(join(directory, "notes.txt")).text()
  expect(notes).toBe("hello from function calling")
  expect(completionText).toContain('"type":"tool.result"')
  expect(completionText).toContain('"type":"assistant.text"')
  expect(completionText).toContain("文件已写入")
  const codingRequests = modelRequests.filter((requestBody) => Array.isArray(requestBody.tools))
  expect(codingRequests).toHaveLength(2)
  const messages = codingRequests[1]?.messages
  expect(Array.isArray(messages)).toBe(true)
  const messagesWithoutOptionalSkillCatalog = Array.isArray(messages)
    ? messages.filter((message: unknown) => {
        if (typeof message !== "object" || message === null || Array.isArray(message)) return true
        const record = message as Record<string, unknown>
        return !(record.role === "system" && typeof record.content === "string" && record.content.startsWith("<skill_catalog>"))
      })
    : []
  expect(messagesWithoutOptionalSkillCatalog).toEqual([
    {
      role: "system",
      content: NEXUM_PRODUCT_CONTEXT,
    },
    { role: "system", content: await loadNexumDefaultRolePrompt() },
    { role: "system", content: createNexumPromptProfile("zh-CN").systemPrompt },
    { role: "user", content: "请写入 notes.txt" },
    {
      role: "assistant",
      content: null,
      tool_calls: [
        {
          id: "call_write_001",
          type: "function",
          function: {
            name: "write",
            arguments: JSON.stringify({ path: "notes.txt", content: "hello from function calling" }),
          },
        },
      ],
    },
    { role: "tool", tool_call_id: "call_write_001", content: "" },
  ])
  await reader.cancel()
})

test("streams ordered session events over SSE", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-events-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const eventHub = createNexumEventHub()
  const server = await startNexumServer({ port: 0, sessionService, eventHub })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/events`, server.url), {
    headers: { "x-trace-id": "events_trace_001" },
  })
  const reader = response.body?.getReader()
  if (!reader) throw new Error("SSE 响应缺少可读流")

  expect(response.status).toBe(200)
  expect(response.headers.get("content-type")).toContain("text/event-stream")
  expect(response.headers.get("x-trace-id")).toBe("events_trace_001")

  const connectedChunk = await reader.read()
  expect(new TextDecoder().decode(connectedChunk.value)).toContain("nexum-events-connected")

  const read = reader.read()
  await eventHub.publish({
    type: "session.started",
    sessionID: session.sessionID,
    sequence: 1,
    data: { status: "running" },
  })
  const chunk = await Promise.race([
    read,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("SSE 事件读取超时")), 1_000)),
  ])
  const text = new TextDecoder().decode(chunk.value)

  expect(text).toMatch(/id: [^\n]+/)
  expect(text).toContain("event: session.started")
  expect(text).toContain('"type":"session.started"')
  expect(text).toContain('"status":"running"')

  const retryRead = reader.read()
  await eventHub.publish({
    type: "model.retry",
    sessionID: session.sessionID,
    runID: "run-retry",
    sequence: 2,
    data: { attempt: 1, maxRetries: 2, delayMs: 250, willRetry: true },
  })
  const retryText = new TextDecoder().decode(
    (await Promise.race([
      retryRead,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("SSE 重试事件读取超时")), 1_000)),
    ])).value,
  )
  expect(retryText).toContain("event: model.retry")
  expect(retryText).toContain('"willRetry":true')

  const settledRead = reader.read()
  await eventHub.publish({
    type: "run.settled",
    sessionID: session.sessionID,
    runID: "run-retry",
    sequence: 3,
    data: { result: "failed" },
  })
  const settledText = new TextDecoder().decode(
    (await Promise.race([
      settledRead,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("SSE 结算事件读取超时")), 1_000)),
    ])).value,
  )
  expect(settledText).toContain("event: run.settled")
  expect(settledText).toContain('"result":"failed"')
  await reader.cancel()
  await eventHub.publish({
    type: "session.completed",
    sessionID: session.sessionID,
    sequence: 2,
  })
  await Bun.sleep(10)
})

test("emits structured SSE connection and heartbeat events", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-heartbeat-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const eventHub = createNexumEventHub()
  const server = await startNexumServer({ port: 0, sessionService, eventHub, sseHeartbeatMs: 5 })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/events`, server.url), {
    headers: { "x-trace-id": "heartbeat_trace", "x-request-id": "heartbeat_request" },
  })
  const reader = response.body?.getReader()
  if (!reader) throw new Error("SSE 响应缺少可读流")
  const decoder = new TextDecoder()
  let text = decoder.decode((await reader.read()).value)
  text += decoder.decode((await Promise.race([
    reader.read(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("SSE heartbeat 读取超时")), 500)),
  ])).value)

  expect(text).toContain("event: transport.connected")
  expect(text).toContain("event: transport.heartbeat")
  expect(text).toContain('"traceId":"heartbeat_trace"')
  expect(text).toContain('"requestId":"heartbeat_request"')
  await reader.cancel()
})

test("starts an SSE replay after a sequence cursor", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-events-sequence-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const eventHub = createNexumEventHub()
  await eventHub.publish({ type: "assistant.text", sessionID: session.sessionID, sequence: 1, data: { content: "旧消息" } })
  await eventHub.publish({ type: "tool.result", sessionID: session.sessionID, sequence: 2, data: { ok: true } })
  await eventHub.publish({ type: "session.completed", sessionID: session.sessionID, sequence: 3 })
  const server = await startNexumServer({ port: 0, sessionService, eventHub })
  servers.push(server)

  const response = await fetch(
    new URL(`/api/nexum/session/${session.sessionID}/events?afterSequence=2`, server.url),
  )
  const reader = response.body?.getReader()
  if (!reader) throw new Error("SSE 响应缺少可读流")
  const text = await readSseUntil(reader, '"sequence":3')

  expect(response.status).toBe(200)
  expect(text).toContain("event: session.completed")
  expect(text).toContain('"sequence":3')
  expect(text).not.toContain("旧消息")
  await reader.cancel()
})

async function readSseUntil(
  reader: Pick<ReadableStreamDefaultReader<Uint8Array>, "read">,
  marker: string,
): Promise<string> {
  let text = ""
  const decoder = new TextDecoder()
  for (let attempt = 0; attempt < 12 && !text.includes(marker); attempt++) {
    const chunk = await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`SSE 事件读取超时: ${marker}`)), 1_000)),
    ])
    text += decoder.decode(chunk.value ?? new Uint8Array())
  }
  if (!text.includes(marker)) throw new Error(`SSE 未收到目标事件: ${marker}`)
  return text
}

test("rejects an SSE cursor that fell outside the retained event window", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-events-expired-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const eventHub = createNexumEventHub()
  await Promise.all(Array.from({ length: 300 }, (_, index) => eventHub.publish({
    type: "assistant.text",
    sessionID: session.sessionID,
    sequence: index + 1,
    data: { index },
  })))
  const server = await startNexumServer({ port: 0, sessionService, eventHub })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/events?afterSequence=1`, server.url))

  expect(response.status).toBe(410)
  expect((await response.json()) as { errorCode: string }).toMatchObject({ errorCode: "NEXUM_EVENT_CURSOR_EXPIRED" })
})

test("replays persisted events from a fresh server and resumes after Last-Event-ID", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-server-event-restart-"))
  temporaryDirectories.push(root)
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-event-restart-project-"))
  temporaryDirectories.push(directory)
  const eventFile = join(root, "events.json")
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })

  const firstHub = createNexumEventHub({ filePath: eventFile })
  await firstHub.ready?.()
  const firstServer = await startNexumServer({ port: 0, sessionService, eventHub: firstHub })
  await firstHub.publish({
    type: "session.started",
    sessionID: session.sessionID,
    sequence: 1,
    eventID: "restart-e1",
    data: { status: "running" },
  })
  await firstHub.publish({
    type: "assistant.text",
    sessionID: session.sessionID,
    sequence: 2,
    eventID: "restart-e2",
    data: { text: "重启后仍可回放" },
  })
  await firstServer.stop(true)

  const secondHub = createNexumEventHub({ filePath: eventFile })
  await secondHub.ready?.()
  const secondServer = await startNexumServer({ port: 0, sessionService, eventHub: secondHub })
  servers.push(secondServer)
  const eventsUrl = new URL(`/api/nexum/session/${session.sessionID}/events`, secondServer.url)

  const fullResponse = await fetch(eventsUrl)
  const fullReader = fullResponse.body?.getReader()
  if (!fullReader) throw new Error("SSE 响应缺少可读流")
  const fullText = await readSseUntil(fullReader, '"sequence":2')
  expect(fullText).toContain('"eventID":"restart-e1"')
  expect(fullText).toContain("重启后仍可回放")
  await fullReader.cancel()

  const resumedResponse = await fetch(eventsUrl, { headers: { "last-event-id": "restart-e1" } })
  const resumedReader = resumedResponse.body?.getReader()
  if (!resumedReader) throw new Error("SSE 响应缺少可读流")
  const resumedText = await readSseUntil(resumedReader, '"sequence":2')
  expect(resumedText).toContain('"eventID":"restart-e2"')
  expect(resumedText).not.toContain('"eventID":"restart-e1"')
  await resumedReader.cancel()
})

test("serves Question replies and streams tool plus context compaction completion", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-question-chain-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const eventHub = createNexumEventHub()
  const questionPort = createNexumQuestionPort()
  const prompts: Array<Parameters<ModelPort["prompt"]>[0]> = []
  let step = 0
  const model: ModelPort = {
    estimateContextTokens(input) {
      const inputTokens = input.messages?.some((message) => message.role === "tool" && message.toolCallID === "call_read_chain_001") ? 100 : 1
      return {
        inputTokens,
        source: "heuristic",
        confidence: "conservative",
        breakdown: { messages: inputTokens, reasoning: 0, toolCalls: 0, toolResults: 0, tools: 0, attachments: 0, toolChoice: 0, protocolOverhead: 0 },
      }
    },
    async *prompt(input) {
      prompts.push(input)
      step += 1
      if (step === 1) {
        yield {
          type: "question",
          questionID: "question_chain_001",
          toolCallID: "call_question_chain_001",
          questions: [
            {
              header: "目录",
              question: "选择目录",
              options: [{ label: "src", description: "源代码目录" }],
            },
          ],
        }
        return
      }
      if (step === 2) {
        yield {
          type: "tool-call",
          toolCallID: "call_read_chain_001",
          toolName: "read",
          toolInput: { path: "README.md" },
        }
        return
      }
      yield { type: "completed" }
    },
  }
  const permission: PermissionPort = {
    async evaluate() {
      return "allow"
    },
  }
  const tool: ToolPort = {
    async execute() {
      return { ok: true, output: "README 内容" }
    },
  }
  const compaction: ContextCompactionPort = {
    async compact() {
      return { summary: "Question 与工具链已完成", recentMessages: [], context: [] }
    },
  }
  const events: EventSink = eventHub
  const codingLoop = createNexumCodingLoop({
    model,
    tool,
    permission,
    sessions: sessionService,
    events,
    question: questionPort,
    contextCompaction: compaction,
    compactionThreshold: 10,
  })
  const server = await startNexumServer({
    port: 0,
    sessionService,
    eventHub,
    codingLoop,
    questionPort,
  })
  servers.push(server)

  const eventsResponse = await fetch(
    new URL(`/api/nexum/session/${session.sessionID}/events`, server.url),
  )
  const reader = eventsResponse.body?.getReader()
  if (!reader) throw new Error("SSE 响应缺少可读流")
  await reader.read()
  const promptResponse = await fetch(
    new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "先确认目录，再读取 README.md" }),
    },
  )
  expect(promptResponse.status).toBe(200)

  const questionEventText = await readSseUntil(reader, '"type":"question.request"')
  expect(questionEventText).toContain('"requestID":"question_chain_001"')
  const listResponse = await fetch(
    new URL(`/api/nexum/session/${session.sessionID}/question`, server.url),
  )
  const pending = (await listResponse.json()) as { data: Array<{ id: string; questions: unknown[] }> }
  expect(pending.data).toHaveLength(1)
  expect(pending.data[0]).toMatchObject({ id: "question_chain_001" })

  const replyResponse = await fetch(
    new URL(`/api/nexum/session/${session.sessionID}/question/question_chain_001/reply`, server.url),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ answers: [["src"]] }),
    },
  )
  expect(replyResponse.status).toBe(200)
  expect(await replyResponse.json()).toMatchObject({
    data: { status: "answered" },
    meta: { protocolVersion: "nexum.runtime.v1" },
  })

  const completionText = await readSseUntil(reader, '"type":"session.completed"')
  expect(completionText).toContain('"type":"question.result"')
  expect(completionText).toContain('"type":"tool.request"')
  expect(completionText).toContain('"type":"tool.result"')
  expect(completionText).toContain('"type":"context.compaction.started"')
  expect(completionText).toContain('"type":"context.compaction.completed"')
  expect(prompts[2]?.messages).toEqual([
    {
      role: "system",
      content: NEXUM_PRODUCT_CONTEXT,
      sourceID: "runtime:product-context",
    },
    { role: "system", content: createNexumPromptProfile("zh-CN").systemPrompt, sourceID: "runtime:language-profile" },
    { role: "system", content: "Context summary:\nQuestion 与工具链已完成", sourceID: "context:summary" },
  ])
  await reader.cancel()
})

test("cancels a pending Question through the HTTP boundary", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-question-cancel-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const questionPort = createNexumQuestionPort()
  const pending = questionPort.ask({
    id: "question_cancel_001",
    sessionID: session.sessionID,
    toolCallID: "call_question_cancel_001",
    questions: [{ header: "确认", question: "继续吗", options: [{ label: "是", description: "继续" }] }],
  })
  const server = await startNexumServer({ port: 0, sessionService, questionPort })
  servers.push(server)

  const response = await fetch(
    new URL(`/api/nexum/session/${session.sessionID}/question/question_cancel_001/cancel`, server.url),
    { method: "POST" },
  )
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({
    data: { status: "cancelled" },
    meta: { protocolVersion: "nexum.runtime.v1" },
  })
  await expect(pending).resolves.toEqual({ ok: false, output: "问题已取消" })
})

test("lists pending permissions and returns stable approval errors", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-permission-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const permissionBroker = createNexumPermissionBroker()
  const server = await startNexumServer({ port: 0, sessionService, permissionBroker })
  servers.push(server)

  const listResponse = await fetch(
    new URL(`/api/nexum/session/${session.sessionID}/permission`, server.url),
  )
  expect(listResponse.status).toBe(200)
  expect(await listResponse.json()).toMatchObject({ data: [], meta: { protocolVersion: "nexum.runtime.v1" } })

  const replyResponse = await fetch(
    new URL(`/api/nexum/session/${session.sessionID}/permission/unknown/reply`, server.url),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision: "allow_once" }),
    },
  )
  const replyBody = (await replyResponse.json()) as { errorCode: string; message: string }
  expect(replyResponse.status).toBe(404)
  expect(replyBody.errorCode).toBe("NEXUM_PERMISSION_NOT_FOUND")
  expect(replyBody.message).toBe("权限请求不存在")
})

test("stores model configuration without returning its credential", async () => {
  const modelConfigStore = createNexumModelConfigStore()
  const server = await startNexumServer({ port: 0, modelConfigStore })
  servers.push(server)

  const missingCapacityResponse = await fetch(new URL("/api/nexum/model", server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ baseUrl: "https://model.example.com/v1", model: "coding-model" }),
  })
  expect(missingCapacityResponse.status).toBe(400)
  expect(await missingCapacityResponse.json()).toMatchObject({ errorCode: "NEXUM_INVALID_MODEL_CAPACITY" })

  const updateResponse = await fetch(new URL("/api/nexum/model", server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      adapterID: "openai-compatible",
      presetID: "default",
      protocol: "chat-completions",
      modelType: "text-generation",
      inputModalities: ["text"],
      outputModalities: ["text"],
      baseUrl: "https://model.example.com/v1",
      model: "coding-model",
      contextWindow: 128_000,
      maxOutputTokens: 32_000,
      credential: "super-secret-value",
      adapterConfig: { authorization: "Bearer raw-secret" },
    }),
  })
  const updateBody = (await updateResponse.json()) as { data: Record<string, unknown> }
  expect(updateResponse.status).toBe(200)
  expect(updateBody.data).toEqual({
    adapterID: "openai-compatible",
    presetID: "default",
    protocol: "chat-completions",
    modelType: "text-generation",
    inputModalities: ["text"],
    outputModalities: ["text"],
    capabilities: ["text", "streaming", "tool_calling"],
    baseUrl: "https://model.example.com/v1",
    model: "coding-model",
    contextWindow: 128_000,
    maxOutputTokens: 32_000,
    credentialConfigured: true,
  })
  expect(JSON.stringify(updateBody)).not.toContain("super-secret-value")
  expect(JSON.stringify(updateBody)).not.toContain("raw-secret")

  const invalidResponse = await fetch(new URL("/api/nexum/model", server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ baseUrl: "invalid", model: "next-model" }),
  })
  expect(invalidResponse.status).toBe(400)

  const getResponse = await fetch(new URL("/api/nexum/model", server.url))
  expect(getResponse.status).toBe(200)
  expect(await getResponse.json()).toMatchObject({ data: updateBody.data, meta: { protocolVersion: "nexum.runtime.v1" } })
})

test("rejects image admission when no configured multimodal model can interpret it", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-image-admission-"))
  temporaryDirectories.push(directory)
  const modelConfig = createNexumModelConfigStore()
  await modelConfig.update({
    baseUrl: "https://model.example.com/v1",
    model: "text-model",
    credential: "secret",
  })
  const logLines: string[] = []
  const runtime = createEmbeddedRuntime({
    modelConfig,
    model: {
      async *prompt() {
        yield { type: "completed" }
      },
    },
  })
  const server = await startNexumServer({ port: 0, runtime, logger: createNexumLogger({ write: (line) => logLines.push(line) }) })
  servers.push(server)

  const created = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory }),
  })
  const session = (await created.json()) as { data: { id: string } }
  const response = await fetch(new URL(`/api/nexum/session/${session.data.id}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      text: "请描述图片",
      attachments: [{ name: "screen.png", mime: "image/png", base64: "AQIDBA==" }],
    }),
  })

  expect(response.status).toBe(422)
  expect(await response.json()).toMatchObject({
    errorCode: "NEXUM_MULTIMODAL_UNSUPPORTED",
    message: "当前未配置可用的多模态模型，无法处理图片输入。请在模型设置中配置并选择支持图片输入的多模态模型后再重试。",
  })
  expect((await runtime.sessionService.get(session.data.id))?.status).toBe("idle")

  const genericFileResponse = await fetch(new URL(`/api/nexum/session/${session.data.id}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      text: "请处理文件",
      attachments: [{ name: "archive.bin", mime: "application/octet-stream", base64: "AQIDBA==" }],
    }),
  })
  expect(genericFileResponse.status).toBe(422)
  expect(await genericFileResponse.json()).toMatchObject({
    errorCode: "NEXUM_MULTIMODAL_UNSUPPORTED",
    message: "当前模型不支持通用文件附件",
  })
  expect((await runtime.sessionService.get(session.data.id))?.status).toBe("idle")

  const failureLogs = logLines
    .map((line) => JSON.parse(line) as { readonly event?: string; readonly level?: string; readonly failureCode?: string })
    .filter((line) => line.event === "nexum.request_failed")
  expect(failureLogs.map((line) => ({ level: line.level, failureCode: line.failureCode }))).toEqual([
    { level: "WARN", failureCode: "NEXUM_MULTIMODAL_UNSUPPORTED" },
    { level: "WARN", failureCode: "NEXUM_MULTIMODAL_UNSUPPORTED" },
  ])
})

test("maps a synchronous multimodal admission failure to an actionable response", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-image-sync-failure-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const logLines: string[] = []
  const server = await startNexumServer({
    port: 0,
    sessionService,
    logger: createNexumLogger({ write: (line) => logLines.push(line) }),
    codingLoop: {
      run: async (input) => (await sessionService.get(input.sessionID))!,
      cancel: async (sessionID) => sessionService.setStatus(sessionID, "cancelled"),
      start() {
        throw new NexumModelResolutionError("multimodal_unsupported", "当前选中的模型不支持图片附件")
      },
    },
  })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json", "x-request-id": "image_sync_request", "x-trace-id": "image_sync_trace" },
    body: JSON.stringify({ text: "请描述图片", attachments: [{ name: "screen.png", mime: "image/png", base64: "AQIDBA==" }] }),
  })
  const body = (await response.json()) as { errorCode: string; message: string }

  expect(response.status).toBe(422)
  expect(body).toMatchObject({
    errorCode: "NEXUM_MULTIMODAL_UNSUPPORTED",
    message: "当前未配置可用的多模态模型，无法处理图片输入。请在模型设置中配置并选择支持图片输入的多模态模型后再重试。",
    traceId: "image_sync_trace",
    meta: { protocolVersion: "nexum.runtime.v1" },
  })
  expect((await sessionService.get(session.sessionID))?.status).toBe("idle")
  const failureLog = logLines.map((line) => JSON.parse(line) as Record<string, unknown>)
    .find((line) => line.event === "nexum.request_failed")
  expect(failureLog).toMatchObject({
    level: "WARN",
    requestId: "image_sync_request",
    traceId: "image_sync_trace",
    failureCode: "NEXUM_MULTIMODAL_UNSUPPORTED",
  })
})

test("logs an asynchronous multimodal execution failure with traceable fields", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-image-async-failure-"))
  temporaryDirectories.push(directory)
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  const logLines: string[] = []
  const server = await startNexumServer({
    port: 0,
    sessionService,
    logger: createNexumLogger({ write: (line) => logLines.push(line) }),
    codingLoop: {
      run: async (input) => (await sessionService.get(input.sessionID))!,
      cancel: async (sessionID) => sessionService.setStatus(sessionID, "cancelled"),
      start() {
        return {
          accepted: true,
          admission: Promise.resolve(session),
          promise: Promise.reject(new NexumModelResolutionError("multimodal_unsupported", "当前选中的模型不支持图片附件")),
        }
      },
    },
  })
  servers.push(server)

  const response = await fetch(new URL(`/api/nexum/session/${session.sessionID}/prompt`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json", "x-request-id": "image_async_request", "x-trace-id": "image_async_trace" },
    body: JSON.stringify({ text: "请描述图片", attachments: [{ name: "screen.png", mime: "image/png", base64: "AQIDBA==" }] }),
  })
  expect(response.status).toBe(200)
  await new Promise((resolve) => setTimeout(resolve, 0))

  const failureLog = logLines.map((line) => JSON.parse(line) as Record<string, unknown>)
    .find((line) => line.event === "nexum.request_failed")
  expect(failureLog).toMatchObject({
    level: "WARN",
    requestId: "image_async_request",
    traceId: "image_async_trace",
    sessionID: session.sessionID,
    executionID: expect.any(String),
    failureCode: "NEXUM_MULTIMODAL_UNSUPPORTED",
  })
  expect(JSON.stringify(failureLog)).not.toContain("AQIDBA==")
})

test("configures and selects a multimodal model through the experimental registry API", async () => {
  const modelConfig = createNexumModelConfigStore()
  const server = await startNexumServer({ port: 0, modelConfigStore: modelConfig })
  servers.push(server)

  const upsert = await fetch(new URL("/api/experimental/nexum/models", server.url), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id: "vision-parser",
      adapterID: "deepseek",
      presetID: "vision-parser",
      kind: "multimodal",
      modelType: "multimodal-generation",
      inputModalities: ["text", "image"],
      outputModalities: ["text"],
      protocol: "messages",
      capabilities: ["text", "vision", "streaming"],
      baseUrl: "https://vision.example.com/v1",
      model: "vision-model",
      contextWindow: 128_000,
      maxOutputTokens: 32_000,
      credential: "vision-secret",
    }),
  })
  const listed = await fetch(new URL("/api/experimental/nexum/models", server.url))
  const selected = await fetch(new URL("/api/experimental/nexum/models/vision-parser/default", server.url), { method: "PUT" })

  expect(upsert.status).toBe(200)
  expect(await upsert.json()).toMatchObject({ data: { id: "vision-parser", adapterID: "deepseek", presetID: "vision-parser", kind: "multimodal", modelType: "multimodal-generation", inputModalities: ["text", "image"], outputModalities: ["text"], protocol: "messages", contextWindow: 128_000, maxOutputTokens: 32_000, credentialConfigured: true } })
  expect(listed.status).toBe(200)
  expect(await listed.json()).toMatchObject({ data: { models: [{ id: "vision-parser", kind: "multimodal" }] } })
  expect(selected.status).toBe(200)
  expect(JSON.stringify(await selected.json())).not.toContain("vision-secret")
})

test("returns an explicit null data value when no model configuration exists", async () => {
  const server = await startNexumServer({ port: 0, modelConfigStore: createNexumModelConfigStore() })
  servers.push(server)

  const response = await fetch(new URL("/api/nexum/model", server.url))
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ data: null, meta: { protocolVersion: "nexum.runtime.v1" } })
})

test("nexum-server package stays independent from UI packages", async () => {
  const manifest = (await Bun.file(new URL("../package.json", import.meta.url)).json()) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }
  const dependencies = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })

  expect(dependencies).not.toEqual(expect.arrayContaining(FORBIDDEN_SURFACE_PACKAGES))
})

test("recovers persisted interaction requests as recovery_required and rejects their old reply IDs", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-server-interaction-recovery-"))
  const directory = await mkdtemp(join(tmpdir(), "nexum-server-interaction-project-"))
  temporaryDirectories.push(root, directory)
  const interactionStore = createFileInteractionStore({ filePath: join(root, "interactions.json") })
  const sessionService = createNexumSessionService()
  const session = await sessionService.create({ directory })
  await interactionStore.save({
    requestID: "orphaned-permission-001",
    sessionID: session.sessionID,
    status: "pending",
    createdAt: "2026-11-22T00:00:00.000Z",
    updatedAt: "2026-11-22T00:00:00.000Z",
    kind: "permission",
    action: "shell",
    resource: "pwd",
  })
  const restartedInteractionStore = createFileInteractionStore({ filePath: join(root, "interactions.json") })
  const server = await startNexumServer({ port: 0, sessionService, interactionStore: restartedInteractionStore })
  servers.push(server)

  const state = await fetch(new URL(`/api/nexum/session/${session.sessionID}/state`, server.url))
  expect((await state.json()) as { data: { pendingPermissions: unknown[]; recoveryRequired: unknown[] } }).toMatchObject({
    data: { pendingPermissions: [], recoveryRequired: [{ requestID: "orphaned-permission-001", status: "recovery_required" }] },
  })

  const reply = await fetch(
    new URL(`/api/nexum/session/${session.sessionID}/permission/orphaned-permission-001/reply`, server.url),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision: "allow_once" }),
    },
  )
  expect(reply.status).toBe(409)
  expect((await reply.json()) as { errorCode: string }).toMatchObject({ errorCode: "NEXUM_INTERACTION_RECOVERY_REQUIRED" })
  expect(await restartedInteractionStore.get("orphaned-permission-001")).toMatchObject({ status: "recovery_required" })
})

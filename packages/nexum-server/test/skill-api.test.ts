import { afterEach, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createEmbeddedRuntime, createNexumEventHub, createNexumSkillRegistry } from "@nexum/application"
import { createLocalSkillSource } from "@nexum/integrations"
import { createMemoryPersistence } from "@nexum/persistence-memory"
import { createNexumPermissionBroker, createNexumSessionService } from "./test-ports.ts"
import { startNexumServer, type NexumServer } from "../src/index.ts"

const servers: NexumServer[] = []
const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("exposes safe Skill management and activation routes", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-api-"))
  temporaryDirectories.push(root)
  const skillRoot = join(root, "example-skill")
  const registeredSource = join(root, "registered-skill")
  const managedRoot = join(root, "managed")
  await mkdir(skillRoot)
  await mkdir(registeredSource)
  await writeFile(
    join(skillRoot, "SKILL.md"),
    "---\nname: example-skill\ndescription: Example test skill\nversion: 0.1.0\n---\n\n# Test instructions\n",
  )
  await writeFile(join(registeredSource, "SKILL.md"), "---\nname: registered-skill\ndescription: Registered test skill\n---\n\n# Registered\n")
  const registry = createNexumSkillRegistry({
    builtins: [{ name: "example-skill", path: skillRoot }],
    skillRoot: managedRoot,
    filePath: join(root, ".nexum", "skills.json"),
  })
  await registry.refresh()
  const permission = createNexumPermissionBroker()
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory: root })
  const server = await startNexumServer({
    port: 0,
    sessionService: sessions,
    skillRegistry: registry,
    permissionBroker: permission,
  })
  servers.push(server)

  const listResponse = await fetch(new URL("/api/nexum/skills", server.url))
  const listBody = (await listResponse.json()) as { data: Array<Record<string, unknown>> }
  const detailResponse = await fetch(new URL("/api/nexum/skills/example-skill", server.url))
  const registerResponse = await fetch(new URL("/api/nexum/skills/register", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "registered-skill", path: registeredSource }),
  })
  const validateResponse = await fetch(new URL("/api/nexum/skills/validate", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "example-skill" }),
  })
  const activateRequest = fetch(new URL("/api/nexum/skills/example-skill/activate", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionID: session.sessionID, text: "执行 @example-skill" }),
  })
  while ((await permission.list(session.sessionID)).length === 0) await Bun.sleep(1)
  const pending = (await permission.list(session.sessionID))[0]!
  await permission.reply({ sessionID: session.sessionID, requestID: pending.id, decision: "allow_once" })
  const activateResponse = await activateRequest
  const unregisterResponse = await fetch(new URL("/api/nexum/skills/registered-skill", server.url), { method: "DELETE" })
  const removeResponse = await fetch(new URL("/api/nexum/skills/example-skill/source", server.url), { method: "DELETE" })

  expect(listResponse.status).toBe(200)
  expect(listBody.data[0]).toMatchObject({ id: "example-skill", status: "ready", fileCount: 1, sourceKind: "builtin" })
  expect(JSON.stringify(listBody)).not.toContain(root)
  expect(detailResponse.status).toBe(200)
  expect(registerResponse.status).toBe(200)
  expect(validateResponse.status).toBe(200)
  expect(activateResponse.status).toBe(200)
  expect(unregisterResponse.status).toBe(200)
  expect(await unregisterResponse.json()).toMatchObject({ data: { id: "registered-skill", deleted: true } })
  expect(await Bun.file(join(registeredSource, "SKILL.md")).exists()).toBe(true)
  expect(await Bun.file(join(managedRoot, ".nexum", "skills", "registered-skill", "SKILL.md")).exists()).toBe(false)
  expect(removeResponse.status).toBe(200)
  expect(await removeResponse.json()).toMatchObject({ data: { id: "example-skill", deleted: true, sourceDeleted: true } })
  expect(await Bun.file(join(skillRoot, "SKILL.md")).exists()).toBe(true)
  expect(await Bun.file(join(managedRoot, ".nexum", "skills", "example-skill", "SKILL.md")).exists()).toBe(false)
  expect(await activateResponse.json()).toMatchObject({
    data: { skills: [{ id: "example-skill" }] },
  })
})

test("registers multiple Global Skills from one request", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-batch-api-"))
  temporaryDirectories.push(root)
  const first = join(root, "first")
  const second = join(root, "second")
  const managedRoot = join(root, "managed")
  await mkdir(first)
  await mkdir(second)
  await writeFile(join(first, "SKILL.md"), "---\nname: first\ndescription: first\n---\nFirst")
  await writeFile(join(second, "SKILL.md"), "---\nname: second\ndescription: second\n---\nSecond")
  const registry = createNexumSkillRegistry({ skillRoot: managedRoot })
  const server = await startNexumServer({ port: 0, skillRegistry: registry })
  servers.push(server)

  const response = await fetch(new URL("/api/nexum/skills/register", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify([{ name: "first", path: first }, { name: "second", path: second }]),
  })
  const body = (await response.json()) as { data: readonly { id: string }[] }

  expect(response.status).toBe(200)
  expect(body.data.map((item) => item.id)).toEqual(["first", "second"])
  expect(await Bun.file(join(managedRoot, ".nexum", "skills", "first", "SKILL.md")).exists()).toBe(true)
  expect(await Bun.file(join(managedRoot, ".nexum", "skills", "second", "SKILL.md")).exists()).toBe(true)
})

test("uses name as the stable Skill identity during registration", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-name-contract-"))
  temporaryDirectories.push(root)
  const source = join(root, "source")
  await mkdir(source)
  await writeFile(join(source, "SKILL.md"), "---\nname: actual-name\ndescription: identity\n---\n")
  const registry = createNexumSkillRegistry({ skillRoot: join(root, "managed"), filePath: join(root, ".nexum", "skills.json") })
  const server = await startNexumServer({ port: 0, skillRegistry: registry })
  servers.push(server)

  const mismatch = await fetch(new URL("/api/nexum/skills/register", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "requested-name", path: source }),
  })

  expect(mismatch.status).toBe(400)
  expect(await registry.list()).toEqual([])
})

test("copies initial Session Skills into the controlled Session directory", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-session-skill-create-api-"))
  temporaryDirectories.push(root)
  const source = join(root, "source-skill")
  const managedRoot = join(root, "managed")
  await mkdir(source)
  await writeFile(join(source, "SKILL.md"), "---\nname: private-review\ndescription: private review\n---\nReview")
  const permission = createNexumPermissionBroker({ isGoalMode: async () => true })
  const runtime = createEmbeddedRuntime({
    skillRoot: managedRoot,
    permissionBroker: permission,
    persistence: createMemoryPersistence(),
  })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)

  const response = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory: root, sessionSkills: [{ name: "private-review", path: source }] }),
  })
  const body = (await response.json()) as { data: { id: string } }
  const sessionID = body.data.id
  const managedFile = join(managedRoot, ".nexum", "sessions", sessionID, "skills", "private-review", "SKILL.md")
  const skillsResponse = await fetch(new URL(`/api/nexum/session/${sessionID}/skills`, server.url))
  const detailResponse = await fetch(new URL(`/api/nexum/session/${sessionID}/skills/private-review`, server.url))
  const refreshResponse = await fetch(new URL(`/api/nexum/session/${sessionID}/skills/refresh`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "private-review" }),
  })

  expect(response.status).toBe(200)
  expect(await Bun.file(managedFile).exists()).toBe(true)
  expect(await skillsResponse.json()).toMatchObject({ data: [{ skillID: "private-review", skill: { namespace: "session" } }] })
  expect(await detailResponse.json()).toMatchObject({ data: { skillID: "private-review" } })
  expect(await refreshResponse.json()).toMatchObject({ data: [{ id: "private-review" }] })

  const deleted = await fetch(new URL(`/api/nexum/session/${sessionID}`, server.url), { method: "DELETE" })
  expect(deleted.status).toBe(200)
  expect(await Bun.file(managedFile).exists()).toBe(false)
})

test("adds multiple Session Skills in one request", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-session-skill-batch-api-"))
  temporaryDirectories.push(root)
  const first = join(root, "first")
  const second = join(root, "second")
  const managedRoot = join(root, "managed")
  await mkdir(first)
  await mkdir(second)
  await writeFile(join(first, "SKILL.md"), "---\nname: first\ndescription: first\n---\nFirst")
  await writeFile(join(second, "SKILL.md"), "---\nname: second\ndescription: second\n---\nSecond")
  const permission = createNexumPermissionBroker({ isGoalMode: async () => true })
  const runtime = createEmbeddedRuntime({
    builtins: [{ name: "first", path: first }, { name: "second", path: second }],
    skillRoot: managedRoot,
    permissionBroker: permission,
    persistence: createMemoryPersistence(),
  })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)

  const sessionResponse = await fetch(new URL("/api/nexum/session", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ directory: root }),
  })
  const sessionBody = (await sessionResponse.json()) as { data: { id: string } }
  const response = await fetch(new URL(`/api/nexum/session/${sessionBody.data.id}/skills`, server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify([{ name: "first" }, { name: "second" }]),
  })
  const body = (await response.json()) as { data: readonly { skillID: string }[] }

  expect(response.status).toBe(200)
  expect(body.data.map((item) => item.skillID)).toEqual(["first", "second"])
  expect(await Bun.file(join(managedRoot, ".nexum", "sessions", sessionBody.data.id, "skills", "first", "SKILL.md")).exists()).toBe(true)
  expect(await Bun.file(join(managedRoot, ".nexum", "sessions", sessionBody.data.id, "skills", "second", "SKILL.md")).exists()).toBe(true)
})

test("lists, enables, disables and isolates Session Skills", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-session-skill-api-"))
  temporaryDirectories.push(root)
  const skillRoot = join(root, "session-skill")
  await mkdir(skillRoot)
  await writeFile(join(skillRoot, "SKILL.md"), "---\nname: session-skill\ndescription: session\n---\n\n# Session Skill\n")
  const managedRoot = join(root, "managed")
  const registry = createNexumSkillRegistry({
    builtins: [{ name: "session-skill", path: skillRoot }],
    skillRoot: managedRoot,
    filePath: join(root, ".nexum", "skills.json"),
  })
  await registry.refresh()
  const permission = createNexumPermissionBroker()
  const sessions = createNexumSessionService()
  const sessionA = await sessions.create({ directory: root, name: "A" })
  const sessionB = await sessions.create({ directory: root, name: "B" })
  const server = await startNexumServer({ port: 0, sessionService: sessions, skillRegistry: registry, permissionBroker: permission })
  servers.push(server)

  const initial = await fetch(new URL(`/api/nexum/session/${sessionA.sessionID}/skills`, server.url))
  const enableRequest = fetch(new URL(`/api/nexum/session/${sessionA.sessionID}/skills/session-skill`, server.url), { method: "PUT", body: "{}" })
  while ((await permission.list(sessionA.sessionID)).length === 0) await Bun.sleep(1)
  const pending = (await permission.list(sessionA.sessionID))[0]!
  await permission.reply({ sessionID: sessionA.sessionID, requestID: pending.id, decision: "allow_once" })
  const enabled = await enableRequest
  const otherSession = await fetch(new URL(`/api/nexum/session/${sessionB.sessionID}/skills`, server.url))
  const unknown = await fetch(new URL(`/api/nexum/session/${sessionA.sessionID}/skills/missing-skill`, server.url), { method: "PUT", body: "{}" })
  await writeFile(join(managedRoot, ".nexum", "skills", "session-skill", "SKILL.md"), "---\nname: session-skill\n---\n")
  await registry.refresh("session-skill")
  const unavailable = await fetch(new URL(`/api/nexum/session/${sessionA.sessionID}/skills/session-skill`, server.url), { method: "PUT", body: "{}" })
  const disabled = await fetch(new URL(`/api/nexum/session/${sessionA.sessionID}/skills/session-skill`, server.url), { method: "DELETE" })
  const final = await fetch(new URL(`/api/nexum/session/${sessionA.sessionID}/skills`, server.url))

  expect(initial.status).toBe(200)
  expect(await initial.json()).toMatchObject({ data: [] })
  expect(enabled.status).toBe(200)
  expect(await enabled.json()).toMatchObject({ data: { skillID: "session-skill", status: "enabled", skill: { id: "session-skill" } } })
  expect(await otherSession.json()).toMatchObject({ data: [] })
  expect(unknown.status).toBe(404)
  expect(await unknown.json()).toMatchObject({ errorCode: "NEXUM_SKILL_NOT_FOUND" })
  expect(unavailable.status).toBe(409)
  expect(await unavailable.json()).toMatchObject({ errorCode: "NEXUM_SKILL_NOT_READY" })
  expect(disabled.status).toBe(200)
  expect(await disabled.json()).toMatchObject({ data: { skillID: "session-skill", disabled: true } })
  expect(await final.json()).toMatchObject({ data: [] })
})

test("removes a registered Global copy without deleting its source", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-external-api-"))
  temporaryDirectories.push(root)
  const skillRoot = join(root, "external-skill")
  const managedRoot = join(root, "managed")
  await mkdir(skillRoot)
  await writeFile(join(skillRoot, "SKILL.md"), "---\nname: external-skill\ndescription: external\n---\n")
  const registry = createNexumSkillRegistry({ skillRoot: managedRoot, filePath: join(root, ".nexum", "skills.json") })
  const server = await startNexumServer({ port: 0, skillRegistry: registry })
  servers.push(server)

  await fetch(new URL("/api/nexum/skills/register", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "external-skill", path: skillRoot }),
  })
  const removeResponse = await fetch(new URL("/api/nexum/skills/external-skill/source", server.url), { method: "DELETE" })
  const response = await fetch(new URL("/api/nexum/skills/external-skill", server.url), { method: "DELETE" })

  expect(removeResponse.status).toBe(200)
  expect(await removeResponse.json()).toMatchObject({ data: { id: "external-skill", deleted: true, sourceDeleted: true } })
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ data: { id: "external-skill", deleted: true } })
  expect(await Bun.file(join(skillRoot, "SKILL.md")).exists()).toBe(true)
  expect(await Bun.file(join(managedRoot, ".nexum", "skills", "external-skill", "SKILL.md")).exists()).toBe(false)
})

test("deletes Session Skill bindings with a non-SQLite Session", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-session-skill-delete-"))
  temporaryDirectories.push(root)
  const skillRoot = join(root, "deletable-skill")
  await mkdir(skillRoot)
  await writeFile(join(skillRoot, "SKILL.md"), "---\nname: deletable-skill\ndescription: delete\n---\n\n# Delete\n")
  const managedRoot = join(root, "managed")
  const registry = createNexumSkillRegistry({
    builtins: [{ name: "deletable-skill", path: skillRoot }],
    skillRoot: managedRoot,
    filePath: join(root, ".nexum", "skills.json"),
  })
  await registry.refresh()
  const permission = createNexumPermissionBroker()
  const runtime = createEmbeddedRuntime({
    persistence: createMemoryPersistence(),
    skillRegistry: registry,
    permissionBroker: permission,
  })
  const session = await runtime.sessionService.create({ directory: root })
  const server = await startNexumServer({ port: 0, runtime })
  servers.push(server)

  const enableRequest = fetch(new URL(`/api/nexum/session/${session.sessionID}/skills/deletable-skill`, server.url), { method: "PUT", body: "{}" })
  while ((await permission.list(session.sessionID)).length === 0) await Bun.sleep(1)
  const pending = (await permission.list(session.sessionID))[0]!
  await permission.reply({ sessionID: session.sessionID, requestID: pending.id, decision: "allow_once" })
  expect((await enableRequest).status).toBe(200)
  expect(await runtime.persistence.sessionSkillBindingStore.list(session.sessionID)).toHaveLength(1)

  const deleted = await fetch(new URL(`/api/nexum/session/${session.sessionID}`, server.url), { method: "DELETE" })

  expect(deleted.status).toBe(200)
  expect(await runtime.persistence.sessionSkillBindingStore.list(session.sessionID)).toEqual([])
})

test("keeps a built-in registration when source deletion fails", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-delete-failure-api-"))
  temporaryDirectories.push(root)
  const skillRoot = join(root, "failed-delete-skill")
  await mkdir(skillRoot)
  await writeFile(join(skillRoot, "SKILL.md"), "---\nname: failed-delete-skill\ndescription: failure\n---\n")
  const managedRoot = join(root, "managed")
  const localSource = createLocalSkillSource({ skillRoot: managedRoot })
  const failingSource = {
    ...localSource,
    remove: async () => {
      throw new Error("delete failed")
    },
  }
  const registry = createNexumSkillRegistry({
    builtins: [{ name: "failed-delete-skill", path: skillRoot }],
    skillRoot: managedRoot,
    filePath: join(root, ".nexum", "skills.json"),
    source: failingSource,
  })
  const server = await startNexumServer({ port: 0, skillRegistry: registry })
  servers.push(server)

  const response = await fetch(new URL("/api/nexum/skills/failed-delete-skill/source", server.url), { method: "DELETE" })
  const listResponse = await fetch(new URL("/api/nexum/skills", server.url))

  expect(response.status).toBe(500)
  expect(await response.json()).toMatchObject({ errorCode: "NEXUM_SKILL_SOURCE_DELETE_FAILED" })
  expect(await listResponse.json()).toMatchObject({ data: [{ id: "failed-delete-skill", sourceKind: "builtin" }] })
})

test("deletes an already-missing built-in source through the HTTP route", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-missing-api-"))
  temporaryDirectories.push(root)
  const skillRoot = join(root, "missing-delete-skill")
  const managedRoot = join(root, "managed")
  await mkdir(skillRoot)
  await writeFile(join(skillRoot, "SKILL.md"), "---\nname: missing-delete-skill\ndescription: missing\n---\n")
  const registry = createNexumSkillRegistry({
    builtins: [{ name: "missing-delete-skill", path: skillRoot }],
    skillRoot: managedRoot,
    filePath: join(root, ".nexum", "skills.json"),
  })
  const server = await startNexumServer({ port: 0, skillRegistry: registry })
  servers.push(server)

  await registry.refresh()
  await rm(join(managedRoot, ".nexum", "skills", "missing-delete-skill"), { recursive: true })
  const response = await fetch(new URL("/api/nexum/skills/missing-delete-skill/source", server.url), { method: "DELETE" })
  const listResponse = await fetch(new URL("/api/nexum/skills", server.url))

  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ data: { id: "missing-delete-skill", deleted: true, sourceDeleted: true } })
  expect(await listResponse.json()).toMatchObject({ data: [] })
})

test("revalidates the registered source before returning validation status", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-validate-"))
  temporaryDirectories.push(root)
  const skillRoot = join(root, "mutable-skill")
  const managedRoot = join(root, "managed")
  await mkdir(skillRoot)
  const skillFile = join(skillRoot, "SKILL.md")
  await writeFile(skillFile, "---\nname: mutable-skill\ndescription: valid\n---\n")
  const registry = createNexumSkillRegistry({ skillRoot: managedRoot, filePath: join(root, ".nexum", "skills.json") })
  const server = await startNexumServer({ port: 0, skillRegistry: registry })
  servers.push(server)

  const registerResponse = await fetch(new URL("/api/nexum/skills/register", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "mutable-skill", path: skillRoot }),
  })
  expect(registerResponse.status).toBe(200)

  await writeFile(join(managedRoot, ".nexum", "skills", "mutable-skill", "SKILL.md"), "---\nname: mutable-skill\n---\n")
  const validateResponse = await fetch(new URL("/api/nexum/skills/validate", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "mutable-skill" }),
  })
  const body = (await validateResponse.json()) as { data: { valid: boolean; data: Array<Record<string, unknown>> } }

  expect(body.data.valid).toBe(false)
  expect(body.data.data[0]).toMatchObject({ id: "mutable-skill", status: "invalid" })
})

test("publishes a safe Skill registry event to the Session stream", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-event-"))
  temporaryDirectories.push(root)
  const skillRoot = join(root, "event-skill")
  const managedRoot = join(root, "managed")
  await mkdir(skillRoot)
  await writeFile(skillRoot + "/SKILL.md", "---\nname: event-skill\ndescription: event test\n---\n")
  const registry = createNexumSkillRegistry({ skillRoot: managedRoot, filePath: join(root, ".nexum", "skills.json") })
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory: root })
  const eventHub = createNexumEventHub()
  const server = await startNexumServer({ port: 0, sessionService: sessions, eventHub, skillRegistry: registry })
  servers.push(server)

  const eventsResponse = await fetch(new URL(`/api/nexum/session/${session.sessionID}/events`, server.url))
  const reader = eventsResponse.body?.getReader()
  if (!reader) throw new Error("SSE 响应缺少可读流")
  await reader.read()
  const nextEvent = readSsePayload(reader)
  const response = await fetch(new URL("/api/nexum/skills/register", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "event-skill", path: skillRoot }),
  })
  const event = await Promise.race([nextEvent, Bun.sleep(50).then(() => undefined)])

  await reader.cancel()
  await nextEvent.catch(() => undefined)
  expect(response.status).toBe(200)
  expect(event).toMatchObject({
    type: "skill.updated",
    sessionID: session.sessionID,
    data: { change: "registered", skillID: "event-skill", status: "ready" },
  })
  expect(JSON.stringify(event)).not.toContain(skillRoot)
})

async function readSsePayload(
  reader: Pick<ReadableStreamDefaultReader<Uint8Array>, "read">,
): Promise<Record<string, unknown>> {
  const decoder = new TextDecoder()
  let buffer = ""
  while (true) {
    const chunk = await reader.read()
    if (chunk.done) throw new Error("SSE 流提前关闭")
    buffer += decoder.decode(chunk.value, { stream: true })
    const frameEnd = buffer.indexOf("\n\n")
    if (frameEnd === -1) continue
    const frame = buffer.slice(0, frameEnd)
    buffer = buffer.slice(frameEnd + 2)
    const dataLine = frame.split("\n").find((line) => line.startsWith("data: "))
    if (!dataLine) continue
    return JSON.parse(dataLine.slice("data: ".length)) as Record<string, unknown>
  }
}

test("publishes refresh, validation, and unregister Skill events in order", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-skill-event-sequence-"))
  temporaryDirectories.push(root)
  const skillRoot = join(root, "event-sequence-skill")
  await mkdir(skillRoot)
  const skillFile = join(skillRoot, "SKILL.md")
  await writeFile(skillFile, "---\nname: event-sequence-skill\ndescription: event test\n---\n")
  const registry = createNexumSkillRegistry({ skillRoot: join(root, "managed"), filePath: join(root, ".nexum", "skills.json") })
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory: root })
  const eventHub = createNexumEventHub()
  const server = await startNexumServer({ port: 0, sessionService: sessions, eventHub, skillRegistry: registry })
  servers.push(server)

  const stream = eventHub.subscribe(session.sessionID)[Symbol.asyncIterator]()
  const next = () => stream.next()
  await fetch(new URL("/api/nexum/skills/register", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "event-sequence-skill", path: skillRoot }),
  })
  await writeFile(skillFile, "---\nname: event-sequence-skill\ndescription: changed\n---\n")
  await fetch(new URL("/api/nexum/skills/refresh", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "event-sequence-skill" }),
  })
  await fetch(new URL("/api/nexum/skills/validate", server.url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "event-sequence-skill" }),
  })
  await fetch(new URL("/api/nexum/skills/event-sequence-skill", server.url), { method: "DELETE" })

  const events = [(await next()).value, (await next()).value, (await next()).value, (await next()).value]
  await stream.return?.()

  expect(events).toMatchObject([
    {
      type: "skill.updated",
      sequence: 1,
      data: { change: "registered", skillID: "event-sequence-skill", status: "ready" },
    },
    {
      type: "skill.updated",
      sequence: 2,
      data: { change: "refreshed", skillID: "event-sequence-skill", status: "ready" },
    },
    {
      type: "skill.updated",
      sequence: 3,
      data: { change: "validated", skillID: "event-sequence-skill", status: "ready" },
    },
    { type: "skill.updated", sequence: 4, data: { change: "unregistered", skillID: "event-sequence-skill" } },
  ])
  expect(JSON.stringify(events)).not.toContain(root)
})

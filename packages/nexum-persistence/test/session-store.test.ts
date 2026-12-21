import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createFileSessionStore, createInMemorySessionStore } from "../src/session-store.ts"

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("restores sessions after a new file store is created", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-session-store-"))
  temporaryDirectories.push(root)
  const filePath = join(root, "sessions.json")
  const first = createFileSessionStore({ filePath })
  const record = {
    sessionID: "session_001",
    name: "project",
    directory: "/workspace/project",
    status: "idle" as const,
    mode: "build" as const,
    sessionPrompt: "文件恢复提示词",
    createdAt: "2026-11-21T00:00:00.000Z",
    updatedAt: "2026-11-21T00:00:00.000Z",
  }

  await first.save(record)

  const second = createFileSessionStore({ filePath })
  await expect(second.get(record.sessionID)).resolves.toEqual(record)
})

test("migrates legacy records without names or timestamps", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-session-store-"))
  temporaryDirectories.push(root)
  const filePath = join(root, "sessions.json")
  await Bun.write(
    filePath,
    JSON.stringify({
      version: 0,
      sessions: [{ sessionID: "legacy", directory: "/tmp/demo", status: "running" }],
    }),
  )

  const session = await createFileSessionStore({ filePath }).get("legacy")

  expect(session).toMatchObject({
    sessionID: "legacy",
    name: "demo",
    directory: "/tmp/demo",
    status: "idle",
    mode: "build",
  })
  expect(session?.createdAt).toBeString()
  expect(session?.updatedAt).toBeString()
  expect(session?.sessionPrompt).toBeUndefined()
})

test("persists an explicit plan mode in the file store", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-session-store-plan-"))
  temporaryDirectories.push(root)
  const filePath = join(root, "sessions.json")
  const store = createFileSessionStore({ filePath })
  const record = {
    sessionID: "session_plan",
    name: "plan",
    directory: "/workspace/plan",
    status: "idle" as const,
    mode: "plan" as const,
    createdAt: "2026-11-21T00:00:00.000Z",
    updatedAt: "2026-11-21T00:00:00.000Z",
  }

  await store.save(record)

  await expect(store.get(record.sessionID)).resolves.toEqual(record)
})

test("preserves goal mode when reopening a file store", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-session-store-goal-mode-"))
  temporaryDirectories.push(root)
  const filePath = join(root, "sessions.json")
  const store = createFileSessionStore({ filePath })
  const record = {
    sessionID: "session_goal_mode",
    name: "goal",
    directory: "/workspace/goal",
    status: "idle" as const,
    mode: "build" as const,
    goalMode: true,
    createdAt: "2026-11-21T00:00:00.000Z",
    updatedAt: "2026-11-21T00:00:00.000Z",
  }

  await store.save(record)

  const reopened = createFileSessionStore({ filePath })
  await expect(reopened.get(record.sessionID)).resolves.toMatchObject({ goalMode: true })
})

test("rejects corrupt session files without replacing them", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-session-store-"))
  temporaryDirectories.push(root)
  const filePath = join(root, "sessions.json")
  await Bun.write(filePath, "not-json")

  await expect(createFileSessionStore({ filePath }).list()).rejects.toThrow()
  expect(await Bun.file(filePath).text()).toBe("not-json")
})

test("serializes concurrent saves without losing sessions", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-session-store-"))
  temporaryDirectories.push(root)
  const store = createFileSessionStore({ filePath: join(root, "sessions.json") })
  const sessions = ["session_a", "session_b"].map((sessionID) => ({
    sessionID,
    name: sessionID,
    directory: `/workspace/${sessionID}`,
    status: "idle" as const,
    createdAt: "2026-11-21T00:00:00.000Z",
    updatedAt: "2026-11-21T00:00:00.000Z",
  }))

  await Promise.all(sessions.map((session) => store.save(session)))

  expect(await store.list()).toHaveLength(2)
})

test("does not restore a deleted session in a fresh file store", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexum-session-store-delete-"))
  temporaryDirectories.push(root)
  const filePath = join(root, "sessions.json")
  const store = createFileSessionStore({ filePath })
  const sessions = ["session_delete", "session_keep"].map((sessionID) => ({
    sessionID,
    name: sessionID,
    directory: `/workspace/${sessionID}`,
    status: "completed" as const,
    mode: "build" as const,
    createdAt: "2026-11-21T00:00:00.000Z",
    updatedAt: "2026-11-21T00:00:00.000Z",
  }))

  await Promise.all(sessions.map((session) => store.save(session)))
  await store.delete("session_delete")
  await store.delete("missing")

  const reopened = createFileSessionStore({ filePath })
  expect(await reopened.get("session_delete")).toBeUndefined()
  expect(await reopened.get("session_keep")).toEqual(sessions[1])
})

test("round-trips dual model bindings and migrates the legacy LLM snapshot", async () => {
  const llm = {
    modelID: "llm-model",
    kind: "llm" as const,
    capabilities: ["text", "streaming"] as const,
    configDigest: "sha256:llm",
  }
  const multimodal = {
    modelID: "vision-model",
    kind: "multimodal" as const,
    inputModalities: ["text", "image"] as const,
    capabilities: ["text", "vision", "streaming"] as const,
    configDigest: "sha256:vision",
  }
  const record = {
    sessionID: "session_models",
    name: "models",
    directory: "/workspace/models",
    status: "idle" as const,
    modelBindings: { llm, multimodal },
    createdAt: "2026-11-21T00:00:00.000Z",
    updatedAt: "2026-11-21T00:00:00.000Z",
  }
  const memory = createInMemorySessionStore()
  await memory.save(record)
  expect(await memory.get(record.sessionID)).toMatchObject({ modelBindings: record.modelBindings, modelSnapshot: llm })

  const root = await mkdtemp(join(tmpdir(), "nexum-session-model-store-"))
  temporaryDirectories.push(root)
  const filePath = join(root, "sessions.json")
  const file = createFileSessionStore({ filePath })
  await file.save(record)
  const reopened = createFileSessionStore({ filePath })
  expect(await reopened.get(record.sessionID)).toMatchObject({ modelBindings: record.modelBindings, modelSnapshot: llm })

  await Bun.write(filePath, JSON.stringify({ version: 0, sessions: [{ ...record, modelBindings: undefined, modelSnapshot: llm }] }))
  const migrated = await createFileSessionStore({ filePath }).get(record.sessionID)
  expect(migrated).toMatchObject({ modelBindings: { llm }, modelSnapshot: llm })
  expect(migrated?.modelBindings?.multimodal).toBeUndefined()
})

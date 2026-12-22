import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm, stat } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { Database } from "bun:sqlite"
import { loadNexumDefaultRolePrompt } from "@nexum/core"
import { createSqlitePersistence, createSqliteSessionStore, NexumSqlitePersistenceError } from "../src/index.ts"

const directories: string[] = []

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("loads the external default role prompt", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-role-prompt-"))
  directories.push(directory)
  const persistence = await createSqlitePersistence({ databasePath: join(directory, "runtime.db") })

  expect(await persistence.rolePrompt.get()).toMatchObject({ prompt: await loadNexumDefaultRolePrompt(), source: "default" })
  await persistence.rolePrompt.update("SQLite 自定义提示词")
  expect(await persistence.rolePrompt.reset()).toMatchObject({ prompt: await loadNexumDefaultRolePrompt(), source: "default" })
  persistence.close()
})

test("persists runtime records across database reopen", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-"))
  directories.push(directory)
  const databasePath = join(directory, "runtime.db")
  const first = await createSqlitePersistence({ databasePath })
  const session = {
    sessionID: "ses_sqlite",
    name: "SQLite",
    directory,
    status: "idle" as const,
    mode: "plan" as const,
    sessionPrompt: "SQLite 提示词",
    modelBindings: {
      llm: {
        modelID: "sqlite-llm",
        kind: "llm" as const,
        capabilities: ["text", "streaming"] as const,
        configDigest: "sha256:sqlite-llm",
      },
      multimodal: {
        modelID: "sqlite-vision",
        kind: "multimodal" as const,
        inputModalities: ["text", "image"] as const,
        capabilities: ["text", "vision", "streaming"] as const,
        configDigest: "sha256:sqlite-vision",
      },
    },
    modelSnapshot: {
      modelID: "sqlite-llm",
      kind: "llm" as const,
      capabilities: ["text", "streaming"] as const,
      configDigest: "sha256:sqlite-llm",
    },
    promptProfile: {
      version: "1" as const,
      locale: "en-US" as const,
      displayName: "English",
      outputLanguage: "English",
      reasoningLanguage: "English",
      systemPrompt: "[Language Policy]",
    },
    createdAt: "2026-11-25T00:00:00.000Z",
    updatedAt: "2026-11-25T00:00:00.000Z",
  }

  await first.sessionStore.save(session)
  await first.messageStore.save(session.sessionID, [{ role: "user", content: "hello" }])
  await first.sessionToolBindingStore.replace(session.sessionID, [{
    sessionID: session.sessionID,
    skillID: "skill",
    providerID: "provider",
    names: ["tool"],
    skillDigest: "digest",
    revision: 1,
    status: "active",
    updatedAt: "2026-11-25T00:00:00.000Z",
  }])
  await first.sessionSkillBindingStore.replace(session.sessionID, [{
    sessionID: session.sessionID,
    skillID: "skill",
    skillDigest: "digest",
    status: "enabled",
    updatedAt: "2026-11-25T00:00:00.000Z",
  }])
  await first.executionStore.claim({
    executionID: "exec_sqlite",
    sessionID: session.sessionID,
    mode: "prompt",
    maxAttempts: 3,
    taskStartedAt: "2026-01-01T00:00:00.000Z",
  })
  await first.modelConfig.update({ baseUrl: "https://model.example.test/v1", model: "demo", credential: "secret" })
  await first.rolePrompt.update("回答中文")
  await first.permissionPolicyStore.add({ action: "read", resource: "src", effect: "allow" })
  await first.memory.upsert({ id: "m1", namespace: "project", content: "persistent" })
  await first.eventHub.publish({ eventID: "evt_1", type: "session.created", sessionID: session.sessionID, sequence: 1 })
  first.close()

  const second = await createSqlitePersistence({ databasePath })
  expect(await second.sessionStore.get(session.sessionID)).toEqual(session)
  expect(await second.localeStore.get()).toBe("zh-CN")
  await second.localeStore.set("ja-JP")
  expect(await second.messageStore.load(session.sessionID)).toEqual([{ role: "user", content: "hello" }])
  expect(await second.sessionToolBindingStore.list(session.sessionID)).toMatchObject([{ skillID: "skill", names: ["tool"] }])
  expect(await second.sessionSkillBindingStore.list(session.sessionID)).toMatchObject([{ skillID: "skill", status: "enabled" }])
  expect(await second.executionStore.get("exec_sqlite")).toMatchObject({
    status: "running",
    attempt: 1,
    recoverable: true,
    taskStartedAt: "2026-01-01T00:00:00.000Z",
  })
  const settled = await second.executionStore.settle("exec_sqlite", "completed")
  expect(await second.executionStore.settle("exec_sqlite", "failed", "timeout")).toEqual(settled)
  expect(await second.modelConfig.get()).toEqual({
    adapterID: "default",
    presetID: "default",
    protocol: "chat-completions",
    modelType: "text-generation",
    inputModalities: ["text"],
    outputModalities: ["text"],
    capabilities: ["text", "streaming", "tool_calling"],
    baseUrl: "https://model.example.test/v1",
    model: "demo",
    credentialConfigured: true,
  })
  expect(await second.modelConfig.resolveCredential()).toBe("secret")
  expect(await second.modelConfig.list()).toEqual([{
    id: "default",
    kind: "llm",
    adapterID: "default",
    presetID: "default",
    modelType: "text-generation",
    inputModalities: ["text"],
    outputModalities: ["text"],
    capabilities: ["text", "streaming", "tool_calling"],
    protocol: "chat-completions",
    baseUrl: "https://model.example.test/v1",
    model: "demo",
    credentialConfigured: true,
  }])
  const configPayload = databasePayload(second.databasePath)
  expect(configPayload).toMatchObject({ version: 2, defaultModelID: "default" })
  expect(await second.rolePrompt.get()).toMatchObject({ prompt: "回答中文", source: "custom" })
  expect(await second.permissionPolicyStore.list()).toHaveLength(1)
  expect(await second.memory.search({ text: "persistent" })).toHaveLength(1)
  expect(second.eventHub.lastSequence(session.sessionID)).toBe(1)
  const iterator = second.eventHub.subscribe(session.sessionID, { afterSequence: 0 })[Symbol.asyncIterator]()
  await expect(iterator.next()).resolves.toMatchObject({ value: { eventID: "evt_1" }, done: false })
  await iterator.return?.()
  second.close()
})

test("persists workspace lifecycle aggregates across database reopen", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-workspace-"))
  directories.push(directory)
  const databasePath = join(directory, "runtime.db")
  const first = await createSqlitePersistence({ databasePath })

  const workItem = await first.workspaceLifecycle!.workItems.create({ kind: "todo", title: "SQLite 持久化 Todo" })
  const mission = await first.workspaceLifecycle!.missions.create({ workItemID: workItem.workItemID, objective: workItem.title })
  const attempt = await first.workspaceLifecycle!.attempts.create({ missionID: mission.missionID })
  const workspace = await first.workspaceLifecycle!.workspaces.create({
    backend: "git",
    path: join(directory, "workspace"),
    workItemID: workItem.workItemID,
    missionID: mission.missionID,
    attemptID: attempt.attemptID,
    branch: "nexum/todo",
  })
  first.close()

  const reopened = await createSqlitePersistence({ databasePath })

  expect(await reopened.workspaceLifecycle!.snapshot()).toEqual({
    workItems: [workItem],
    missions: [mission],
    attempts: [attempt],
    workspaces: [workspace],
  })
  reopened.close()
})

test("keeps recovery waiting non-terminal and serializes duplicate settles across connections", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-execution-timing-"))
  directories.push(directory)
  const databasePath = join(directory, "runtime.db")
  const first = await createSqlitePersistence({ databasePath })
  await first.executionStore.claim({
    executionID: "exec_sqlite_recovery",
    sessionID: "session_sqlite_recovery",
    mode: "prompt",
    maxAttempts: 3,
    taskStartedAt: "2026-01-01T00:00:00.000Z",
  })

  const waiting = await first.executionStore.settle("exec_sqlite_recovery", "recovery_waiting", "not_continuable")
  expect(waiting).toMatchObject({ status: "recovery_waiting", taskStartedAt: "2026-01-01T00:00:00.000Z" })
  expect(waiting).not.toHaveProperty("taskCompletedAt")
  expect(waiting).not.toHaveProperty("taskElapsedMs")
  const recovered = await first.executionStore.claim({ executionID: "exec_sqlite_recovery", sessionID: "session_sqlite_recovery", mode: "recovery", maxAttempts: 3 })
  expect(recovered).toMatchObject({ status: "running", taskStartedAt: "2026-01-01T00:00:00.000Z" })
  expect(recovered).not.toHaveProperty("taskCompletedAt")
  expect(recovered).not.toHaveProperty("taskElapsedMs")
  const exhausted = await first.executionStore.settle("exec_sqlite_recovery", "recovery_exhausted", "attempt_limit")
  expect(exhausted).toMatchObject({ status: "recovery_exhausted", taskCompletedAt: expect.any(String), taskElapsedMs: expect.any(Number) })

  await first.executionStore.claim({
    executionID: "exec_sqlite_concurrent",
    sessionID: "session_sqlite_recovery",
    mode: "prompt",
    maxAttempts: 3,
    taskStartedAt: "2026-01-01T00:00:00.000Z",
  })
  const second = await createSqlitePersistence({ databasePath })
  const [completed, duplicate] = await Promise.all([
    first.executionStore.settle("exec_sqlite_concurrent", "completed"),
    second.executionStore.settle("exec_sqlite_concurrent", "failed", "timeout"),
  ])
  expect(completed).toEqual(duplicate)
  expect(await second.executionStore.get("exec_sqlite_concurrent")).toEqual(completed)
  first.close()
  second.close()
})

test("reads legacy SQLite sessions without a session prompt", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-legacy-session-"))
  directories.push(directory)
  const databasePath = join(directory, "runtime.db")
  const initial = await createSqlitePersistence({ databasePath })
  initial.close()

  const database = new Database(databasePath)
  database.query("INSERT INTO nexum_record (namespace, record_key, payload) VALUES ('session', $key, $payload)").run({
    $key: "legacy-session",
    $payload: JSON.stringify({
      sessionID: "legacy-session",
      name: "Legacy",
      directory,
      status: "idle",
      createdAt: "2026-11-25T00:00:00.000Z",
      updatedAt: "2026-11-25T00:00:00.000Z",
    }),
  })
  database.close()

  const persistence = await createSqlitePersistence({ databasePath })
  await expect(persistence.sessionStore.get("legacy-session")).resolves.toMatchObject({
    sessionID: "legacy-session",
    mode: "build",
  })
  expect((await persistence.sessionStore.get("legacy-session"))?.sessionPrompt).toBeUndefined()
  persistence.close()
})

test("stores multiple SQLite models in the active v2 registry payload", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-models-"))
  directories.push(directory)
  const persistence = await createSqlitePersistence({ databasePath: join(directory, "runtime.db") })

  await persistence.modelConfig.upsert({
    id: "vision",
    kind: "multimodal",
    capabilities: ["text", "vision"],
    baseUrl: "https://vision.example.test/v1",
    model: "vision-model",
    credential: "vision-secret",
  })
  await persistence.modelConfig.upsert({
    id: "coding",
    kind: "llm",
    capabilities: ["text", "tool_calling"],
    baseUrl: "https://coding.example.test/v1",
    model: "coding-model",
    credentialRef: "CODING_API_KEY",
  })
  await persistence.modelConfig.setDefault("coding")

  expect(await persistence.modelConfig.get()).toMatchObject({ model: "coding-model" })
  expect(await persistence.modelConfig.resolveCredential("vision")).toBe("vision-secret")
  expect((await persistence.modelConfig.list()).map((model) => model.id)).toEqual(["vision", "coding"])
  expect(databasePayload(persistence.databasePath)).toMatchObject({ version: 2, defaultModelID: "coding" })
  persistence.close()
})

test("reads the legacy SQLite active record before writing v2", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-legacy-model-"))
  directories.push(directory)
  const databasePath = join(directory, "runtime.db")
  const initial = await createSqlitePersistence({ databasePath })
  initial.close()

  const database = new Database(databasePath)
  database.query("INSERT INTO nexum_record (namespace, record_key, payload) VALUES ('model-config', 'active', $payload)").run({
    $payload: JSON.stringify({
      safe: { baseUrl: "https://legacy.example.test/v1", model: "legacy-model", credentialConfigured: true },
      credential: "legacy-secret",
    }),
  })
  database.close()

  const persistence = await createSqlitePersistence({ databasePath })
  expect(await persistence.modelConfig.get()).toEqual({
    adapterID: "default",
    presetID: "default",
    protocol: "chat-completions",
    modelType: "text-generation",
    inputModalities: ["text"],
    outputModalities: ["text"],
    capabilities: ["text", "streaming", "tool_calling"],
    baseUrl: "https://legacy.example.test/v1",
    model: "legacy-model",
    credentialConfigured: true,
  })
  expect(await persistence.modelConfig.resolveCredential()).toBe("legacy-secret")
  await persistence.modelConfig.update({
    baseUrl: "https://next.example.test/v1",
    model: "next-model",
    credential: "next-secret",
  })
  expect(databasePayload(databasePath)).toMatchObject({ version: 2, defaultModelID: "default" })
  persistence.close()
})

test("keeps credential reads separate from safe model configuration", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-secret-"))
  directories.push(directory)
  const persistence = await createSqlitePersistence({ databasePath: join(directory, "runtime.db") })
  await persistence.mcpCredentialStore.save({ serverID: "server", accessToken: "secret-token" })
  expect(await persistence.mcpCredentialStore.get("server")).toEqual({ serverID: "server", accessToken: "secret-token" })
  expect(await persistence.modelConfig.get()).toBeUndefined()
  persistence.close()
})

test("round trips SQLite adapter metadata and keeps preset overrides stable", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-model-metadata-"))
  directories.push(directory)
  const persistence = await createSqlitePersistence({ databasePath: join(directory, "runtime.db") })

  await persistence.modelConfig.update({
    adapterID: "custom-adapter",
    presetID: "builtin-preset",
    kind: "multimodal",
    modelType: "multimodal-generation",
    inputModalities: ["text", "image"],
    outputModalities: ["text"],
    capabilities: ["text", "vision"],
    baseUrl: "https://custom.example.test/v1",
    model: "custom-model",
    credential: "sqlite-secret",
  })

  expect(await persistence.modelConfig.get()).toEqual({
    adapterID: "custom-adapter",
    presetID: "builtin-preset",
    protocol: "chat-completions",
    modelType: "multimodal-generation",
    inputModalities: ["text", "image"],
    outputModalities: ["text"],
    capabilities: ["text", "vision"],
    baseUrl: "https://custom.example.test/v1",
    model: "custom-model",
    credentialConfigured: true,
  })
  expect(JSON.stringify(await persistence.modelConfig.get())).not.toContain("sqlite-secret")
  expect(await persistence.modelConfig.resolveCredential()).toBe("sqlite-secret")
  persistence.close()
})

function databasePayload(databasePath: string): Record<string, unknown> {
  const database = new Database(databasePath)
  const row = database.query("SELECT payload FROM nexum_record WHERE namespace = 'model-config' AND record_key = 'active'").get() as { payload: string }
  database.close()
  return JSON.parse(row.payload) as Record<string, unknown>
}

test("serializes independent SQLite writes without losing records", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-concurrency-"))
  directories.push(directory)
  const persistence = await createSqlitePersistence({ databasePath: join(directory, "runtime.db") })
  await Promise.all(Array.from({ length: 20 }, (_, index) => persistence.sessionStore.save({
    sessionID: `ses_${index}`,
    name: `Session ${index}`,
    directory,
    status: "idle",
    createdAt: `2026-11-25T00:00:${String(index).padStart(2, "0")}.000Z`,
    updatedAt: `2026-11-25T00:00:${String(index).padStart(2, "0")}.000Z`,
  })))
  expect(await persistence.sessionStore.list()).toHaveLength(20)
  persistence.close()
})

test("keeps the SQLite directory and database private", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-permissions-"))
  directories.push(directory)
  const dataDirectory = join(directory, "private")
  const databasePath = join(dataDirectory, "runtime.db")
  const persistence = await createSqlitePersistence({ databasePath })

  expect((await stat(dataDirectory)).mode & 0o777).toBe(0o700)
  expect((await stat(databasePath)).mode & 0o777).toBe(0o600)
  persistence.close()
})

test("rejects a database schema newer than the adapter", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-schema-"))
  directories.push(directory)
  const databasePath = join(directory, "runtime.db")
  const database = new Database(databasePath)
  database.run("PRAGMA user_version = 999")
  database.close()

  await expect(createSqlitePersistence({ databasePath })).rejects.toMatchObject({
    code: "schema_unsupported",
    name: "NexumSqlitePersistenceError",
  } satisfies Partial<NexumSqlitePersistenceError>)
})

test("rejects an oversized SQLite namespace instead of returning partial records", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-record-limit-"))
  directories.push(directory)
  const databasePath = join(directory, "runtime.db")
  const database = new Database(databasePath)
  database.run("CREATE TABLE nexum_record (namespace TEXT NOT NULL, record_key TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (namespace, record_key))")
  const insert = database.query("INSERT INTO nexum_record (namespace, record_key, payload) VALUES ($namespace, $key, $payload)")
  for (let index = 0; index <= 10_000; index += 1) {
    insert.run({ $namespace: "session", $key: `session_${index}`, $payload: JSON.stringify({ sessionID: `session_${index}` }) })
  }

  await expect(createSqliteSessionStore(database).list()).rejects.toMatchObject({
    code: "record_limit",
    name: "NexumSqlitePersistenceError",
  } satisfies Partial<NexumSqlitePersistenceError>)
  database.close()
})

test("deletes a SQLite Session and related records atomically", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-sqlite-delete-"))
  directories.push(directory)
  const persistence = await createSqlitePersistence({ databasePath: join(directory, "runtime.db") })
  const session = {
    sessionID: "ses_delete",
    name: "Delete",
    directory,
    status: "idle" as const,
    createdAt: "2026-11-25T00:00:00.000Z",
    updatedAt: "2026-11-25T00:00:00.000Z",
  }

  await persistence.sessionStore.save(session)
  await persistence.messageStore.save(session.sessionID, [{ role: "user", content: "hello" }])
  await persistence.sessionToolBindingStore.replace(session.sessionID, [{
    sessionID: session.sessionID,
    skillID: "skill",
    providerID: "provider",
    names: ["tool"],
    skillDigest: "digest",
    revision: 1,
    status: "active",
    updatedAt: "2026-11-25T00:00:00.000Z",
  }])
  await persistence.sessionSkillBindingStore.replace(session.sessionID, [{
    sessionID: session.sessionID,
    skillID: "skill",
    skillDigest: "digest",
    status: "enabled",
    updatedAt: "2026-11-25T00:00:00.000Z",
  }])
  await persistence.executionStore.claim({ executionID: "exec_delete", sessionID: session.sessionID, mode: "prompt", maxAttempts: 3 })
  await persistence.interactionStore.save({
    kind: "permission",
    requestID: "permission_delete",
    sessionID: session.sessionID,
    action: "shell",
    resource: "read",
    status: "pending",
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  })
  const workItem = await persistence.workspaceLifecycle!.workItems.create({ kind: "todo", title: "Delete workspace" })
  const mission = await persistence.workspaceLifecycle!.missions.create({ workItemID: workItem.workItemID, objective: workItem.title })
  const attempt = await persistence.workspaceLifecycle!.attempts.create({ missionID: mission.missionID, sessionID: session.sessionID })
  await persistence.workspaceLifecycle!.workspaces.create({
    backend: "git",
    path: join(directory, "workspace"),
    workItemID: workItem.workItemID,
    missionID: mission.missionID,
    attemptID: attempt.attemptID,
    sessionID: session.sessionID,
  })
  await persistence.eventHub.publish({ sessionID: session.sessionID, sequence: 1, type: "session.created" })

  await persistence.atomicDelete?.(session.sessionID)

  expect(await persistence.sessionStore.get(session.sessionID)).toBeUndefined()
  expect(await persistence.messageStore.load(session.sessionID)).toEqual([])
  expect(await persistence.sessionToolBindingStore.list(session.sessionID)).toEqual([])
  expect(await persistence.sessionSkillBindingStore.list(session.sessionID)).toEqual([])
  expect(await persistence.executionStore.get("exec_delete")).toBeUndefined()
  expect(await persistence.interactionStore.get("permission_delete")).toBeUndefined()
  expect((await persistence.workspaceLifecycle!.snapshot()).attempts).toEqual([])
  expect((await persistence.workspaceLifecycle!.snapshot()).workspaces).toEqual([])
  expect(persistence.eventHub.lastSequence(session.sessionID)).toBe(0)
  persistence.close()
})

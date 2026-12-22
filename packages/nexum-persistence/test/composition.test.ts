import { afterEach, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { createFilePersistence, createMemoryPersistence } from "../src/composition.ts"
import { createFileLocaleStore } from "../src/locale-store.ts"

const directories: string[] = []

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

test("creates isolated in-memory persistence compositions with every runtime store", async () => {
  const first = createMemoryPersistence()
  const second = createMemoryPersistence()

  await first.modelConfig.update({ baseUrl: "https://model.example/v1", model: "reasoning-model", credential: "secret" })

  expect(await second.modelConfig.get()).toBeUndefined()
  expect(first.sessionStore).toBeDefined()
  expect(first.messageStore).toBeDefined()
  expect(first.interactionStore).toBeDefined()
  expect(first.rolePrompt).toBeDefined()
  expect(first.eventHub).toBeDefined()
  expect(first.permissionPolicyStore).toBeDefined()
  expect(first.memory).toBeDefined()
  expect(first.skillRegistrationStore).toBeDefined()
  expect(first.sessionToolBindingStore).toBeDefined()
  expect(first.localeStore).toBeDefined()
  expect(first.mcpConfigStore).toBeDefined()
  expect(first.mcpCredentialStore).toBeDefined()
})

test("stores Skill metadata by namespace without exposing the managed path", async () => {
  const { createInMemorySkillMetadataStore } = await import("../src/skill-metadata-store.ts")
  const store = createInMemorySkillMetadataStore()
  await store.upsert({
    id: "review",
    name: "review",
    description: "Review code",
    path: "/private/skills/sessions/session-a/review",
    namespace: "session",
    sessionID: "session-a",
    sourceKind: "registered",
    digest: "digest-a",
    fileCount: 1,
    files: ["SKILL.md"],
    status: "ready",
    diagnostics: [],
    registeredAt: "2026-12-12T00:00:00.000Z",
    updatedAt: "2026-12-12T00:00:00.000Z",
  })

  expect(await store.list({ namespace: "session", sessionID: "session-a" })).toMatchObject([{ id: "review", sessionID: "session-a" }])
  expect(await store.list({ namespace: "session", sessionID: "session-b" })).toEqual([])
  expect((await store.list({ namespace: "session", sessionID: "session-a" }))[0]?.path).toBe("/private/skills/sessions/session-a/review")
})

test("restores file persistence composition from one data directory", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-persistence-composition-"))
  directories.push(directory)

  const first = createFilePersistence({ dataDirectory: directory })
  await first.modelConfig.update({ baseUrl: "https://model.example/v1", model: "model", credential: "secret" })
  await first.rolePrompt.update("使用中文回答。")
  await first.localeStore.set("ja-JP")
  await first.sessionToolBindingStore.replace("session-file", [{
    sessionID: "session-file",
    skillID: "skill",
    providerID: "provider",
    names: ["tool"],
    skillDigest: "digest",
    revision: 1,
    status: "active",
    updatedAt: "2026-11-25T00:00:00.000Z",
  }])

  const reopened = createFilePersistence({ dataDirectory: directory })

  expect(await reopened.modelConfig.get()).toMatchObject({ model: "model", credentialConfigured: true })
  expect(await reopened.rolePrompt.get()).toMatchObject({ prompt: "使用中文回答。", source: "custom" })
  expect(await reopened.localeStore.get()).toBe("ja-JP")
  expect(await reopened.sessionToolBindingStore.list("session-file")).toMatchObject([{ skillID: "skill", names: ["tool"] }])
})

test("restores workspace lifecycle aggregates from file persistence", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-workspace-persistence-"))
  directories.push(directory)
  const first = createFilePersistence({ dataDirectory: directory })

  const workItem = await first.workspaceLifecycle!.workItems.create({ kind: "todo", title: "文件持久化 Todo" })
  const mission = await first.workspaceLifecycle!.missions.create({ workItemID: workItem.workItemID, objective: workItem.title })
  const attempt = await first.workspaceLifecycle!.attempts.create({ missionID: mission.missionID })
  const workspace = await first.workspaceLifecycle!.workspaces.create({
    backend: "filesystem",
    path: join(directory, "workspace"),
    workItemID: workItem.workItemID,
    missionID: mission.missionID,
    attemptID: attempt.attemptID,
  })

  const reopened = createFilePersistence({ dataDirectory: directory })

  expect(await reopened.workspaceLifecycle!.snapshot()).toEqual({
    workItems: [workItem],
    missions: [mission],
    attempts: [attempt],
    workspaces: [workspace],
  })
})

test("keeps the previous file locale after a failed replacement", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-locale-failure-"))
  directories.push(directory)
  const filePath = join(directory, "locale.json")
  const store = createFileLocaleStore({ filePath, initialLocale: "en-US" })

  await expect(store.get()).resolves.toBe("en-US")
  await mkdir(filePath)
  await expect(store.set("ja-JP")).rejects.toBeDefined()
  await expect(store.get()).resolves.toBe("en-US")
})

import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import { createNexumSessionService } from "./test-ports.ts"
import { createLocalDirectoryValidator } from "../../nexum-integrations/src/index.ts"
import { createInMemoryExecutionStore } from "../../nexum-persistence/src/execution-store.ts"
import { createInMemorySessionStore } from "../../nexum-persistence/src/session-store.ts"
import { createNexumLocaleStore, createNexumPromptProfile } from "../src/language.ts"
import type {
  NexumModelSnapshot,
  SessionRecord,
} from "../src/index.ts"

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

async function makeDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "nexum-session-"))
  temporaryDirectories.push(directory)
  return directory
}

test("creates an idle session for a valid working directory", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()

  const session = await service.create({ directory })

  expect(session).toMatchObject({ directory, status: "idle", mode: "build", goalMode: false })
  expect(session.sessionID).toMatch(/^[0-9a-f-]{36}$/)
  expect(await service.get(session.sessionID)).toEqual(session)
})

test("copies model snapshot modality arrays at the Session boundary", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()
  const inputModalities: Array<"text" | "image" | "audio"> = ["text", "image"]
  const outputModalities: Array<"text"> = ["text"]

  const session = await service.create({
    directory,
    modelSnapshot: {
      modelID: "model",
      adapterID: "adapter",
      presetID: "preset",
      protocol: "chat-completions",
      kind: "multimodal",
      modelType: "multimodal-generation",
      inputModalities,
      outputModalities,
      capabilities: ["text", "vision"],
      configDigest: "sha256:test",
    },
  })

  inputModalities.push("audio")
  expect(session.modelSnapshot?.inputModalities).toEqual(["text", "image"])
  expect(session.modelSnapshot?.outputModalities).toEqual(["text"])
})

test("normalizes legacy model snapshots and atomically updates dual-model bindings", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()
  const llm: NexumModelSnapshot = {
    modelID: "chat-model",
    kind: "llm",
    capabilities: ["text", "streaming"],
    configDigest: "sha256:chat",
  }
  const multimodal: NexumModelSnapshot = {
    modelID: "vision-model",
    kind: "multimodal",
    capabilities: ["text", "vision", "streaming"],
    inputModalities: ["text", "image"],
    outputModalities: ["text"],
    configDigest: "sha256:vision",
  }
  const session = await service.create({ directory, modelBindings: { llm, multimodal } })

  const cleared = await service.updateModelBindings?.(session.sessionID, { multimodal: null })
  expect(cleared?.modelBindings).toEqual({ llm })
  expect(cleared?.modelSnapshot).toEqual(llm)

  await service.setStatus(session.sessionID, "running")
  await expect(service.updateModelBindings?.(session.sessionID, { llm: multimodal })).rejects.toMatchObject({ code: "session_busy" })
  expect(await service.get(session.sessionID)).toMatchObject({ modelBindings: { llm }, status: "running" })

  const legacy: SessionRecord = {
    ...session,
    sessionID: "legacy-model-session",
    modelBindings: undefined,
    modelSnapshot: llm,
  }
  const legacyStore = createInMemorySessionStore()
  await legacyStore.save(legacy)
  const legacyService = createNexumSessionService({ store: legacyStore })
  expect(await legacyService.get(legacy.sessionID)).toMatchObject({
    modelSnapshot: llm,
    modelBindings: { llm },
  })
})

test("serializes concurrent partial model updates as complete binding versions", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()
  const session = await service.create({ directory, modelBindings: {
    llm: { modelID: "initial-llm", kind: "llm", capabilities: ["text"], configDigest: "sha256:initial-llm" },
    multimodal: { modelID: "initial-vision", kind: "multimodal", capabilities: ["text", "vision"], configDigest: "sha256:initial-vision" },
  } })
  const [llmUpdate, multimodalUpdate] = await Promise.all([
    service.updateModelBindings?.(session.sessionID, { llm: { modelID: "next-llm", kind: "llm", capabilities: ["text"], configDigest: "sha256:next-llm" } }),
    service.updateModelBindings?.(session.sessionID, { multimodal: { modelID: "next-vision", kind: "multimodal", capabilities: ["text", "vision"], configDigest: "sha256:next-vision" } }),
  ])

  expect(llmUpdate?.modelBindings).toEqual({
    llm: { modelID: "next-llm", kind: "llm", capabilities: ["text"], configDigest: "sha256:next-llm" },
    multimodal: { modelID: "initial-vision", kind: "multimodal", capabilities: ["text", "vision"], configDigest: "sha256:initial-vision" },
  })
  expect(multimodalUpdate?.modelBindings).toEqual({
    llm: { modelID: "next-llm", kind: "llm", capabilities: ["text"], configDigest: "sha256:next-llm" },
    multimodal: { modelID: "next-vision", kind: "multimodal", capabilities: ["text", "vision"], configDigest: "sha256:next-vision" },
  })
  expect(JSON.stringify(await service.get(session.sessionID))).not.toContain("credential")
})

test("persists goal mode per Session and keeps it disabled by default", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()
  const session = await service.create({ directory })

  expect(session.goalMode).toBe(false)
  const enabled = await service.setGoalMode(session.sessionID, true)
  expect(enabled).toMatchObject({ sessionID: session.sessionID, goalMode: true })
  await expect(service.get(session.sessionID)).resolves.toMatchObject({ goalMode: true })

  const disabled = await service.setGoalMode(session.sessionID, false)
  expect(disabled).toMatchObject({ sessionID: session.sessionID, goalMode: false })
})

test("creates, updates, and clears a session prompt", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()

  const session = await service.create({ directory, sessionPrompt: "  只输出结论  " })
  const updated = await service.update(session.sessionID, { sessionPrompt: "使用表格输出" })
  const cleared = await service.update(session.sessionID, { sessionPrompt: "   " })
  const clearedByNull = await service.update(session.sessionID, { sessionPrompt: null })

  expect(session.sessionPrompt).toBe("  只输出结论  ")
  expect(updated.sessionPrompt).toBe("使用表格输出")
  expect(cleared.sessionPrompt).toBeUndefined()
  expect(clearedByNull.sessionPrompt).toBeUndefined()
})

test("rejects an invalid session prompt without changing the saved value", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()
  const session = await service.create({ directory, sessionPrompt: "保留这条提示词" })

  await expect(service.update(session.sessionID, { sessionPrompt: 42 as unknown as string })).rejects.toMatchObject({
    code: "invalid_prompt",
  })
  await expect(service.update(session.sessionID, { sessionPrompt: "x".repeat(32_001) })).rejects.toMatchObject({
    code: "invalid_prompt",
  })
  await expect(service.get(session.sessionID)).resolves.toMatchObject({ sessionPrompt: "保留这条提示词" })
})

test("uses the Core default Agent mode when Session creation omits mode", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService({ defaultAgentMode: "plan" })

  const session = await service.create({ directory })

  expect(session.mode).toBe("plan")
})

test("lets an explicit Session mode override the Core default", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService({ defaultAgentMode: "plan" })

  const session = await service.create({ directory, mode: "build" })

  expect(session.mode).toBe("build")
})

test("captures the configured language Prompt Profile when a Session is created", async () => {
  const directory = await makeDirectory()
  const promptProfile = createNexumPromptProfile("en-US")
  const service = createNexumSessionService({ defaultPromptProfile: promptProfile })

  const session = await service.create({ directory })

  expect(session.promptProfile).toEqual(promptProfile)
  expect(await service.get(session.sessionID)).toMatchObject({ promptProfile })
  expect(await service.setMode(session.sessionID, "plan")).toMatchObject({ promptProfile })
})

test("normalizes legacy Sessions without a language Profile to Chinese", async () => {
  const directory = await makeDirectory()
  const store = createInMemorySessionStore()
  const createdAt = new Date().toISOString()
  const sessionID = crypto.randomUUID()
  await store.save({ sessionID, name: "legacy", directory, status: "idle", createdAt, updatedAt: createdAt })
  const service = createNexumSessionService({ store })

  await expect(service.get(sessionID)).resolves.toMatchObject({
    sessionID,
    goalMode: false,
    promptProfile: createNexumPromptProfile("zh-CN"),
  })
})

test("reads the global locale only when creating a new Session", async () => {
  const directory = await makeDirectory()
  const localeStore = createNexumLocaleStore()
  const service = createNexumSessionService({ localeStore })

  const chinese = await service.create({ directory })
  await localeStore.set("en-US")
  const english = await service.create({ directory })

  expect(chinese.promptProfile?.locale).toBe("zh-CN")
  expect(english.promptProfile?.locale).toBe("en-US")
  expect((await service.get(chinese.sessionID))?.promptProfile?.locale).toBe("zh-CN")
})

test("switches an idle session between build and plan modes", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()
  const session = await service.create({ directory })

  const planned = await service.setMode(session.sessionID, "plan")

  expect(planned).toMatchObject({ sessionID: session.sessionID, mode: "plan" })
  expect(planned.updatedAt).not.toBe(session.updatedAt)
  await expect(service.setMode(session.sessionID, "plan")).resolves.toMatchObject({ mode: "plan" })
  await expect(service.setMode(session.sessionID, "build")).resolves.toMatchObject({ mode: "build" })
})

test("rejects changing the Agent mode while a Session is running", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()
  const session = await service.create({ directory })

  await service.setStatus(session.sessionID, "running")

  await expect(service.setMode(session.sessionID, "plan")).rejects.toMatchObject({ code: "session_busy" })
  await expect(service.get(session.sessionID)).resolves.toMatchObject({ mode: "build", status: "running" })
})

test("creates a named session with durable timestamps", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()

  const session = await service.create({ directory })

  expect(session.name).toBe(basename(directory))
  expect(session.createdAt).toBeString()
  expect(session.updatedAt).toBe(session.createdAt)
})

test("updates a session name without changing its directory or id", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()
  const session = await service.create({ directory, name: "旧名称" })

  const updated = await service.update(session.sessionID, { name: "新名称" })

  expect(updated).toMatchObject({ sessionID: session.sessionID, directory, name: "新名称" })
  expect(updated.updatedAt).not.toBe(session.updatedAt)
})

test("generates a default session name only once", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()
  const session = await service.create({ directory })
  if (!service.updateGeneratedName) throw new Error("generated naming is not configured")

  const generated = await service.updateGeneratedName(session.sessionID, "用户权限管理")

  expect(generated).toMatchObject({ sessionID: session.sessionID, name: "用户权限管理" })
  expect(generated?.nameSource).toBe("generated")
  await expect(service.updateGeneratedName(session.sessionID, "第二个标题")).resolves.toBeUndefined()
  await expect(service.get(session.sessionID)).resolves.toMatchObject({ name: "用户权限管理" })
})

test("does not replace an explicit or manually updated session name", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()
  const explicit = await service.create({ directory, name: "明确名称" })
  const manual = await service.create({ directory })
  await service.update(manual.sessionID, { name: "手工名称" })
  if (!service.updateGeneratedName) throw new Error("generated naming is not configured")

  await expect(service.updateGeneratedName(explicit.sessionID, "模型名称")).resolves.toBeUndefined()
  await expect(service.updateGeneratedName(manual.sessionID, "模型名称")).resolves.toBeUndefined()
  await expect(service.get(explicit.sessionID)).resolves.toMatchObject({ name: "明确名称" })
  await expect(service.get(manual.sessionID)).resolves.toMatchObject({ name: "手工名称" })
})

test("rejects an empty name when updating a session", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()
  const session = await service.create({ directory, name: "项目" })

  await expect(service.update(session.sessionID, { name: "   " })).rejects.toMatchObject({ code: "invalid_name" })
})

test("lists sessions for page-level session recovery", async () => {
  const firstDirectory = await makeDirectory()
  const secondDirectory = await makeDirectory()
  const service = createNexumSessionService()

  const first = await service.create({ directory: firstDirectory })
  const second = await service.create({ directory: secondDirectory })

  expect(new Set((await service.list()).map((session) => session.sessionID))).toEqual(
    new Set([first.sessionID, second.sessionID]),
  )
})

test("rejects an invalid directory without creating a session", async () => {
  const store = createInMemorySessionStore()
  const service = createNexumSessionService({ store, directoryValidator: createLocalDirectoryValidator() })

  await expect(
    service.create({ directory: join(tmpdir(), `missing-nexum-directory-${crypto.randomUUID()}`) }),
  ).rejects.toMatchObject({ code: "invalid_directory" })
  await expect(service.create({ directory: "   " })).rejects.toMatchObject({ code: "invalid_directory" })
  expect(await store.list()).toEqual([])
})

test("keeps session state transitions explicit and restartable", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()
  const session = await service.create({ directory })

  const running = await service.setStatus(session.sessionID, "running")
  const completed = await service.setStatus(session.sessionID, "completed")

  expect(running.status).toBe("running")
  expect(completed.status).toBe("completed")
  expect((await service.setStatus(session.sessionID, "running")).status).toBe("running")
})

test("allows an admission failure to return a failed Session to idle", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()
  const session = await service.create({ directory })

  await service.setStatus(session.sessionID, "running")
  await service.setStatus(session.sessionID, "failed")

  expect((await service.setStatus(session.sessionID, "idle")).status).toBe("idle")
})

test("allows a completed session to start a later run", async () => {
  const directory = await makeDirectory()
  const service = createNexumSessionService()
  const session = await service.create({ directory })

  await service.setStatus(session.sessionID, "running")
  await service.setStatus(session.sessionID, "completed")

  const restarted = await service.setStatus(session.sessionID, "running")

  expect(restarted.status).toBe("running")
})

test("deletes a settled session while preserving other sessions and rejecting running sessions", async () => {
  const firstDirectory = await makeDirectory()
  const secondDirectory = await makeDirectory()
  const service = createNexumSessionService()
  const first = await service.create({ directory: firstDirectory })
  const second = await service.create({ directory: secondDirectory })

  await service.delete(first.sessionID)

  expect(await service.get(first.sessionID)).toBeUndefined()
  expect((await service.list()).map((session) => session.sessionID)).toEqual([second.sessionID])

  await service.setStatus(second.sessionID, "running")
  await expect(service.delete(second.sessionID)).rejects.toMatchObject({ code: "session_busy" })
  expect(await service.get(second.sessionID)).toMatchObject({ sessionID: second.sessionID, status: "running" })
})

test("rejects deletion when a persisted execution claim is still running", async () => {
  const directory = await makeDirectory()
  const executionStore = createInMemoryExecutionStore()
  const service = createNexumSessionService({ executionStore })
  const session = await service.create({ directory })
  await executionStore.claim({ executionID: "execution-delete", sessionID: session.sessionID, mode: "prompt", maxAttempts: 3 })

  await expect(service.delete(session.sessionID)).rejects.toMatchObject({ code: "session_busy" })
  expect(await service.get(session.sessionID)).toMatchObject({ sessionID: session.sessionID })
})

test("settles stale execution claims for a cancelled Session before deletion", async () => {
  const directory = await makeDirectory()
  const executionStore = createInMemoryExecutionStore()
  const service = createNexumSessionService({ executionStore })
  const session = await service.create({ directory })
  await service.setStatus(session.sessionID, "running")
  await service.setStatus(session.sessionID, "cancelled")
  await executionStore.claim({ executionID: "stale-cancelled", sessionID: session.sessionID, mode: "prompt", maxAttempts: 3 })

  await service.delete(session.sessionID)

  expect(await service.get(session.sessionID)).toBeUndefined()
})

test("returns a deletion conflict without waiting behind a queued session operation", async () => {
  const directory = await makeDirectory()
  const baseStore = createInMemorySessionStore()
  let blockNextSave = false
  let releaseSave: () => void = () => undefined
  let resolveSaveStarted: () => void = () => undefined
  const saveGate = new Promise<void>((resolve) => { releaseSave = resolve })
  const saveStarted = new Promise<void>((resolve) => { resolveSaveStarted = resolve })
  const store = {
    ...baseStore,
    async save(session: Parameters<typeof baseStore.save>[0]) {
      if (blockNextSave) {
        blockNextSave = false
        resolveSaveStarted()
        await saveGate
      }
      await baseStore.save(session)
    },
  }
  const service = createNexumSessionService({ store })
  const session = await service.create({ directory })

  blockNextSave = true
  const update = service.update(session.sessionID, { name: "等待中的更新" })
  await saveStarted

  const result = await Promise.race([
    service.delete(session.sessionID).then(() => "deleted", (error: unknown) => error),
    new Promise((resolve) => setTimeout(() => resolve("timed-out"), 100)),
  ])

  releaseSave()
  await update
  expect(result).toMatchObject({ code: "session_busy" })
})

test("delegates a configured atomic delete after validating session state", async () => {
  const directory = await makeDirectory()
  const store = createInMemorySessionStore()
  const service = createNexumSessionService({
    store,
    atomicDelete: async (sessionID) => {
      expect(sessionID).toBe((await store.list())[0]?.sessionID)
      await store.delete(sessionID)
    },
  })
  const session = await service.create({ directory })

  await service.delete(session.sessionID, async () => {
    throw new Error("fallback cleanup must not run")
  })

  expect(await service.get(session.sessionID)).toBeUndefined()
})

test("serializes concurrent deletion and status changes for one session", async () => {
  const firstDirectory = await makeDirectory()
  const secondDirectory = await makeDirectory()
  const service = createNexumSessionService()
  const first = await service.create({ directory: firstDirectory })
  const second = await service.create({ directory: secondDirectory })

  const deleteFirst = await Promise.allSettled([
    service.delete(first.sessionID),
    service.setStatus(first.sessionID, "running"),
  ])
  expect(deleteFirst.filter((result) => result.status === "fulfilled")).toHaveLength(1)
  expect(deleteFirst.filter((result) => result.status === "rejected")).toHaveLength(1)
  expect(deleteFirst[1]).toMatchObject({ status: "rejected", reason: { code: "session_not_found" } })
  expect(await service.get(first.sessionID)).toBeUndefined()

  const statusFirst = await Promise.allSettled([
    service.setStatus(second.sessionID, "running"),
    service.delete(second.sessionID),
  ])
  expect(statusFirst.filter((result) => result.status === "fulfilled")).toHaveLength(1)
  expect(statusFirst.filter((result) => result.status === "rejected")).toHaveLength(1)
  expect(statusFirst[1]).toMatchObject({ status: "rejected", reason: { code: "session_busy" } })
  expect(await service.get(second.sessionID)).toMatchObject({ sessionID: second.sessionID, status: "running" })
})

test("serializes concurrent update and deletion for one session", async () => {
  const firstDirectory = await makeDirectory()
  const secondDirectory = await makeDirectory()
  const service = createNexumSessionService()
  const first = await service.create({ directory: firstDirectory, name: "待删除" })
  const second = await service.create({ directory: secondDirectory, name: "待更新" })

  const deleteFirst = await Promise.allSettled([
    service.delete(first.sessionID),
    service.update(first.sessionID, { name: "不应复活" }),
  ])
  expect(deleteFirst.filter((result) => result.status === "fulfilled")).toHaveLength(1)
  expect(deleteFirst.filter((result) => result.status === "rejected")).toHaveLength(1)
  expect(deleteFirst[1]).toMatchObject({ status: "rejected", reason: { code: "session_not_found" } })
  expect(await service.get(first.sessionID)).toBeUndefined()

  const updateFirst = await Promise.allSettled([
    service.update(second.sessionID, { name: "已更新" }),
    service.delete(second.sessionID),
  ])
  expect(updateFirst[0]).toMatchObject({ status: "fulfilled", value: { name: "已更新" } })
  expect(updateFirst[1]).toMatchObject({ status: "rejected", reason: { code: "session_busy" } })
  expect(await service.get(second.sessionID)).toMatchObject({ name: "已更新" })
})

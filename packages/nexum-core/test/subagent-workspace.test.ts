import { expect, test } from "bun:test"
import {
  createNexumSessionService,
  createNexumSubagentCoordinator,
  type MessageStore,
  type NexumSubagentRunner,
  type NexumSubagentStore,
  type NexumSubagentWorkspaceManager,
} from "../src/index.ts"
import { createInMemoryMessageStore } from "../../nexum-persistence/src/message-store.ts"
import { createInMemorySubagentStore } from "../../nexum-persistence/src/subagent-store.ts"
import { createInMemorySessionStore } from "../../nexum-persistence/src/session-store.ts"

test("allocates different workspace identities for parallel children", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore(), directoryValidator: { async validate() {} } })
  const parent = await sessions.create({ directory: "/tmp/nexum-parent-workspace" })
  const manager = createWorkspaceManager()
  const coordinator = createCoordinator({ sessions, manager })

  const [first, second] = await Promise.all([
    coordinator.spawn({ parentSessionID: parent.sessionID, name: "first", text: "first" }),
    coordinator.spawn({ parentSessionID: parent.sessionID, name: "second", text: "second" }),
  ])

  const firstSession = await sessions.get(first.childSessionID)
  const secondSession = await sessions.get(second.childSessionID)
  const firstEntry = await coordinator.get(first.childSessionID)
  const secondEntry = await coordinator.get(second.childSessionID)
  expect(firstSession?.directory).not.toBe(parent.directory)
  expect(firstSession?.directory).not.toBe(secondSession?.directory)
  expect(firstEntry?.workspace?.workspaceID).not.toBe(secondEntry?.workspace?.workspaceID)
  expect(["active", "cleaned"]).toContain(firstEntry?.workspace?.cleanupStatus ?? "missing")
})

test("rejects workspace creation without leaving an active child", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore(), directoryValidator: { async validate() {} } })
  const parent = await sessions.create({ directory: "/tmp/nexum-parent-workspace-failure" })
  const store = createInMemorySubagentStore()
  const manager: NexumSubagentWorkspaceManager = {
    async create() { throw new Error("workspace_unavailable") },
    async cleanup(workspace) { return { ...workspace, cleanupStatus: "cleaned" } },
  }
  const coordinator = createCoordinator({ sessions, manager, store })

  await expect(coordinator.spawn({ parentSessionID: parent.sessionID, name: "failed", text: "failed" })).rejects.toThrow("workspace_unavailable")
  expect(await store.list(parent.sessionID)).toEqual([])
})

test("keeps a completed workspace awaiting review across recovery", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore(), directoryValidator: { async validate() {} } })
  const parent = await sessions.create({ directory: "/tmp/nexum-parent-workspace-recovery" })
  const manager = createWorkspaceManager()
  const coordinator = createCoordinator({ sessions, manager })
  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "child", text: "child" })
  await waitForStatus(coordinator, receipt.childSessionID, "completed")
  expect(manager.cleanupCount).toBe(0)
  expect((await coordinator.get(receipt.childSessionID))?.workspace).toMatchObject({
    cleanupStatus: "active",
    lifecycleStatus: "awaiting_review",
  })

  await coordinator.recover()
  expect(manager.cleanupCount).toBe(0)
  expect((await coordinator.get(receipt.childSessionID))?.workspace?.lifecycleStatus).toBe("awaiting_review")
})

test("integrates and explicitly cleans a reviewed workspace", async () => {
  const sessions = createNexumSessionService({ store: createInMemorySessionStore(), directoryValidator: { async validate() {} } })
  const parent = await sessions.create({ directory: "/tmp/nexum-parent-workspace-controls" })
  let integrateCount = 0
  let cleanupCount = 0
  const manager: NexumSubagentWorkspaceManager = {
    async create(input) {
      return {
        workspaceID: `workspace:${input.childSessionID}`,
        path: `${input.parentDirectory}/${input.childSessionID}`,
        reference: "directory",
        cleanupStatus: "active",
      }
    },
    async integrate(workspace) {
      integrateCount += 1
      return { ...workspace, baselineRevision: "integrated", cleanupStatus: "active" }
    },
    async cleanup(workspace) {
      cleanupCount += 1
      return { ...workspace, cleanupStatus: "cleaned" }
    },
  }
  const coordinator = createCoordinator({ sessions, manager })
  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "child", text: "child" })
  await waitForStatus(coordinator, receipt.childSessionID, "completed")

  const integrated = await coordinator.integrateWorkspace({ parentSessionID: parent.sessionID, childSessionID: receipt.childSessionID })
  const cleaned = await coordinator.cleanupWorkspace({ parentSessionID: parent.sessionID, childSessionID: receipt.childSessionID })
  const repeated = await coordinator.cleanupWorkspace({ parentSessionID: parent.sessionID, childSessionID: receipt.childSessionID })

  expect(integrated.workspace).toMatchObject({ lifecycleStatus: "integrated", baselineRevision: "integrated" })
  expect(cleaned.workspace).toMatchObject({ lifecycleStatus: "cleaned", cleanupStatus: "cleaned" })
  expect(repeated.workspace).toMatchObject({ lifecycleStatus: "cleaned", cleanupStatus: "cleaned" })
  expect(integrateCount).toBe(1)
  expect(cleanupCount).toBe(1)
})

function createCoordinator(input: {
  readonly sessions: ReturnType<typeof createNexumSessionService>
  readonly manager: NexumSubagentWorkspaceManager
  readonly store?: NexumSubagentStore
  readonly messageStore?: MessageStore
}) {
  const store = input.store ?? createInMemorySubagentStore()
  const messageStore = input.messageStore ?? createInMemoryMessageStore()
  const runner: NexumSubagentRunner = {
    sessions: input.sessions,
    async run({ sessionID }) { return { ...(await input.sessions.get(sessionID))!, status: "completed" as const } },
    async cancel(sessionID) { return (await input.sessions.get(sessionID))! },
  }
  return createNexumSubagentCoordinator({
    store,
    runner,
    messageStore,
    events: { async publish() {} },
    workspaceManager: input.manager,
  })
}

function createWorkspaceManager() {
  let cleanupCount = 0
  const manager: NexumSubagentWorkspaceManager & { readonly cleanupCount: number } = {
    get cleanupCount() { return cleanupCount },
    async create(input) {
      return {
        workspaceID: `workspace:${input.childSessionID}`,
        path: `${input.parentDirectory}/${input.childSessionID}`,
        reference: "directory",
        baselineRevision: "test-revision",
        cleanupStatus: "active",
      }
    },
    async cleanup(workspace) {
      cleanupCount += 1
      return { ...workspace, cleanupStatus: "cleaned", cleanedAt: new Date().toISOString() }
    },
  }
  return manager
}

async function waitForStatus(
  coordinator: { readonly get: (childSessionID: string) => Promise<{ readonly status: string } | undefined> },
  childSessionID: string,
  status: string,
): Promise<void> {
  for (let attempt = 0; attempt < 1_000; attempt += 1) {
    const current = await coordinator.get(childSessionID)
    if (current?.status === status) return
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  throw new Error(`子代理未进入 ${status}，当前状态 ${(await coordinator.get(childSessionID))?.status ?? "missing"}`)
}

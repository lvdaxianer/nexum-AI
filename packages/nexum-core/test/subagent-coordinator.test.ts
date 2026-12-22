import { expect, test } from "bun:test"
import { createNexumSubagentCoordinator, NexumRunError, NexumSessionError, type NexumSubagentCoordinator, type NexumSubagentEntry, type NexumSubagentRunner, type RuntimeEvent } from "../src/index.ts"
import { createInMemoryMessageStore } from "../../nexum-persistence/src/message-store.ts"
import { createInMemorySubagentStore } from "../../nexum-persistence/src/subagent-store.ts"
import { createNexumSessionService } from "./test-ports.ts"

function createFixture() {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const events: RuntimeEvent[] = []
  const runner: NexumSubagentRunner = {
    sessions,
    async run(input) {
      await sessions.setStatus(input.sessionID, "running")
      await sessions.setStatus(input.sessionID, "completed")
      return (await sessions.get(input.sessionID))!
    },
    async cancel(sessionID) {
      const current = await sessions.get(sessionID)
      if (current?.status === "running") await sessions.setStatus(sessionID, "cancelled")
      return (await sessions.get(sessionID))!
    },
  }
  return {
    sessions,
    runner,
    messageStore,
    store,
    coordinator: createNexumSubagentCoordinator({
      store,
      runner,
      messageStore,
      events: { publish: async (event) => { events.push(event as RuntimeEvent) } },
      maxDepth: 2,
      maxConcurrentChildren: 2,
    }),
    events,
  }
}

test("spawns one direct child and publishes a settled parent event", async () => {
  const fixture = createFixture()
  const parent = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const receipt = await fixture.coordinator.spawn({ parentSessionID: parent.sessionID, name: "researcher", text: "find facts" })
  expect(receipt).toMatchObject({ parentSessionID: parent.sessionID, name: "researcher", status: "started", idempotent: false })
  await waitForStatus(fixture.store, receipt.childSessionID, "completed")
  expect(fixture.events.map((event) => event.type)).toEqual(["subagent.started", "subagent.completed", "subagent.review.ready", "subagent.result.ready"])
  const result = await fixture.coordinator.collect({ parentSessionID: parent.sessionID, childSessionID: receipt.childSessionID })
  expect(result).toMatchObject({ childSessionID: receipt.childSessionID, status: "completed", version: 1 })
  await expect(fixture.coordinator.collect({ parentSessionID: parent.sessionID, childSessionID: receipt.childSessionID })).resolves.toEqual(result)
  expect((await fixture.coordinator.list(parent.sessionID))).toHaveLength(1)
  expect(await fixture.messageStore.load(parent.sessionID)).toMatchObject([
    { role: "user", source: "runtime", sourceID: `runtime:subagent-settlement:${parent.sessionID}` },
  ])
  await expect(fixture.coordinator.isOrchestrating(parent.sessionID)).resolves.toBe(false)
})

test("keeps parent settlement history bounded when many long children settle", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const longSummary = "长".repeat(8_000)
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    maxConcurrentChildren: 8,
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        await messageStore.append?.(input.sessionID, { role: "assistant", content: longSummary })
        return sessions.setStatus(input.sessionID, "completed")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  const receipts = await Array.from({ length: 8 }, (_, index) => index).reduce(async (previous, index) => {
    const receipts = await previous
    const receipt = await coordinator.spawn({
      parentSessionID: parent.sessionID,
      name: `worker-${index + 1}`,
      text: `执行任务 ${index + 1}`,
      mode: "one_shot",
    })
    await waitForStatus(store, receipt.childSessionID, "completed")
    return [...receipts, receipt]
  }, Promise.resolve([] as Awaited<ReturnType<typeof coordinator.spawn>>[]))
  const settledEntries = await coordinator.list(parent.sessionID)
  expect(settledEntries.every((entry) => entry.status === "completed")).toBe(true)
  await coordinator.flushSettlements(parent.sessionID)

  let messages = await messageStore.load(parent.sessionID)
  for (let attempt = 0; attempt < 100 && messages.length === 0; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2))
    messages = await messageStore.load(parent.sessionID)
  }
  const settlements = messages.filter((message) => message.role === "user" && message.sourceID?.startsWith("runtime:subagent-settlement:"))
  expect(settlements).toHaveLength(1)
  const settlement = settlements[0]
  if (!settlement) throw new Error("缺少父 Session 结算投影")
  const settlementContent = settlement.content ?? ""
  expect(settlementContent.length).toBeLessThan(5_000)
  expect(settlementContent).toContain("8")

  const result = await coordinator.collect({
    parentSessionID: parent.sessionID,
    childSessionID: receipts[0]!.childSessionID,
  })
  expect(result.summary).toHaveLength(longSummary.length)
})

test("queues direct child activations beyond the concurrency limit and drains them after settlement", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  let active = 0
  let maxActive = 0
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    maxConcurrentChildren: 2,
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        active += 1
        maxActive = Math.max(maxActive, active)
        await new Promise((resolve) => setTimeout(resolve, 5))
        active -= 1
        return sessions.setStatus(input.sessionID, "completed")
      },
      async cancel(sessionID) {
        const current = await sessions.get(sessionID)
        if (current?.status === "running") await sessions.setStatus(sessionID, "cancelled")
        return (await sessions.get(sessionID))!
      },
    },
  })

  const receipts = await Promise.all(Array.from({ length: 4 }, (_, index) => coordinator.spawn({
    parentSessionID: parent.sessionID,
    name: `worker-${index + 1}`,
    text: `执行任务 ${index + 1}`,
    mode: "one_shot",
  })))

  await coordinator.waitForChildren?.(parent.sessionID)

  expect((await coordinator.list(parent.sessionID))).toHaveLength(4)
  expect((await coordinator.list(parent.sessionID)).every((entry) => entry.status === "completed")).toBe(true)
  expect(maxActive).toBeLessThanOrEqual(2)
  expect(receipts).toHaveLength(4)
})

test("settles the child Session when its runner fails", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        throw new NexumSessionError("session_busy", "child runner failed")
      },
      async cancel(sessionID) {
        const current = await sessions.get(sessionID)
        if (current?.status === "running") await sessions.setStatus(sessionID, "cancelled")
        return (await sessions.get(sessionID))!
      },
    },
  })

  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "failed-worker", text: "执行失败任务" })
  await waitForStatus(store, receipt.childSessionID, "failed")

  await expect(sessions.get(receipt.childSessionID)).resolves.toMatchObject({ status: "failed" })
  await expect(coordinator.get(receipt.childSessionID)).resolves.toMatchObject({ status: "failed", failureCode: "session_busy" })
})

test("carries dispatch identity from activation into the child result", async () => {
  const fixture = createFixture()
  const parent = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const receipt = await fixture.coordinator.spawn({
    parentSessionID: parent.sessionID,
    name: "identity-worker",
    text: "执行带身份的任务",
    taskID: "task-1",
    dispatchID: "dispatch-1",
    executionEpoch: 3,
  })

  await waitForStatus(fixture.store, receipt.childSessionID, "completed")

  await expect(fixture.store.get(receipt.childSessionID)).resolves.toMatchObject({
    taskID: "task-1",
    dispatchID: "dispatch-1",
    executionEpoch: 3,
    result: { taskID: "task-1", dispatchID: "dispatch-1" },
  })
})

test("does not settle a child as completed when the completion gate rejects empty evidence", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const coordinatorOptions = {
    store,
    messageStore,
    events: { publish: async () => undefined },
    completionGate: async ({ result }: { readonly result: { readonly summary?: string } }) => ({
      accepted: Boolean(result.summary),
      failureCode: "result_pending",
    }),
    runner: {
      sessions,
      async run(input: { readonly sessionID: string }) {
        await sessions.setStatus(input.sessionID, "running")
        return sessions.setStatus(input.sessionID, "completed")
      },
      async cancel(sessionID: string) { return (await sessions.get(sessionID))! },
    },
  }
  const coordinator = createNexumSubagentCoordinator(coordinatorOptions)

  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "完成一个复杂任务" })

  await waitForStatus(store, receipt.childSessionID, "failed")
  await expect(coordinator.get(receipt.childSessionID)).resolves.toMatchObject({
    status: "failed",
    failureCode: "result_pending",
    result: { status: "failed", failureCode: "result_pending" },
  })
})

test("continues a completed parent once after child settlement", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  await sessions.setStatus(parent.sessionID, "running")
  await sessions.setStatus(parent.sessionID, "completed")
  let continuations = 0
  let continuationExecutionID = ""
  let continuationHint = ""
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        return sessions.setStatus(input.sessionID, "completed")
      },
      async continue(sessionID, context) {
        continuations += 1
        continuationExecutionID = context?.executionID ?? ""
        continuationHint = context?.continuationHint ?? ""
        await sessions.setStatus(sessionID, "running")
        return sessions.setStatus(sessionID, "completed")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "执行任务" })
  await waitForStatus(store, receipt.childSessionID, "completed")
  const entry = await coordinator.get(receipt.childSessionID)

  expect(continuations).toBe(1)
  expect(continuationExecutionID).toBe(`runtime:subagent-continuation:${entry?.result?.resultID}`)
  expect(continuationHint).toContain(`子代理结算进度：已结算 1，完成 1，失败 0，取消/停止 0，进行中 0。`)
  expect(entry?.settlement?.continuationStatus).toBe("completed")
  await expect(coordinator.flushSettlements(parent.sessionID, entry?.result?.dispatchID)).resolves.toBe(true)
  expect(continuations).toBe(1)
})

test("retries a settlement continuation after a transient session busy race", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  await sessions.setStatus(parent.sessionID, "running")
  await sessions.setStatus(parent.sessionID, "completed")
  let continuationAttempts = 0
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        return sessions.setStatus(input.sessionID, "completed")
      },
      async continue(sessionID) {
        continuationAttempts += 1
        if (continuationAttempts === 1) throw new NexumSessionError("session_busy", "Session 正在清理")
        await sessions.setStatus(sessionID, "running")
        return sessions.setStatus(sessionID, "completed")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "执行任务" })
  await waitForStatus(store, receipt.childSessionID, "completed")
  await waitForSettlementStatusEventually(coordinator, receipt.childSessionID, "completed")

  expect(continuationAttempts).toBe(2)
})

test("retries settlement when the parent continuation resolves with a failed session", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent", goalMode: true })
  await sessions.setStatus(parent.sessionID, "running")
  await sessions.setStatus(parent.sessionID, "completed")
  let continuationAttempts = 0
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        return sessions.setStatus(input.sessionID, "completed")
      },
      async continue(sessionID) {
        continuationAttempts += 1
        await sessions.setStatus(sessionID, "running")
        if (continuationAttempts === 1) return sessions.setStatus(sessionID, "failed")
        return sessions.setStatus(sessionID, "completed")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "执行任务" })
  await waitForStatus(store, receipt.childSessionID, "completed")
  await waitForSettlementStatusEventually(coordinator, receipt.childSessionID, "completed")

  expect(continuationAttempts).toBeGreaterThanOrEqual(2)
})

test("does not confirm a parent resume from an earlier settled dispatch", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent", goalMode: true })
  await sessions.setStatus(parent.sessionID, "running")
  let continuationAttempts = 0
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        return sessions.setStatus(input.sessionID, "completed")
      },
      async continue(sessionID) {
        continuationAttempts += 1
        await sessions.setStatus(sessionID, "running")
        if (continuationAttempts === 2) return sessions.setStatus(sessionID, "failed")
        return sessions.setStatus(sessionID, "completed")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  const older = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "older", text: "执行旧任务", dispatchID: "dispatch-2" })
  const newer = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "newer", text: "执行新任务", dispatchID: "dispatch-1" })
  await waitForStatus(store, older.childSessionID, "completed")
  await waitForStatus(store, newer.childSessionID, "completed")
  await sessions.setStatus(parent.sessionID, "completed")

  await expect(coordinator.flushSettlements(parent.sessionID, "dispatch-2")).resolves.toBe(false)
  await expect(coordinator.get(older.childSessionID)).resolves.toMatchObject({ settlement: { continuationStatus: "pending" } })
  await expect(coordinator.get(newer.childSessionID)).resolves.toMatchObject({ settlement: { continuationStatus: "completed" } })
})

test("serializes eight simultaneous settlement continuations", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  await sessions.setStatus(parent.sessionID, "running")
  let continuations = 0
  let activeContinuations = 0
  let maxActiveContinuations = 0
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    maxConcurrentChildren: 30,
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        return sessions.setStatus(input.sessionID, "completed")
      },
      async continue(sessionID) {
        if (activeContinuations > 0 || (await sessions.get(sessionID))?.status === "running") throw new NexumRunError("transport", "父 Session 正在继续执行")
        continuations += 1
        activeContinuations += 1
        maxActiveContinuations = Math.max(maxActiveContinuations, activeContinuations)
        await new Promise((resolve) => setTimeout(resolve, 2))
        activeContinuations -= 1
        return sessions.setStatus(sessionID, "completed")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  const completedAt = new Date().toISOString()
  await Array.from({ length: 8 }, (_, index) => index).reduce(async (previous, index) => {
    await previous
    const childSessionID = `child-${index + 1}`
    await sessions.create({ sessionID: childSessionID, directory: "/tmp/nexum-parent", name: `worker-${index + 1}` })
    await store.save({
      parentSessionID: parent.sessionID,
      childSessionID,
      name: `worker-${index + 1}`,
      mode: "one_shot",
      status: "completed",
      depth: 1,
      createdAt: completedAt,
      updatedAt: completedAt,
      completedAt,
      executionEpoch: 1,
      attempt: 0,
      missedAttempts: 0,
      lastEventAt: completedAt,
      activityState: "closed",
      result: {
        resultID: `result-${index + 1}`,
        parentSessionID: parent.sessionID,
        childSessionID,
        executionID: `execution-${index + 1}`,
        status: "completed",
        summary: `复杂子任务 ${index + 1} 已完成`,
        completedAt,
        version: 1,
      },
    })
  }, Promise.resolve())
  await sessions.setStatus(parent.sessionID, "completed")
  await coordinator.flushSettlements(parent.sessionID)

  const children = await coordinator.list(parent.sessionID)
  expect(continuations).toBe(8)
  expect(maxActiveContinuations).toBe(1)
  expect(children).toHaveLength(8)
  expect(children.every((child) => child.settlement?.continuationStatus === "completed")).toBe(true)
})

test("does not hold the parent admission while continuing a settlement", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  await sessions.setStatus(parent.sessionID, "running")
  await sessions.setStatus(parent.sessionID, "completed")
  let coordinator!: NexumSubagentCoordinator
  let continuationCalls = 0
  let nestedSpawned!: () => void
  const nestedSpawn = new Promise<void>((resolve) => { nestedSpawned = resolve })
  coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        await sessions.setStatus(input.sessionID, "completed")
        return (await sessions.get(input.sessionID))!
      },
      async continue(sessionID) {
        continuationCalls += 1
        await sessions.setStatus(sessionID, "running")
        if (continuationCalls === 1) {
          await coordinator.spawn({ parentSessionID: sessionID, name: "nested", text: "执行嵌套任务" })
          nestedSpawned()
        }
        return sessions.setStatus(sessionID, "completed")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "执行任务" })
  await waitForStatus(store, receipt.childSessionID, "completed")
  await expect(withTimeout(nestedSpawn, 100)).resolves.toBeUndefined()
})

test("does not start the same settlement continuation twice", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  await sessions.setStatus(parent.sessionID, "running")
  await sessions.setStatus(parent.sessionID, "completed")
  let continuationCalls = 0
  let releaseContinuation!: () => void
  let continuationStarted!: () => void
  const continuationGate = new Promise<void>((resolve) => { releaseContinuation = resolve })
  const started = new Promise<void>((resolve) => { continuationStarted = resolve })
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        return sessions.setStatus(input.sessionID, "completed")
      },
      async continue(sessionID) {
        continuationCalls += 1
        continuationStarted()
        await continuationGate
        await sessions.setStatus(sessionID, "running")
        return sessions.setStatus(sessionID, "completed")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "执行任务" })
  await waitForStatus(store, receipt.childSessionID, "completed")
  await started
  await Promise.all([coordinator.flushSettlements(parent.sessionID), coordinator.flushSettlements(parent.sessionID)])
  releaseContinuation()
  await waitForSettlementStatus(store, receipt.childSessionID, "completed")

  expect(continuationCalls).toBe(1)
  expect((await coordinator.get(receipt.childSessionID))?.settlement?.continuationStatus).toBe("completed")
})

test("rejects a queued spawn after the parent is cancelled", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  await sessions.setStatus(parent.sessionID, "running")
  await sessions.setStatus(parent.sessionID, "completed")
  let coordinator!: NexumSubagentCoordinator
  let continuationStarted!: () => void
  let releaseContinuation!: () => void
  const started = new Promise<void>((resolve) => { continuationStarted = resolve })
  const continuationGate = new Promise<void>((resolve) => { releaseContinuation = resolve })
  coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        await sessions.setStatus(input.sessionID, "completed")
        return (await sessions.get(input.sessionID))!
      },
      async continue(sessionID) {
        await sessions.setStatus(sessionID, "running")
        continuationStarted()
        await continuationGate
        return (await sessions.get(sessionID))!
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "执行任务" })
  await waitForStatus(store, receipt.childSessionID, "completed")
  await started
  await sessions.setStatus(parent.sessionID, "cancelled")
  await coordinator.closeChildren(parent.sessionID, "parent_cancelled")
  const pending = coordinator.spawn({ parentSessionID: parent.sessionID, name: "late", text: "取消后不应执行" })
  releaseContinuation()

  await expect(pending).rejects.toMatchObject({ code: "parent_terminal" })
  expect(await coordinator.list(parent.sessionID)).toHaveLength(1)
})

test("rejects a queued spawn when its activation signal is aborted", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  await sessions.setStatus(parent.sessionID, "running")
  await sessions.setStatus(parent.sessionID, "completed")
  let coordinator!: NexumSubagentCoordinator
  let continuationStarted!: () => void
  let releaseContinuation!: () => void
  const started = new Promise<void>((resolve) => { continuationStarted = resolve })
  const continuationGate = new Promise<void>((resolve) => { releaseContinuation = resolve })
  coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        await sessions.setStatus(input.sessionID, "completed")
        return (await sessions.get(input.sessionID))!
      },
      async continue(sessionID) {
        await sessions.setStatus(sessionID, "running")
        continuationStarted()
        await continuationGate
        return (await sessions.get(sessionID))!
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "执行任务" })
  await waitForStatus(store, receipt.childSessionID, "completed")
  await started
  const controller = new AbortController()
  const pending = coordinator.spawn({ parentSessionID: parent.sessionID, name: "aborted", text: "取消后不应执行", signal: controller.signal })
  controller.abort()
  releaseContinuation()

  await expect(pending).rejects.toMatchObject({ name: "AbortError" })
  expect(await coordinator.list(parent.sessionID)).toHaveLength(1)
})

test("does not persist a child when cancellation wins during child creation", async () => {
  const baseSessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await baseSessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  await baseSessions.setStatus(parent.sessionID, "running")
  let childCreationStarted!: () => void
  let releaseChildCreation!: () => void
  const childCreationStartedPromise = new Promise<void>((resolve) => { childCreationStarted = resolve })
  const childCreationGate = new Promise<void>((resolve) => { releaseChildCreation = resolve })
  const sessions = {
    ...baseSessions,
    create: async (input: Parameters<typeof baseSessions.create>[0]) => {
      const child = await baseSessions.create(input)
      childCreationStarted()
      await childCreationGate
      return child
    },
  }
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) { return (await sessions.get(input.sessionID))! },
      async cancel(sessionID) {
        const current = await sessions.get(sessionID)
        if (current?.status === "idle") await sessions.setStatus(sessionID, "running")
        return sessions.setStatus(sessionID, "cancelled")
      },
    },
  })

  const pending = coordinator.spawn({ parentSessionID: parent.sessionID, name: "late", text: "取消期间创建" })
  await childCreationStartedPromise
  await baseSessions.setStatus(parent.sessionID, "cancelled")
  releaseChildCreation()
  await coordinator.closeChildren(parent.sessionID, "parent_cancelled")

  await expect(pending).rejects.toMatchObject({ code: "parent_terminal" })
  expect(await coordinator.list(parent.sessionID)).toHaveLength(0)
  expect((await sessions.list()).filter((session) => session.sessionID !== parent.sessionID)).toMatchObject([{ status: "cancelled" }])
})

test("defers a child settlement while the parent runs and continues at the next boundary", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  await sessions.setStatus(parent.sessionID, "running")
  let releaseChild!: () => void
  const childReleased = new Promise<void>((resolve) => { releaseChild = resolve })
  let continuations = 0
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        await childReleased
        return sessions.setStatus(input.sessionID, "completed")
      },
      async continue(sessionID) {
        continuations += 1
        await sessions.setStatus(sessionID, "running")
        return sessions.setStatus(sessionID, "completed")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "执行任务", mode: "continuable" })
  await waitForStatus(store, receipt.childSessionID, "running")
  releaseChild()
  await waitForStatus(store, receipt.childSessionID, "completed")

  expect(continuations).toBe(0)
  expect(await messageStore.load(parent.sessionID)).toEqual([])

  await sessions.setStatus(parent.sessionID, "completed")
  await coordinator.flushSettlements(parent.sessionID)
  expect(continuations).toBe(1)
  expect((await coordinator.get(receipt.childSessionID))?.settlement?.continuationStatus).toBe("completed")
})

test("automatically drains a settlement after the parent run becomes terminal", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  await sessions.setStatus(parent.sessionID, "running")
  let releaseChild!: () => void
  const childReleased = new Promise<void>((resolve) => { releaseChild = resolve })
  let continuations = 0
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        await childReleased
        return sessions.setStatus(input.sessionID, "completed")
      },
      async continue(sessionID) {
        continuations += 1
        await sessions.setStatus(sessionID, "running")
        return sessions.setStatus(sessionID, "completed")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "执行任务", mode: "continuable" })
  await waitForStatus(store, receipt.childSessionID, "running")
  releaseChild()
  await waitForStatus(store, receipt.childSessionID, "completed")
  expect(continuations).toBe(0)

  await sessions.setStatus(parent.sessionID, "completed")
  for (let attempt = 0; attempt < 100 && continuations === 0; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 2))

  expect(continuations).toBe(1)
  await expect(coordinator.get(receipt.childSessionID)).resolves.toMatchObject({ settlement: { continuationStatus: "completed" } })
})

test("wakes the goal parent again when another child settles during recovery", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent", goalMode: true })
  await sessions.setStatus(parent.sessionID, "running")
  await sessions.setStatus(parent.sessionID, "completed")
  let releaseFirstContinuation!: () => void
  const firstContinuationReleased = new Promise<void>((resolve) => { releaseFirstContinuation = resolve })
  let firstContinuationStarted!: () => void
  const firstContinuationStartedSignal = new Promise<void>((resolve) => { firstContinuationStarted = resolve })
  let releaseFirstChild!: () => void
  const firstChildReleased = new Promise<void>((resolve) => { releaseFirstChild = resolve })
  let releaseSecondChild!: () => void
  const secondChildReleased = new Promise<void>((resolve) => { releaseSecondChild = resolve })
  let continuations = 0
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    maxConcurrentChildren: 2,
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        if (input.sessionID !== parent.sessionID) {
          const child = await store.get(input.sessionID)
          if (child?.name === "first") await firstChildReleased
          if (child?.name === "second") await secondChildReleased
        }
        return sessions.setStatus(input.sessionID, "completed")
      },
      async continue(sessionID) {
        continuations += 1
        await sessions.setStatus(sessionID, "running")
        if (continuations === 1) {
          firstContinuationStarted()
          await firstContinuationReleased
        }
        return sessions.setStatus(sessionID, "completed")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  const first = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "first", text: "执行第一项", mode: "one_shot" })
  const second = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "second", text: "执行第二项", mode: "one_shot" })
  await waitForStatus(store, first.childSessionID, "running")
  await waitForStatus(store, second.childSessionID, "running")

  releaseFirstChild()
  await waitForStatus(store, first.childSessionID, "completed")
  await waitForSettlementStatusEventually(coordinator, first.childSessionID, "started")
  await firstContinuationStartedSignal

  releaseSecondChild()
  await waitForStatus(store, second.childSessionID, "completed")
  expect((await coordinator.get(second.childSessionID))?.settlement?.status).toBe("pending")
  releaseFirstContinuation()

  for (let attempt = 0; attempt < 200 && continuations < 2; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 5))

  expect(continuations).toBe(2)
  await waitForSettlementStatusEventually(coordinator, first.childSessionID, "completed")
  await waitForSettlementStatusEventually(coordinator, second.childSessionID, "completed")
})

test("wakes a goal parent after its run timed out while a child was still active", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent", goalMode: true })
  let releaseChild!: () => void
  const childReleased = new Promise<void>((resolve) => { releaseChild = resolve })
  let continuations = 0
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        await childReleased
        return sessions.setStatus(input.sessionID, "completed")
      },
      async continue(sessionID) {
        continuations += 1
        await sessions.setStatus(sessionID, "running")
        return sessions.setStatus(sessionID, "completed")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "执行任务", mode: "continuable" })
  await waitForStatus(store, receipt.childSessionID, "running")
  await sessions.setStatus(parent.sessionID, "running")
  await sessions.setStatus(parent.sessionID, "failed")
  releaseChild()
  await waitForStatus(store, receipt.childSessionID, "completed")

  expect(continuations).toBe(1)
  await waitForSettlementStatusEventually(coordinator, receipt.childSessionID, "completed")
  expect((await coordinator.get(receipt.childSessionID))?.settlement?.continuationStatus).toBe("completed")
  expect(await messageStore.load(parent.sessionID)).toMatchObject([{ sourceID: expect.stringContaining("runtime:subagent-settlement:") }])
})

test("recursively closes nested children when a parent is cancelled", async () => {
  const fixture = createFixture()
  const parent = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const child = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "child" })
  const grandchild = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "grandchild" })
  await fixture.sessions.setStatus(parent.sessionID, "running")
  await fixture.sessions.setStatus(parent.sessionID, "cancelled")
  await fixture.sessions.setStatus(child.sessionID, "running")
  await fixture.sessions.setStatus(grandchild.sessionID, "running")
  await fixture.store.save({
    parentSessionID: parent.sessionID,
    childSessionID: child.sessionID,
    name: child.name,
    mode: "continuable",
    status: "running",
    depth: 1,
    createdAt: child.createdAt,
    updatedAt: child.updatedAt,
  })
  await fixture.store.save({
    parentSessionID: child.sessionID,
    childSessionID: grandchild.sessionID,
    name: grandchild.name,
    mode: "continuable",
    status: "running",
    depth: 2,
    createdAt: grandchild.createdAt,
    updatedAt: grandchild.updatedAt,
  })

  await fixture.coordinator.closeChildren(parent.sessionID, "parent_cancelled")

  expect((await fixture.sessions.get(child.sessionID))?.status).toBe("cancelled")
  expect((await fixture.sessions.get(grandchild.sessionID))?.status).toBe("cancelled")
  expect((await fixture.coordinator.get(child.sessionID))?.closedAt).toBeDefined()
  expect((await fixture.coordinator.get(grandchild.sessionID))?.closedAt).toBeDefined()
})

test("blocks a delivered settlement when the parent fails at the next boundary", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  await sessions.setStatus(parent.sessionID, "running")
  let continuations = 0
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        return sessions.setStatus(input.sessionID, "completed")
      },
      async continue(sessionID) {
        continuations += 1
        return sessions.setStatus(sessionID, "completed")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "执行任务", mode: "continuable" })
  await waitForStatus(store, receipt.childSessionID, "completed")
  expect((await coordinator.get(receipt.childSessionID))?.settlement?.status).toBe("pending")

  await sessions.setStatus(parent.sessionID, "failed")
  await coordinator.flushSettlements(parent.sessionID)

  expect(continuations).toBe(0)
  expect((await coordinator.get(receipt.childSessionID))?.settlement?.continuationStatus).toBe("blocked")
})

test("retries a started settlement after coordinator recovery", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  await sessions.setStatus(parent.sessionID, "running")
  await sessions.setStatus(parent.sessionID, "completed")
  const child = await sessions.create({ directory: "/tmp/nexum-parent", name: "child" })
  const result = {
    resultID: `${child.sessionID}:execution_started`,
    parentSessionID: parent.sessionID,
    childSessionID: child.sessionID,
    executionID: "execution_started",
    status: "completed" as const,
    summary: "待恢复结算",
    completedAt: "2026-12-06T00:00:02.000Z",
    version: 1 as const,
  }
  await store.save({
    parentSessionID: parent.sessionID,
    childSessionID: child.sessionID,
    name: child.name,
    mode: "continuable",
    status: "completed",
    depth: 1,
    createdAt: child.createdAt,
    updatedAt: child.updatedAt,
    completedAt: result.completedAt,
    result,
    settlement: {
      notificationID: `runtime:subagent-settlement:${result.resultID}`,
      status: "delivered",
      continuationID: `runtime:subagent-continuation:${result.resultID}`,
      continuationStatus: "started",
    },
  })
  let continuations = 0
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) { return (await sessions.get(input.sessionID))! },
      async continue(sessionID) {
        continuations += 1
        await sessions.setStatus(sessionID, "running")
        return sessions.setStatus(sessionID, "completed")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  await coordinator.recover()

  expect(continuations).toBe(1)
  expect((await coordinator.get(child.sessionID))?.settlement?.continuationStatus).toBe("completed")
})

test("allows five parallel one-shot children with the default capacity", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  let releaseChildren!: () => void
  const childrenReleased = new Promise<void>((resolve) => { releaseChildren = resolve })
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore: createInMemoryMessageStore(),
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        await childrenReleased
        return sessions.setStatus(input.sessionID, "completed")
      },
      async cancel(sessionID) { return sessions.setStatus(sessionID, "cancelled") },
    },
  })
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })

  const receipts = await Promise.all(Array.from({ length: 5 }, (_, index) => coordinator.spawn({
    parentSessionID: parent.sessionID,
    name: `worker-${index}`,
    text: "执行并行任务",
    mode: "one_shot",
  })))

  expect(receipts).toHaveLength(5)
  expect(await coordinator.list(parent.sessionID)).toHaveLength(5)
  await Promise.all(receipts.map((receipt) => waitForStatus(store, receipt.childSessionID, "running")))
  releaseChildren()
  await coordinator.closeChildren(parent.sessionID, "parent_cancelled")
})

test("inherits goal mode when creating a child Session", async () => {
  const fixture = createFixture()
  const parent = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "parent", goalMode: true })

  const receipt = await fixture.coordinator.spawn({ parentSessionID: parent.sessionID, name: "researcher", text: "find facts" })

  await expect(fixture.sessions.get(receipt.childSessionID)).resolves.toMatchObject({ goalMode: true })
})

test("keeps a child timeout isolated from the parent Session", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const coordinator = createNexumSubagentCoordinator({
    store: createInMemorySubagentStore(),
    messageStore: createInMemoryMessageStore(),
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run() {
        throw new NexumRunError("timeout", "工具执行超时")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "执行计算" })

  await expect(coordinator.collect({ parentSessionID: parent.sessionID, childSessionID: receipt.childSessionID, wait: true })).resolves.toMatchObject({
    status: "failed",
    failureCode: "timeout",
  })
  expect((await sessions.get(parent.sessionID))?.status).toBe("idle")
})

test("settles a child when startup preparation fails", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const baseStore = createInMemorySubagentStore()
  let updateAttempts = 0
  const store = {
    ...baseStore,
    async update(childSessionID: string, entry: NexumSubagentEntry) {
      updateAttempts += 1
      if (updateAttempts === 1) throw new Error("subagent store unavailable")
      await baseStore.update(childSessionID, entry)
    },
  }
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore: createInMemoryMessageStore(),
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) { return (await sessions.get(input.sessionID))! },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })
  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "启动任务" })

  await waitForStatus(store, receipt.childSessionID, "failed")
  await expect(coordinator.get(receipt.childSessionID)).resolves.toMatchObject({ status: "failed" })
})

test("closes active children with the parent terminal reason and stays idempotent", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  let cancelled = false
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore: createInMemoryMessageStore(),
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        while (!cancelled) await new Promise((resolve) => setTimeout(resolve, 1))
        return (await sessions.get(input.sessionID))!
      },
      async cancel(sessionID) {
        cancelled = true
        await sessions.setStatus(sessionID, "cancelled")
        return (await sessions.get(sessionID))!
      },
    },
  })
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  await expect(coordinator.isOrchestrating(parent.sessionID)).resolves.toBe(false)
  await coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "执行计算" })
  await expect(coordinator.isOrchestrating(parent.sessionID)).resolves.toBe(true)

  await coordinator.closeChildren(parent.sessionID, "parent_timeout")
  await coordinator.closeChildren(parent.sessionID, "parent_failed")
  await expect(coordinator.isOrchestrating(parent.sessionID)).resolves.toBe(false)

  await expect(coordinator.list(parent.sessionID)).resolves.toMatchObject([
    { status: "cancelled", activityState: "closed", failureCode: "parent_timeout" },
  ])
})

test("keeps the parent gated while a terminal child settlement is still pending", async () => {
  const fixture = createFixture()
  const parent = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const child = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "child" })
  const completedAt = new Date().toISOString()
  await fixture.store.save({
    parentSessionID: parent.sessionID,
    childSessionID: child.sessionID,
    name: child.name,
    mode: "one_shot",
    status: "completed",
    depth: 1,
    createdAt: completedAt,
    updatedAt: completedAt,
    completedAt,
    result: {
      resultID: `${child.sessionID}:result`,
      parentSessionID: parent.sessionID,
      childSessionID: child.sessionID,
      executionID: `${child.sessionID}:execution`,
      status: "completed",
      summary: "子任务已完成",
      completedAt,
      version: 1,
    },
    settlement: {
      notificationID: `${child.sessionID}:notification`,
      status: "pending",
      continuationStatus: "pending",
    },
  })
  const coordinator = createNexumSubagentCoordinator({
    store: fixture.store,
    runner: {
      ...fixture.runner,
      async continue(sessionID) {
        return (await fixture.sessions.get(sessionID))!
      },
    },
    messageStore: fixture.messageStore,
    events: { publish: async () => undefined },
  })

  await expect(coordinator.isOrchestrating(parent.sessionID)).resolves.toBe(true)

  await fixture.store.update(child.sessionID, {
    ...(await fixture.store.get(child.sessionID))!,
    settlement: {
      notificationID: `${child.sessionID}:notification`,
      status: "delivered",
      continuationStatus: "completed",
    },
  })
  await expect(coordinator.isOrchestrating(parent.sessionID)).resolves.toBe(false)
})

test("does not gate a parent on the settlement continuation currently completing", async () => {
  const fixture = createFixture()
  const parent = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const child = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "child" })
  const completedAt = new Date().toISOString()
  await fixture.store.save({
    parentSessionID: parent.sessionID,
    childSessionID: child.sessionID,
    name: child.name,
    mode: "one_shot",
    status: "completed",
    depth: 1,
    createdAt: completedAt,
    updatedAt: completedAt,
    completedAt,
    result: {
      resultID: `${child.sessionID}:result`,
      parentSessionID: parent.sessionID,
      childSessionID: child.sessionID,
      executionID: `${child.sessionID}:execution`,
      status: "completed",
      summary: "子任务已完成",
      completedAt,
      version: 1,
    },
    settlement: {
      notificationID: `${child.sessionID}:notification`,
      status: "delivered",
      continuationID: "runtime:subagent-continuation:current",
      continuationStatus: "started",
    },
  })
  const coordinator = createNexumSubagentCoordinator({
    store: fixture.store,
    runner: {
      ...fixture.runner,
      async continue(sessionID) { return (await fixture.sessions.get(sessionID))! },
    },
    messageStore: fixture.messageStore,
    events: { publish: async () => undefined },
  })

  await expect(coordinator.isOrchestrating(parent.sessionID)).resolves.toBe(true)
  await expect(coordinator.isOrchestrating(parent.sessionID, "runtime:subagent-continuation:current")).resolves.toBe(false)
})

test("relays child permissions to the parent and replies through the parent-child scope", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const events: RuntimeEvent[] = []
  let observe: ((request: { readonly id: string; readonly sessionID: string; readonly action: string; readonly resource: string; readonly reason?: string }) => void | Promise<void>) | undefined
  let decision: string | undefined
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async (event) => { events.push(event as RuntimeEvent) } },
    permissions: {
      observe(listener) {
        observe = listener
        return () => undefined
      },
      list: async (sessionID) => sessionID === childSessionID ? [{ id: "permission_001", sessionID, action: "shell", resource: "pwd", reason: "读取工作目录" }] : [],
      reply: async (input) => {
        decision = input.decision
        return input.decision
      },
    },
    runner: {
      sessions,
      async run(input) {
        await observe?.({ id: "permission_001", sessionID: input.sessionID, action: "shell", resource: "pwd", reason: "读取工作目录" })
        return (await sessions.get(input.sessionID))!
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  let childSessionID = ""
  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "researcher", text: "inspect" })
  childSessionID = receipt.childSessionID
  await waitForEvent(events, "subagent.permission.requested")
  expect(events.find((event) => event.type === "subagent.permission.requested")).toMatchObject({
    sessionID: parent.sessionID,
    data: { parentSessionID: parent.sessionID, childSessionID, requestID: "permission_001", action: "shell", resource: "pwd", status: "pending" },
  })
  await expect(coordinator.listPermissions({ parentSessionID: parent.sessionID, childSessionID })).resolves.toMatchObject([{ id: "permission_001", childSessionID, status: "pending" }])
  await expect(coordinator.replyPermission({ parentSessionID: parent.sessionID, childSessionID, requestID: "permission_001", decision: "allow_once" })).resolves.toBe("allow_once")
  expect(decision).toBe("allow_once")
  expect(events.some((event) => event.type === "subagent.permission.resolved")).toBe(true)
})

test("pauses the response watchdog while a child permission is pending", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const events: RuntimeEvent[] = []
  let observe: ((request: { readonly id: string; readonly sessionID: string; readonly action: string; readonly resource: string }) => void | Promise<void>) | undefined
  let releaseChild!: () => void
  const childGate = new Promise<void>((resolve) => { releaseChild = resolve })
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    responseWindowMs: 1,
    maxMissedAttempts: 2,
    events: {
      publish: async (event) => { events.push(event) },
      lastSequence: () => 0,
    },
    permissions: {
      observe(listener) {
        observe = listener
        return () => undefined
      },
      list: async () => [{ id: "permission_wait", sessionID: childSessionID, action: "shell", resource: "pwd" }],
      reply: async (input) => input.decision,
    },
    runner: {
      sessions,
      async run(input) {
        await observe?.({ id: "permission_wait", sessionID: input.sessionID, action: "shell", resource: "pwd" })
        await childGate
        await sessions.setStatus(input.sessionID, "running")
        await sessions.setStatus(input.sessionID, "completed")
        return (await sessions.get(input.sessionID))!
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  let childSessionID = ""
  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "researcher", text: "inspect" })
  childSessionID = receipt.childSessionID
  await waitForEvent(events, "subagent.permission.requested")
  await new Promise((resolve) => setTimeout(resolve, 8))
  expect((await coordinator.get(childSessionID))?.status).toBe("running")
  expect((await coordinator.get(childSessionID))?.activityState).toBe("waiting_permission")
  expect(events.some((event) => event.type === "subagent.failed")).toBe(false)
  await coordinator.replyPermission({ parentSessionID: parent.sessionID, childSessionID, requestID: "permission_wait", decision: "allow_once" })
  releaseChild()
  await expect(coordinator.collect({ parentSessionID: parent.sessionID, childSessionID, wait: true })).resolves.toMatchObject({ status: "completed" })
})

test("waits for an active child before returning its final result", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  let releaseChild!: () => void
  const childGate = new Promise<void>((resolve) => { releaseChild = resolve })
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await childGate
        await sessions.setStatus(input.sessionID, "running")
        await sessions.setStatus(input.sessionID, "completed")
        return (await sessions.get(input.sessionID))!
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "researcher", text: "inspect" })
  let settled = false
  const collection = coordinator.collect({ parentSessionID: parent.sessionID, childSessionID: receipt.childSessionID, wait: true }).then((result) => {
    settled = true
    return result
  })
  await new Promise((resolve) => setTimeout(resolve, 5))
  expect(settled).toBe(false)
  releaseChild()
  await expect(collection).resolves.toMatchObject({ childSessionID: receipt.childSessionID, status: "completed" })
})

test("deduplicates concurrent activation and rejects an idempotency conflict", async () => {
  const fixture = createFixture()
  const parent = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const input = { parentSessionID: parent.sessionID, name: "researcher", text: "same task", idempotencyKey: "activation_001" }
  const receipts = await Promise.all([fixture.coordinator.spawn(input), fixture.coordinator.spawn(input)])
  expect(new Set(receipts.map((receipt) => receipt.childSessionID)).size).toBe(1)
  await expect(fixture.coordinator.spawn({ ...input, text: "different task" })).rejects.toMatchObject({ code: "idempotency_conflict" })
  expect(await fixture.store.list(parent.sessionID)).toHaveLength(1)
})

test("copies parent history for fork and enforces depth", async () => {
  const fixture = createFixture()
  const parent = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const messageStore = createInMemoryMessageStore()
  const forkedSessions: string[] = []
  await messageStore.save(parent.sessionID, [{ role: "user", content: "context" }])
  const forkCoordinator = createNexumSubagentCoordinator({
    store: fixture.store,
    runner: fixture.runner,
    messageStore,
    events: { publish: async () => undefined },
    maxDepth: 1,
    forkSession: async (sourceSessionID, targetSessionID) => {
      forkedSessions.push(`${sourceSessionID}:${targetSessionID}`)
    },
  })
  const receipt = await forkCoordinator.fork({ parentSessionID: parent.sessionID, name: "fork", text: "continue context" })
  expect(await messageStore.load(receipt.childSessionID)).toEqual([{ role: "user", content: "context" }])
  expect(forkedSessions).toEqual([`${parent.sessionID}:${receipt.childSessionID}`])
  const child = await fixture.store.get(receipt.childSessionID)
  await expect(forkCoordinator.spawn({ parentSessionID: child!.childSessionID, name: "nested", text: "too deep" })).rejects.toMatchObject({ code: "depth_exceeded" })
})

test("rejects nested subagents even when the configured depth allows them", async () => {
  const fixture = createFixture()
  const parent = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const receipt = await fixture.coordinator.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "执行一级任务" })

  await waitForStatus(fixture.store, receipt.childSessionID, "completed")
  await expect(fixture.coordinator.spawn({
    parentSessionID: receipt.childSessionID,
    name: "nested-worker",
    text: "执行二级任务",
  })).rejects.toMatchObject({ code: "depth_exceeded" })
})

test("recovers continuable children and settles the parent continuation", async () => {
  const fixture = createFixture()
  const parent = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const child = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "child" })
  await fixture.store.save({
    parentSessionID: parent.sessionID,
    childSessionID: child.sessionID,
    name: child.name,
    mode: "continuable",
    status: "running",
    depth: 1,
    createdAt: child.createdAt,
    updatedAt: child.updatedAt,
    lastExecutionID: "execution_recover",
  })
  const recoverableRunner: NexumSubagentRunner = {
    ...fixture.runner,
    canContinue: async () => true,
    continue: async (sessionID) => {
      await fixture.sessions.setStatus(sessionID, "running")
      return fixture.sessions.setStatus(sessionID, "completed")
    },
  }
  const coordinator = createNexumSubagentCoordinator({
    store: fixture.store,
    runner: recoverableRunner,
    messageStore: createInMemoryMessageStore(),
    events: { publish: async (event) => { fixture.events.push(event as RuntimeEvent) } },
    maxRecoveryAttempts: 2,
  })
  const recovered = await coordinator.recover()
  expect(recovered).toMatchObject([{ status: "completed", recoveryAttempts: 1 }])
  await expect(coordinator.isOrchestrating(parent.sessionID)).resolves.toBe(false)
  expect((await fixture.sessions.get(parent.sessionID))?.status).toBe("completed")
})

test("recovers a terminal child with pending settlement after restart", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  await sessions.setStatus(parent.sessionID, "running")
  await sessions.setStatus(parent.sessionID, "completed")
  const child = await sessions.create({ directory: "/tmp/nexum-parent", name: "child" })
  const result = {
    resultID: `${child.sessionID}:execution_restart`,
    parentSessionID: parent.sessionID,
    childSessionID: child.sessionID,
    executionID: "execution_restart",
    status: "completed" as const,
    summary: "重启后结果",
    completedAt: "2026-12-06T00:00:02.000Z",
    version: 1 as const,
  }
  await store.save({
    parentSessionID: parent.sessionID,
    childSessionID: child.sessionID,
    name: child.name,
    mode: "continuable",
    status: "completed",
    depth: 1,
    createdAt: child.createdAt,
    updatedAt: child.updatedAt,
    completedAt: result.completedAt,
    result,
    settlement: { notificationID: `runtime:subagent-settlement:${result.resultID}`, status: "pending" },
  })
  let continuations = 0
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) { return (await sessions.get(input.sessionID))! },
      async continue(sessionID) {
        continuations += 1
        await sessions.setStatus(sessionID, "running")
        return sessions.setStatus(sessionID, "completed")
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })

  await coordinator.recover()

  expect(continuations).toBe(1)
  expect((await coordinator.get(child.sessionID))?.settlement?.continuationStatus).toBe("completed")
  expect(await messageStore.load(parent.sessionID)).toMatchObject([{ sourceID: `runtime:subagent-settlement:${parent.sessionID}` }])
})

test("marks children inactive when continuation is impossible or exhausted", async () => {
  const fixture = createFixture()
  const parent = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const child = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "child" })
  const exhausted = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "exhausted" })
  await fixture.store.save(createInterruptedEntry(parent.sessionID, child.sessionID, child.name))
  await fixture.store.save({ ...createInterruptedEntry(parent.sessionID, exhausted.sessionID, exhausted.name), recoveryAttempts: 2 })
  const coordinator = createNexumSubagentCoordinator({
    store: fixture.store,
    runner: { ...fixture.runner, canContinue: async () => false },
    messageStore: createInMemoryMessageStore(),
    events: { publish: async () => undefined },
    maxRecoveryAttempts: 2,
  })
  const recovered = await coordinator.recover()
  expect(recovered.map((entry) => entry.failureCode).sort()).toEqual(["not_continuable", "recovery_exhausted"])
  expect(recovered.every((entry) => entry.status === "inactive")).toBe(true)
  await expect(coordinator.isOrchestrating(parent.sessionID)).resolves.toBe(false)
})

test("fails an active child after ten response windows without activity", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const events: RuntimeEvent[] = []
  let childSessionID = ""
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    responseWindowMs: 1,
    maxMissedAttempts: 10,
    events: {
      publish: async (event) => { events.push(event) },
      lastSequence: (sessionID) => sessionID === childSessionID ? 0 : 0,
    },
    runner: {
      sessions,
      async run() {
        await new Promise(() => undefined)
        return (await sessions.get(childSessionID))!
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })
  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "researcher", text: "inspect" })
  childSessionID = receipt.childSessionID

  const outcome = await Promise.race([
    coordinator.collect({ parentSessionID: parent.sessionID, childSessionID, wait: true }).then((result) => ({ kind: "result" as const, result })),
    new Promise<{ readonly kind: "timeout" }>((resolve) => setTimeout(() => resolve({ kind: "timeout" }), 80)),
  ])

  expect(outcome.kind).toBe("result")
  if (outcome.kind === "result") expect(outcome.result).toMatchObject({ status: "failed", failureCode: "no_response_after_10_attempts" })
  expect(events.some((event) => event.type === "subagent.failed")).toBe(true)
})

test("resets the response watchdog when child activity advances", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const events: RuntimeEvent[] = []
  let childSessionID = ""
  let childSequence = 0
  let activityReports = 0
  let releaseChild!: () => void
  const childGate = new Promise<void>((resolve) => { releaseChild = resolve })
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    responseWindowMs: 10,
    maxMissedAttempts: 4,
    events: {
      publish: async (event) => { events.push(event) },
      lastSequence: () => childSequence,
    },
    runner: {
      sessions,
      async run(input) {
        await childGate
        await sessions.setStatus(input.sessionID, "running")
        await sessions.setStatus(input.sessionID, "completed")
        return (await sessions.get(input.sessionID))!
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
    },
  })
  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "researcher", text: "inspect" })
  childSessionID = receipt.childSessionID
  setTimeout(() => { childSequence = 1 }, 12)
  setTimeout(releaseChild, 45)

  const result = await coordinator.collect({
    parentSessionID: parent.sessionID,
    childSessionID,
    wait: true,
    onActivity: () => { activityReports += 1 },
  })

  expect(result.status).toBe("completed")
  expect(events.some((event) => event.type === "subagent.heartbeat")).toBe(true)
  expect(activityReports).toBeGreaterThan(0)
})

test("closes one-shot children after terminal completion and keeps the result history", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const events: RuntimeEvent[] = []
  let closeCount = 0
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    events: { publish: async (event) => { events.push(event) } },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        await sessions.setStatus(input.sessionID, "completed")
        return (await sessions.get(input.sessionID))!
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
      async close(sessionID) {
        closeCount += 1
        return (await sessions.get(sessionID))!
      },
    },
  })
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "researcher", text: "inspect", mode: "one_shot" })
  await waitForClosed(store, receipt.childSessionID)
  const entry = await coordinator.get(receipt.childSessionID)
  expect(entry).toMatchObject({ status: "completed", activityState: "closed" })
  expect(entry?.closedAt).toBeString()
  expect(closeCount).toBe(1)
  expect(events.map((event) => event.type)).toEqual([
    "subagent.started",
    "subagent.completed",
    "subagent.review.ready",
    "subagent.result.ready",
    "subagent.close.requested",
    "subagent.closed",
  ])
  const result = await coordinator.collect({ parentSessionID: parent.sessionID, childSessionID: receipt.childSessionID })
  expect(result.status).toBe("completed")
  await expect(coordinator.collect({ parentSessionID: parent.sessionID, childSessionID: receipt.childSessionID })).resolves.toEqual(result)
  await expect(coordinator.close?.({ parentSessionID: parent.sessionID, childSessionID: receipt.childSessionID })).resolves.toMatchObject({ idempotent: true })
  expect(closeCount).toBe(1)
})

test("one-shot close persists when the runner cannot cancel an already completed child", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const coordinator = createNexumSubagentCoordinator({
    store: createInMemorySubagentStore(),
    messageStore: createInMemoryMessageStore(),
    events: { publish: async () => undefined },
    runner: {
      sessions,
      async run(input) {
        await sessions.setStatus(input.sessionID, "running")
        await sessions.setStatus(input.sessionID, "completed")
        return (await sessions.get(input.sessionID))!
      },
      async cancel(sessionID) {
        return (await sessions.get(sessionID))!
      },
    },
  })
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const receipt = await coordinator.spawn({
    parentSessionID: parent.sessionID,
    name: "completed-child",
    text: "finish",
    mode: "one_shot",
  })
  const result = await coordinator.collect({
    parentSessionID: parent.sessionID,
    childSessionID: receipt.childSessionID,
    wait: true,
  })

  expect(result.status).toBe("completed")
  expect((await coordinator.get(receipt.childSessionID))?.activityState).toBe("closed")
})

test("rejects a close from a different parent and ignores a late child result", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const store = createInMemorySubagentStore()
  const messageStore = createInMemoryMessageStore()
  const events: RuntimeEvent[] = []
  let childSessionID = ""
  let releaseChild!: () => void
  const childGate = new Promise<void>((resolve) => { releaseChild = resolve })
  const coordinator = createNexumSubagentCoordinator({
    store,
    messageStore,
    responseWindowMs: 1,
    maxMissedAttempts: 2,
    events: {
      publish: async (event) => { events.push(event) },
      lastSequence: () => 0,
    },
    runner: {
      sessions,
      async run(input) {
        await childGate
        await sessions.setStatus(input.sessionID, "running")
        await sessions.setStatus(input.sessionID, "completed")
        return (await sessions.get(input.sessionID))!
      },
      async cancel(sessionID) { return (await sessions.get(sessionID))! },
      async close(sessionID) { return (await sessions.get(sessionID))! },
    },
  })
  const parent = await sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const otherParent = await sessions.create({ directory: "/tmp/nexum-other-parent", name: "other-parent" })
  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "researcher", text: "inspect", mode: "one_shot" })
  childSessionID = receipt.childSessionID
  await expect(coordinator.close?.({ parentSessionID: otherParent.sessionID, childSessionID })).rejects.toMatchObject({ code: "parent_child_mismatch" })
  const result = await coordinator.collect({ parentSessionID: parent.sessionID, childSessionID, wait: true })
  expect(result).toMatchObject({ status: "failed", failureCode: "no_response_after_10_attempts" })
  releaseChild()
  await new Promise((resolve) => setTimeout(resolve, 5))
  expect(events.filter((event) => event.type === "subagent.failed")).toHaveLength(1)
  expect((await coordinator.get(childSessionID))?.result).toEqual(result)
})

test("finalizes a silent child when cancellation does not return", async () => {
  const fixture = createFixture()
  const parent = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const coordinator = createNexumSubagentCoordinator({
    store: fixture.store,
    messageStore: fixture.messageStore,
    events: {
      publish: async (event) => { fixture.events.push(event as RuntimeEvent) },
      lastSequence: () => 0,
    },
    responseWindowMs: 1,
    maxMissedAttempts: 1,
    runner: {
      ...fixture.runner,
      async run(input) {
        await fixture.sessions.setStatus(input.sessionID, "running")
        await new Promise<void>(() => undefined)
        return (await fixture.sessions.get(input.sessionID))!
      },
      async cancel() {
        await new Promise<void>(() => undefined)
        return (await fixture.sessions.get(parent.sessionID))!
      },
    },
  })

  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "silent", text: "等待响应", mode: "one_shot" })
  await expect(withTimeout(waitForStatus(coordinator, receipt.childSessionID, "failed"), 100)).resolves.toBeUndefined()
  expect((await coordinator.get(receipt.childSessionID))?.result).toMatchObject({
    childSessionID: receipt.childSessionID,
    status: "failed",
    failureCode: "no_response_after_10_attempts",
  })
})

test("returns explicit cancellation while the runner cancel is pending", async () => {
  const fixture = createFixture()
  const parent = await fixture.sessions.create({ directory: "/tmp/nexum-parent", name: "parent" })
  const coordinator = createNexumSubagentCoordinator({
    store: fixture.store,
    messageStore: fixture.messageStore,
    events: { publish: async (event) => { fixture.events.push(event as RuntimeEvent) } },
    runner: {
      ...fixture.runner,
      async run(input) {
        await fixture.sessions.setStatus(input.sessionID, "running")
        await new Promise<void>(() => undefined)
        return (await fixture.sessions.get(input.sessionID))!
      },
      async cancel() {
        await new Promise<void>(() => undefined)
        return (await fixture.sessions.get(parent.sessionID))!
      },
    },
  })

  const receipt = await coordinator.spawn({ parentSessionID: parent.sessionID, name: "slow", text: "取消慢任务", mode: "continuable" })
  await waitForStatus(coordinator, receipt.childSessionID, "running")
  await expect(withTimeout(coordinator.cancel(receipt.childSessionID), 50)).resolves.toMatchObject({ status: "cancelled" })
  expect((await coordinator.get(receipt.childSessionID))?.status).toBe("cancelled")
})

async function waitForStatus(store: { get: (childSessionID: string) => Promise<NexumSubagentEntry | undefined> }, childSessionID: string, status: NexumSubagentEntry["status"]): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if ((await store.get(childSessionID))?.status === status) return
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  throw new Error(`子代理未进入 ${status}`)
}

async function waitForSettlementStatus(
  store: { get: (childSessionID: string) => Promise<NexumSubagentEntry | undefined> },
  childSessionID: string,
  status: NonNullable<NexumSubagentEntry["settlement"]>["continuationStatus"],
): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if ((await store.get(childSessionID))?.settlement?.continuationStatus === status) return
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  throw new Error(`结算未进入 ${status}`)
}

async function waitForSettlementStatusEventually(
  coordinator: NexumSubagentCoordinator,
  childSessionID: string,
  status: NonNullable<NexumSubagentEntry["settlement"]>["continuationStatus"],
): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if ((await coordinator.get(childSessionID))?.settlement?.continuationStatus === status) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error(`结算未进入 ${status}`)
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`等待超过 ${timeoutMs}ms`)), timeoutMs)),
  ])
}

async function waitForClosed(store: { get: (childSessionID: string) => Promise<NexumSubagentEntry | undefined> }, childSessionID: string): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if ((await store.get(childSessionID))?.closedAt) return
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  throw new Error("子代理未关闭")
}

async function waitForEvent(events: readonly RuntimeEvent[], type: string): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (events.some((event) => event.type === type)) return
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  throw new Error(`未收到 ${type}`)
}

function createInterruptedEntry(parentSessionID: string, childSessionID: string, name: string): NexumSubagentEntry {
  return {
    parentSessionID,
    childSessionID,
    name,
    mode: "continuable",
    status: "running",
    depth: 1,
    createdAt: "2026-12-06T00:00:00.000Z",
    updatedAt: "2026-12-06T00:00:01.000Z",
    lastExecutionID: "execution_recover",
  }
}

import { expect, test } from "bun:test"
import type { NexumCodingLoop, RuntimeEvent } from "@nexum/core"
import { createNexumSessionService } from "../../nexum-core/test/test-ports.ts"
import { createInMemoryMessageStore } from "../../nexum-persistence/src/message-store.ts"
import { createInMemorySubagentStore } from "../../nexum-persistence/src/subagent-store.ts"
import { createNexumLocalForkAdapter } from "../src/local-fork-adapter.ts"
import { createNexumSubagentRuntime } from "../src/subagent-runtime.ts"
import type { NexumLocalForkAdapter } from "../src/local-fork-adapter.ts"

function createLoop(sessions: ReturnType<typeof createNexumSessionService>): NexumCodingLoop {
  return {
    async run(input) {
      await sessions.setStatus(input.sessionID, "running")
      return sessions.setStatus(input.sessionID, "completed")
    },
    async cancel(sessionID) {
      return sessions.setStatus(sessionID, "cancelled")
    },
  }
}

test("LocalForkAdapter 保留子代理生命周期、父 Session 结果通知和权限端口", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const parent = await sessions.create({ directory: "/tmp/nexum-local-fork", name: "parent" })
  const events: RuntimeEvent[] = []
  const messageStore = createInMemoryMessageStore()
  const coordinator = createNexumSubagentRuntime({
    store: createInMemorySubagentStore(),
    sessions,
    messageStore,
    events: { publish: async (event) => { events.push(event) } },
    codingLoop: () => createLoop(sessions),
  })
  const adapter = createNexumLocalForkAdapter({ coordinator })

  const receipt = await adapter.spawn({ parentSessionID: parent.sessionID, name: "worker", text: "执行任务" })
  await waitForTerminal(adapter, receipt.childSessionID)
  const result = await adapter.collect({ parentSessionID: parent.sessionID, childSessionID: receipt.childSessionID })

  expect(adapter.descriptor).toMatchObject({ id: "local-fork", adapterID: "local-fork", transport: "in_process" })
  expect(result.status).toBe("completed")
  expect(events.map((event) => event.type)).toEqual(["subagent.started", "subagent.completed", "subagent.review.ready", "subagent.result.ready"])
  expect(await messageStore.load(parent.sessionID)).toMatchObject([
    { role: "user", source: "runtime", sourceID: expect.stringContaining("runtime:subagent-settlement:") },
  ])
  expect(adapter.coordinator).toBe(coordinator)
  expect(adapter.listPermissions).toBe(coordinator.listPermissions)
  expect(adapter.replyPermission).toBe(coordinator.replyPermission)
})

test("LocalForkAdapter 保留 fork 历史和父级并发激活语义", async () => {
  const sessions = createNexumSessionService({ directoryValidator: { async validate() {} } })
  const parent = await sessions.create({ directory: "/tmp/nexum-local-fork", name: "parent" })
  const messageStore = createInMemoryMessageStore()
  await messageStore.save(parent.sessionID, [{ role: "user", content: "父任务上下文" }])
  const coordinator = createNexumSubagentRuntime({
    store: createInMemorySubagentStore(),
    sessions,
    messageStore,
    events: { publish: async () => undefined },
    codingLoop: () => createLoop(sessions),
  })
  const adapter = createNexumLocalForkAdapter({ coordinator })

  const [first, second] = await Promise.all([
    adapter.spawn({ parentSessionID: parent.sessionID, name: "first", text: "第一项" }),
    adapter.spawn({ parentSessionID: parent.sessionID, name: "second", text: "第二项" }),
  ])
  const forked = await adapter.fork({ parentSessionID: parent.sessionID, name: "forked", text: "复制上下文" })
  await Promise.all([
    waitForTerminal(adapter, first.childSessionID),
    waitForTerminal(adapter, second.childSessionID),
    waitForTerminal(adapter, forked.childSessionID),
  ])

  expect(new Set([first.childSessionID, second.childSessionID, forked.childSessionID]).size).toBe(3)
  expect(await adapter.list(parent.sessionID)).toHaveLength(3)
  expect(await messageStore.load(forked.childSessionID)).toEqual([{ role: "user", content: "父任务上下文" }])
})

async function waitForTerminal(adapter: Pick<NexumLocalForkAdapter, "get">, childSessionID: string): Promise<void> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const entry = await adapter.get(childSessionID)
    if (entry?.status === "completed" || entry?.status === "failed") return
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  throw new Error("本地 fork 子代理没有完成")
}

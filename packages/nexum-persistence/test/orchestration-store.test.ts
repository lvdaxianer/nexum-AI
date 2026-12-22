import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { NexumOrchestrationExecution } from "@nexum/core"
import { createFileOrchestrationStore, createInMemoryOrchestrationStore } from "../src/orchestration-store.ts"

const directories: string[] = []

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

const execution: NexumOrchestrationExecution = {
  planID: "plan-1",
  parentExecution: { sessionID: "session-1", executionID: "execution-1" },
  strategy: "single",
  state: "running",
  plan: {
    schemaVersion: "1",
    planID: "plan-1",
    parentExecution: { sessionID: "session-1", executionID: "execution-1" },
    strategy: "single",
    worktreePolicy: "isolated",
    state: "proposed",
    tasks: [{
      id: "task-1",
      title: "实现任务",
      description: "实现任务",
      dependsOn: [],
      parallelizable: true,
      inputs: [],
      outputs: [],
      acceptanceCriteria: [],
      priority: "medium",
    }],
    delegations: [{
      id: "delegation-1",
      name: "执行 Agent",
      mission: "执行任务",
      taskIDs: ["task-1"],
      scope: [],
      dependsOn: [],
      deliverables: [],
      acceptanceCriteria: [],
      state: "queued",
    }],
  },
  delegations: [{ id: "delegation-1", state: "running", idempotencyKey: "plan-1:delegation-1" }],
  createdAt: "2026-12-20T00:00:00.000Z",
  updatedAt: "2026-12-20T00:00:00.000Z",
}

test("claims a plan atomically and rejects a conflicting fingerprint", async () => {
  const store = createInMemoryOrchestrationStore()
  const first = await store.claim({ planID: execution.planID, fingerprint: "fingerprint-1", execution })
  const repeated = await store.claim({ planID: execution.planID, fingerprint: "fingerprint-1", execution })
  const conflict = await store.claim({ planID: execution.planID, fingerprint: "fingerprint-2", execution })

  expect(first).toMatchObject({ created: true, conflict: false })
  expect(repeated).toMatchObject({ created: false, conflict: false })
  expect(conflict).toMatchObject({ created: false, conflict: true })
})

test("rejects an orchestration snapshot that reuses an old version", async () => {
  const store = createInMemoryOrchestrationStore()
  await store.claim({ planID: execution.planID, fingerprint: "fingerprint-1", execution })
  const next = { ...execution, version: 2, updatedAt: "2026-12-20T00:01:00.000Z" }
  await store.update({ planID: execution.planID, fingerprint: "fingerprint-1", execution: next })

  await expect(store.update({ planID: execution.planID, fingerprint: "fingerprint-1", execution: next })).rejects.toThrow("版本冲突")
})

test("reopens file state, updates lifecycle, and deletes all plans for a session", async () => {
  const directory = await mkdtemp(join(tmpdir(), "nexum-orchestration-store-"))
  directories.push(directory)
  const filePath = join(directory, "orchestration.json")
  const first = createFileOrchestrationStore({ filePath })
  await first.claim({ planID: execution.planID, fingerprint: "fingerprint-1", execution })
  await first.update({
    planID: execution.planID,
    fingerprint: "fingerprint-1",
    execution: { ...execution, state: "completed", updatedAt: "2026-12-20T00:01:00.000Z" },
  })

  const reopened = createFileOrchestrationStore({ filePath })
  await expect(reopened.get(execution.planID)).resolves.toMatchObject({ execution: { state: "completed" } })
  await reopened.deleteSession("session-1")
  await expect(reopened.list()).resolves.toHaveLength(0)
})

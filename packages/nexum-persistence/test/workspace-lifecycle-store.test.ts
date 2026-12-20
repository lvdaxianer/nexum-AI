import { expect, test } from "bun:test"
import { createInMemoryWorkspaceLifecycleStores, NexumWorkspaceLifecycleStoreError } from "../src/workspace-lifecycle-store.ts"

test("creates an idempotent todo work item and restores a lifecycle snapshot", async () => {
  const stores = createInMemoryWorkspaceLifecycleStores()
  const first = await stores.workItems.create({ kind: "todo", title: "验证 worktree", requestID: "todo-request-001" })
  const duplicate = await stores.workItems.create({ kind: "todo", title: "不同标题", requestID: "todo-request-001" })

  expect(duplicate).toEqual(first)
  expect(await stores.workItems.list()).toHaveLength(1)

  const mission = await stores.missions.create({ workItemID: first.workItemID, objective: "验证隔离目录", requestID: "mission-request-001" })
  const attempt = await stores.attempts.create({ missionID: mission.missionID, requestID: "attempt-request-001" })
  await stores.workspaces.create({
    workItemID: first.workItemID,
    missionID: mission.missionID,
    attemptID: attempt.attemptID,
    backend: "filesystem",
    path: "/tmp/nexum-workspace-001",
    requestID: "workspace-request-001",
  })

  const restored = createInMemoryWorkspaceLifecycleStores({ snapshot: await stores.snapshot() })
  expect(await restored.workItems.get(first.workItemID)).toEqual(first)
  expect(await restored.missions.list()).toHaveLength(1)
  expect(await restored.attempts.list()).toHaveLength(1)
  expect(await restored.workspaces.list()).toHaveLength(1)
})

test("updates a lifecycle record and returns a stable not-found error", async () => {
  const stores = createInMemoryWorkspaceLifecycleStores()
  const item = await stores.workItems.create({ kind: "issue", title: "缺陷", requestID: "todo-request-002" })
  const updated = await stores.workItems.update(item.workItemID, { status: "in_progress" })

  expect(updated.status).toBe("in_progress")
  await expect(stores.workItems.get("missing")).resolves.toBeUndefined()
  await expect(stores.workItems.update("missing", { status: "completed" })).rejects.toMatchObject({
    code: "not_found",
  } satisfies Partial<NexumWorkspaceLifecycleStoreError>)
})

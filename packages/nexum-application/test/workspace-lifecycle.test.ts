import { expect, test } from "bun:test"
import { createInMemoryWorkspaceLifecycleStores } from "@nexum/persistence-memory"
import { createNexumWorkspaceLifecycleService } from "../src/workspace-lifecycle.ts"

test("runs a Todo through workspace lifecycle and publishes ordered events", async () => {
  const events: { readonly type: string; readonly data: Record<string, unknown> }[] = []
  const service = createNexumWorkspaceLifecycleService({
    stores: createInMemoryWorkspaceLifecycleStores(),
    publish: async (event) => {
      events.push(event)
    },
  })
  const todo = await service.createTodo({ title: "验证 worktree", requestID: "todo-service-001", sessionID: "session_001" })
  const workspace = await service.requestWorkspace({
    attemptID: todo.attempt.attemptID,
    backend: "filesystem",
    path: "/tmp/nexum-workspace-001",
    requestID: "workspace-service-001",
  })

  await service.provisionWorkspace(workspace.workspaceID, { baselineRevision: "filesystem" })
  await service.startWorkspace(workspace.workspaceID)
  await service.completeTask(workspace.workspaceID)
  await service.requestIntegration(workspace.workspaceID)
  await service.completeIntegration(workspace.workspaceID, "integrated-revision-001")
  await service.requestCleanup(workspace.workspaceID)
  const cleaned = await service.completeCleanup(workspace.workspaceID)

  expect(cleaned.status).toBe("cleaned")
  expect(cleaned.cleanupStatus).toBe("cleaned")
  expect(events.map((event) => event.type)).toEqual([
    "work-item.created",
    "mission.created",
    "workspace.requested",
    "workspace.provisioning",
    "workspace.ready",
    "workspace.started",
    "work-item.status.changed",
    "mission.started",
    "workspace.task.completed",
    "workspace.review.requested",
    "work-item.status.changed",
    "workspace.integration.requested",
    "workspace.integration.completed",
    "work-item.status.changed",
    "mission.completed",
    "workspace.cleanup.requested",
    "workspace.cleaned",
  ])
  expect(events.at(-1)?.data).toMatchObject({
    workItemID: todo.workItem.workItemID,
    missionID: todo.mission.missionID,
    attemptID: todo.attempt.attemptID,
    workspaceID: workspace.workspaceID,
    status: "cleaned",
  })
})

test("rejects cleanup before the workspace reaches a safe terminal boundary", async () => {
  const service = createNexumWorkspaceLifecycleService({ stores: createInMemoryWorkspaceLifecycleStores() })
  const todo = await service.createTodo({ title: "状态门禁", requestID: "todo-service-002" })
  const workspace = await service.requestWorkspace({
    attemptID: todo.attempt.attemptID,
    backend: "git",
    path: "/tmp/nexum-workspace-002",
    requestID: "workspace-service-002",
  })

  await expect(service.requestCleanup(workspace.workspaceID)).rejects.toMatchObject({
    code: "workspace_invalid_transition",
  })
})

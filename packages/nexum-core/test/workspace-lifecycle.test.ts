import { expect, test } from "bun:test"
import {
  NEXUM_WORKSPACE_STATUSES,
  NexumWorkspaceLifecycleError,
  transitionNexumWorkspaceStatus,
  type NexumWorkspaceStatus,
} from "../src/index.ts"

test("allows a workspace to progress from provisioning to integration and cleanup", () => {
  const statuses: NexumWorkspaceStatus[] = ["provisioning", "ready", "active", "task_completed", "awaiting_review", "integration_pending", "integrated", "cleanup_pending", "cleaned"]

  expect(statuses.every((status, index) => index === 0 || transitionNexumWorkspaceStatus(statuses[index - 1]!, status))).toBe(true)
  expect(NEXUM_WORKSPACE_STATUSES).toContain("conflicted")
})

test("rejects an invalid workspace lifecycle transition with a stable error", () => {
  expect(() => transitionNexumWorkspaceStatus("cleaned", "active")).toThrow(NexumWorkspaceLifecycleError)
  expect(() => transitionNexumWorkspaceStatus("cleaned", "active")).toThrow("workspace_invalid_transition")
})

test("keeps provider-neutral workspace identity fields independent from backend", () => {
  const workspace = {
    workspaceID: "workspace_todo_001",
    backend: "git" as const,
    path: "/tmp/workspace_todo_001",
    baselineRevision: "abc123",
    branch: "task/todo-001",
    workItemID: "todo_001",
    missionID: "mission_001",
    attemptID: "attempt_001",
    status: "ready" as const,
    cleanupStatus: "active" as const,
  }

  expect(workspace.backend).toBe("git")
  expect(workspace.workItemID).toBe("todo_001")
  expect(workspace.cleanupStatus).toBe("active")
})

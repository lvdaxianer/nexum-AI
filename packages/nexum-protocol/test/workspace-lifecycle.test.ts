import { expect, test } from "bun:test"
import { NEXUM_EVENT_TYPES, type NexumEvent } from "../src/index.js"

test("declares the complete workspace lifecycle event vocabulary", () => {
  expect(NEXUM_EVENT_TYPES).toContain("work-item.created")
  expect(NEXUM_EVENT_TYPES).toContain("work-item.status.changed")
  expect(NEXUM_EVENT_TYPES).toContain("mission.created")
  expect(NEXUM_EVENT_TYPES).toContain("mission.started")
  expect(NEXUM_EVENT_TYPES).toContain("mission.completed")
  expect(NEXUM_EVENT_TYPES).toContain("mission.failed")
  expect(NEXUM_EVENT_TYPES).toContain("workspace.requested")
  expect(NEXUM_EVENT_TYPES).toContain("workspace.provisioning")
  expect(NEXUM_EVENT_TYPES).toContain("workspace.ready")
  expect(NEXUM_EVENT_TYPES).toContain("workspace.started")
  expect(NEXUM_EVENT_TYPES).toContain("workspace.task.completed")
  expect(NEXUM_EVENT_TYPES).toContain("workspace.review.requested")
  expect(NEXUM_EVENT_TYPES).toContain("workspace.integration.requested")
  expect(NEXUM_EVENT_TYPES).toContain("workspace.integration.completed")
  expect(NEXUM_EVENT_TYPES).toContain("workspace.integration.conflicted")
  expect(NEXUM_EVENT_TYPES).toContain("workspace.cleanup.requested")
  expect(NEXUM_EVENT_TYPES).toContain("workspace.cleaned")
  expect(NEXUM_EVENT_TYPES).toContain("workspace.failed")
})

test("correlates workspace lifecycle events without exposing execution content", () => {
  const event: NexumEvent<"workspace.ready"> = {
    eventID: "event_workspace_ready_001",
    runID: "run_001",
    type: "workspace.ready",
    sessionID: "session_001",
    sequence: 4,
    occurredAt: "2026-12-20T00:00:00.000Z",
    data: {
      workItemID: "todo_001",
      missionID: "mission_001",
      attemptID: "attempt_001",
      workspaceID: "workspace_001",
      childSessionID: "child_001",
      backend: "git",
      status: "ready",
      path: "/tmp/workspace_001",
      branch: "nexum/todo_001",
      baselineRevision: "abc123",
    },
  }

  expect(event.data).toMatchObject({
    workItemID: "todo_001",
    missionID: "mission_001",
    attemptID: "attempt_001",
    workspaceID: "workspace_001",
    childSessionID: "child_001",
    backend: "git",
    status: "ready",
  })
  expect(event.data).not.toHaveProperty("prompt")
  expect(event.data).not.toHaveProperty("toolResult")
})

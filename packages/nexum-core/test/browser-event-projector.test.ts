import { expect, test } from "bun:test"
import { projectNexumBrowserEvent } from "../src/browser-event-projector.ts"
import type { BrowserEvent } from "@nexum/protocol"

test("Browser event projector 保留 Session/Workspace/Task/Dispatch/trace 关联", () => {
  const event: BrowserEvent = {
    eventID: "browser-event-001",
    type: "browser.screenshot.created",
    sequence: 7,
    occurredAt: "2026-12-20T00:00:00.000Z",
    browserSessionID: "browser-session-001",
    workspaceID: "workspace_001",
    ownerSessionID: "session_001",
    pageID: "browser-page-001",
    taskID: "task_001",
    dispatchID: "dispatch_001",
    correlationID: "correlation_001",
    traceId: "trace_001",
    data: { kind: "screenshot", artifact: { id: "artifact-001", browserSessionID: "browser-session-001", kind: "screenshot", mediaType: "image/png", contentRef: "browser://artifact-001", createdAt: "2026-12-20T00:00:00.000Z" } },
  }

  expect(projectNexumBrowserEvent(event)).toEqual({
    eventID: "browser-event-001",
    type: "browser.screenshot.created",
    sessionID: "session_001",
    sequence: 7,
    occurredAt: "2026-12-20T00:00:00.000Z",
    traceId: "trace_001",
    workflowId: "dispatch_001",
    data: {
      browserSessionID: "browser-session-001",
      workspaceID: "workspace_001",
      ownerSessionID: "session_001",
      pageID: "browser-page-001",
      taskID: "task_001",
      dispatchID: "dispatch_001",
      correlationID: "correlation_001",
      kind: "screenshot",
      artifact: { id: "artifact-001", browserSessionID: "browser-session-001", kind: "screenshot", mediaType: "image/png", contentRef: "browser://artifact-001", createdAt: "2026-12-20T00:00:00.000Z" },
    },
  })
})

import type { BrowserEvent } from "@nexum/protocol"
import type { RuntimeEvent } from "./index.js"

export function projectNexumBrowserEvent(event: BrowserEvent): RuntimeEvent {
  return {
    eventID: event.eventID,
    type: event.type,
    sessionID: event.ownerSessionID ?? event.browserSessionID,
    sequence: event.sequence,
    occurredAt: event.occurredAt,
    ...(event.traceId ? { traceId: event.traceId } : {}),
    ...(event.dispatchID ? { workflowId: event.dispatchID } : {}),
    data: {
      browserSessionID: event.browserSessionID,
      workspaceID: event.workspaceID,
      ...(event.ownerSessionID ? { ownerSessionID: event.ownerSessionID } : {}),
      ...(event.pageID ? { pageID: event.pageID } : {}),
      ...(event.taskID ? { taskID: event.taskID } : {}),
      ...(event.dispatchID ? { dispatchID: event.dispatchID } : {}),
      ...(event.correlationID ? { correlationID: event.correlationID } : {}),
      ...event.data,
    },
  }
}

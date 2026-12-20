import type {
  NexumBrowserArtifactStore,
  NexumBrowserBackend,
  NexumBrowserController,
  NexumBrowserEventSink,
  NexumBrowserPermissionPolicy,
} from "@nexum/core"
import type { BrowserEvent } from "@nexum/protocol"
import { createNexumBrowserArtifactStore, createNexumBrowserController } from "@nexum/core"

export interface NexumApplicationBrowserRuntimeOptions {
  readonly backend: NexumBrowserBackend
  readonly artifactStore?: NexumBrowserArtifactStore
  readonly permission?: NexumBrowserPermissionPolicy
  readonly events?: NexumBrowserEventSink
  readonly now?: () => string
}

export interface NexumApplicationBrowserRuntime {
  readonly backend: NexumBrowserBackend
  readonly artifactStore: NexumBrowserArtifactStore
  readonly controller: NexumBrowserController
  readonly closeOwnerSession: (ownerSessionID: string) => Promise<void>
  readonly close: () => Promise<void>
}

export function createNexumApplicationBrowserRuntime(options: NexumApplicationBrowserRuntimeOptions): NexumApplicationBrowserRuntime {
  const artifactStore = options.artifactStore ?? createNexumBrowserArtifactStore()
  const controller = createNexumBrowserController({
    backend: options.backend,
    ...(options.permission ? { permission: options.permission } : {}),
    ...(options.events ? { events: options.events } : {}),
    ...(options.now ? { now: options.now } : {}),
  })
  return {
    backend: options.backend,
    artifactStore,
    controller,
    closeOwnerSession: async (ownerSessionID) => {
      const owned = controller.listSessions().filter((session) => session.ownerSessionID === ownerSessionID && session.status !== "closed")
      await Promise.all(owned.map((session) => controller.closeSession(session.id, { callerSessionID: ownerSessionID })))
    },
    close: async () => {
      await Promise.all(controller.listSessions().filter((session) => session.status !== "closed").map((session) => controller.closeSession(session.id, { callerSessionID: session.ownerSessionID })))
      await options.backend.closeSession("__nexum_browser_runtime_close__").catch(() => {})
    },
  }
}

export function createNexumBrowserRuntimeEventSink(events: { readonly publish: (event: {
  readonly eventID?: string
  readonly type: string
  readonly sessionID: string
  readonly sequence: number
  readonly occurredAt?: string
  readonly traceId?: string
  readonly workflowId?: string
  readonly data?: Record<string, unknown>
}) => Promise<void> }): NexumBrowserEventSink {
  return {
    publish: async (event: BrowserEvent) => events.publish({
      eventID: event.eventID,
      type: event.type,
      sessionID: event.ownerSessionID ?? event.browserSessionID,
      sequence: event.sequence,
      occurredAt: event.occurredAt,
      traceId: event.traceId,
      workflowId: event.dispatchID,
      data: { browserSessionID: event.browserSessionID, workspaceID: event.workspaceID, ...(event.pageID ? { pageID: event.pageID } : {}), ...event.data },
    }),
  }
}

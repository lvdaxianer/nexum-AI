import type {
  BrowserAction,
  BrowserActionResult,
  BrowserEvent,
  BrowserObservation,
  BrowserPage,
  BrowserSession,
} from "@nexum/protocol"
import type { NexumBrowserEventSink } from "./browser-port.js"

export interface NexumBrowserEventPublisher {
  readonly session: (session: BrowserSession, type: "browser.session.created" | "browser.session.closed") => Promise<void>
  readonly page: (session: BrowserSession, page: BrowserPage, type: "browser.page.created" | "browser.page.navigated" | "browser.page.closed") => Promise<void>
  readonly observation: (session: BrowserSession, observation: BrowserObservation) => Promise<void>
  readonly action: (
    session: BrowserSession,
    page: BrowserPage,
    action: BrowserAction,
    type: "browser.action.started" | "browser.action.completed" | "browser.action.failed",
    result?: BrowserActionResult,
  ) => Promise<void>
}

export function createNexumBrowserEventPublisher(input: {
  readonly sink?: NexumBrowserEventSink
  readonly now: () => string
  readonly createID: (prefix: string) => string
}): NexumBrowserEventPublisher {
  const sequences = new Map<string, number>()
  return {
    session: (session, type) => publish({
      ...base(session),
      type,
      data: { backend: session.backend, status: session.status },
    }),
    page: (session, page, type) => publish({
      ...base(session, page.id),
      type,
      data: { url: page.url, ...(page.title ? { title: page.title } : {}), status: page.status },
    }),
    observation: (session, observation) => publish({
      ...base(session, observation.pageID),
      type: "browser.page.observed",
      data: {
        observationID: observation.observationID,
        revision: observation.revision,
        url: observation.url,
        elementCount: observation.elementRefs.length,
        ...(observation.screenshotRef ? { screenshotRef: observation.screenshotRef } : {}),
        ...(observation.domRef ? { domRef: observation.domRef } : {}),
      },
    }),
    action: (session, page, action, type, result) => publish({
      ...base(session, page.id),
      type,
      data: {
        actionID: action.actionID,
        actionType: action.type,
        ...(result?.status ? { status: result.status } : {}),
        ...(result?.error?.code ? { errorCode: result.error.code } : {}),
      },
    }),
  }

  function base(session: BrowserSession, pageID?: string) {
    return {
      browserSessionID: session.id,
      workspaceID: session.workspaceID,
      ...(session.ownerSessionID ? { ownerSessionID: session.ownerSessionID } : {}),
      ...(pageID ? { pageID } : {}),
    }
  }

  async function publish(event: Omit<BrowserEvent, "eventID" | "sequence" | "occurredAt">): Promise<void> {
    if (!input.sink) return
    const sequence = (sequences.get(event.browserSessionID) ?? 0) + 1
    sequences.set(event.browserSessionID, sequence)
    await input.sink.publish({
      ...event,
      eventID: input.createID("browser-event"),
      sequence,
      occurredAt: input.now(),
    } as BrowserEvent)
  }
}

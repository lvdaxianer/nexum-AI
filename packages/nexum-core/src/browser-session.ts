import type { BrowserActionResult, BrowserObservation, BrowserPage, BrowserSession } from "@nexum/protocol"

export type NexumBrowserSessionState = {
  readonly sessions: Map<string, BrowserSession>
  readonly pages: Map<string, BrowserPage>
  readonly observations: Map<string, BrowserObservation>
  readonly actionResults: Map<string, BrowserActionResult>
}

export function createNexumBrowserSessionState(): NexumBrowserSessionState {
  return {
    sessions: new Map(),
    pages: new Map(),
    observations: new Map(),
    actionResults: new Map(),
  }
}

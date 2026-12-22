import type { BrowserDiagnostic, BrowserEvent } from "@nexum/protocol"
import type { NexumBrowserArtifactStore } from "./browser-artifact.js"

export type NexumBrowserDebugBundle = {
  readonly browserSessionID: string
  readonly createdAt: string
  readonly events: readonly BrowserEvent[]
  readonly diagnostics: readonly BrowserDiagnostic[]
  readonly artifacts: readonly string[]
}

export function createNexumBrowserDebugBundle(input: {
  readonly browserSessionID: string
  readonly events: readonly BrowserEvent[]
  readonly diagnostics?: readonly BrowserDiagnostic[]
  readonly artifactStore?: NexumBrowserArtifactStore
  readonly maxEvents?: number
}): Promise<NexumBrowserDebugBundle> {
  const maxEvents = Math.max(1, Math.floor(input.maxEvents ?? 500))
  return (input.artifactStore ? input.artifactStore.list(input.browserSessionID) : Promise.resolve([])).then((artifacts) => ({
    browserSessionID: input.browserSessionID,
    createdAt: new Date().toISOString(),
    events: input.events.slice(-maxEvents),
    diagnostics: (input.diagnostics ?? []).slice(-maxEvents),
    artifacts: artifacts.map((artifact) => artifact.contentRef),
  }))
}

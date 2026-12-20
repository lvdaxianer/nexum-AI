import { createHash } from "node:crypto"
import type { BrowserArtifact } from "@nexum/protocol"
import { NexumBrowserError } from "./browser-port.js"

export type NexumBrowserArtifactContent = string | Uint8Array

export type NexumBrowserArtifactInput = {
  readonly browserSessionID: string
  readonly pageID?: string
  readonly kind: BrowserArtifact["kind"]
  readonly mediaType: string
  readonly content: NexumBrowserArtifactContent
  readonly summary?: string
}

export type NexumBrowserArtifactRecord = BrowserArtifact & {
  readonly content: NexumBrowserArtifactContent
}

export interface NexumBrowserArtifactStore {
  readonly save: (input: NexumBrowserArtifactInput) => Promise<BrowserArtifact>
  readonly get: (artifactID: string) => Promise<NexumBrowserArtifactRecord | undefined>
  readonly list: (browserSessionID: string) => Promise<readonly BrowserArtifact[]>
}

export interface NexumBrowserArtifactStoreOptions {
  readonly maxBytes?: number
  readonly now?: () => string
}

export function createNexumBrowserArtifactStore(options: NexumBrowserArtifactStoreOptions = {}): NexumBrowserArtifactStore {
  const maxBytes = options.maxBytes ?? 5 * 1024 * 1024
  const now = options.now ?? (() => new Date().toISOString())
  const records = new Map<string, NexumBrowserArtifactRecord>()
  return {
    save: async (input) => {
      const byteLength = byteLengthOf(input.content)
      if (byteLength > maxBytes) throw new NexumBrowserError("browser_artifact_limit_exceeded", "Browser Artifact 超出大小限制")
      const id = `browser-artifact-${crypto.randomUUID()}`
      const artifact: BrowserArtifact = {
        id,
        browserSessionID: input.browserSessionID,
        ...(input.pageID ? { pageID: input.pageID } : {}),
        kind: input.kind,
        mediaType: input.mediaType,
        contentRef: `browser://${id}`,
        digest: createHash("sha256").update(input.content).digest("hex"),
        byteLength,
        ...(input.summary ? { summary: input.summary } : {}),
        createdAt: now(),
      }
      records.set(id, { ...artifact, content: input.content })
      return artifact
    },
    get: async (artifactID) => {
      const record = records.get(artifactID)
      return record ? { ...record } : undefined
    },
    list: async (browserSessionID) => [...records.values()]
      .filter((record) => record.browserSessionID === browserSessionID)
      .map(({ content: _content, ...artifact }) => artifact),
  }
}

function byteLengthOf(content: NexumBrowserArtifactContent): number {
  return typeof content === "string" ? Buffer.byteLength(content, "utf8") : content.byteLength
}

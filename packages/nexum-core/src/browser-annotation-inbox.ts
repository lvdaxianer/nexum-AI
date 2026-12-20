import type { NexumBrowserAnnotation } from "./browser-annotation.js"
import { toNexumBrowserAnnotationAttachment } from "./browser-annotation.js"

export type NexumBrowserAnnotationQueueEntry = {
  readonly id: string
  readonly sessionID: string
  readonly annotation: NexumBrowserAnnotation
  readonly status: "pending" | "cancelled"
  readonly createdAt: string
}

export interface NexumBrowserAnnotationQueue {
  readonly enqueue: (sessionID: string, annotations: readonly NexumBrowserAnnotation[]) => readonly NexumBrowserAnnotationQueueEntry[]
  readonly pending: (sessionID: string) => readonly NexumBrowserAnnotationQueueEntry[]
  readonly send: (sessionID: string, deliver: (attachment: Record<string, unknown>) => Promise<void>) => Promise<readonly string[]>
  readonly cancel: (sessionID: string, annotationID?: string) => void
  readonly snapshot: () => readonly NexumBrowserAnnotationQueueEntry[]
}

export function createNexumBrowserAnnotationQueue(): NexumBrowserAnnotationQueue {
  const entries = new Map<string, NexumBrowserAnnotationQueueEntry>()
  return {
    enqueue: (sessionID, annotations) => annotations.map((annotation) => {
      const entry = { id: `browser-annotation-queue-${crypto.randomUUID()}`, sessionID, annotation, status: "pending" as const, createdAt: new Date().toISOString() }
      entries.set(entry.id, entry)
      return entry
    }),
    pending: (sessionID) => [...entries.values()].filter((entry) => entry.sessionID === sessionID && entry.status === "pending"),
    send: async (sessionID, deliver) => {
      const sent: string[] = []
      for (const entry of [...entries.values()].filter((item) => item.sessionID === sessionID && item.status === "pending")) {
        await deliver(toNexumBrowserAnnotationAttachment(entry.annotation))
        sent.push(entry.id)
        entries.delete(entry.id)
      }
      return sent
    },
    cancel: (sessionID, annotationID) => {
      entries.forEach((entry) => {
        if (entry.sessionID === sessionID && (!annotationID || entry.annotation.id === annotationID)) entries.set(entry.id, { ...entry, status: "cancelled" })
      })
    },
    snapshot: () => [...entries.values()],
  }
}

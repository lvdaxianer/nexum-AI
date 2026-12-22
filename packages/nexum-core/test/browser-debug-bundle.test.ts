import { expect, test } from "bun:test"
import { createNexumBrowserArtifactStore, createNexumBrowserDebugBundle } from "../src/index.ts"
import type { BrowserEvent } from "@nexum/protocol"

test("Browser Debug Bundle 有界收集事件、诊断与可恢复 Artifact 引用", async () => {
  const store = createNexumBrowserArtifactStore()
  const artifact = await store.save({ browserSessionID: "browser-session-001", kind: "screenshot", mediaType: "image/png", content: new Uint8Array([1]) })
  const event = { eventID: "event_001", type: "browser.screenshot.created", sequence: 1, occurredAt: new Date().toISOString(), browserSessionID: "browser-session-001", workspaceID: "workspace_001", data: { kind: "screenshot" } } as BrowserEvent
  const bundle = await createNexumBrowserDebugBundle({ browserSessionID: "browser-session-001", events: [event], artifactStore: store, maxEvents: 1 })
  expect(bundle.events).toHaveLength(1)
  expect(bundle.artifacts).toEqual([artifact.contentRef])
})

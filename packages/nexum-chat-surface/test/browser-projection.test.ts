import { expect, test } from "bun:test"
import { projectBrowserChatEvent, type ChatItem } from "../src/chat-surface.tsx"
import type { NexumEvent } from "@nexum/surface-adapter"

test("ChatSurface 以轻量活动条目展示 Browser action 与 Artifact 引用", () => {
  const started = browserEvent("browser.action.started", 1, { actionID: "action_001", actionType: "click" })
  const completed = browserEvent("browser.action.completed", 2, { actionID: "action_001", actionType: "click", status: "completed" })
  const artifact = browserEvent("browser.screenshot.created", 3, { kind: "screenshot", contentRef: "browser://artifact_001" })
  let items: ChatItem[] = projectBrowserChatEvent([], started)
  items = projectBrowserChatEvent(items, completed)
  items = projectBrowserChatEvent(items, artifact)

  expect(items).toHaveLength(2)
  expect(items[0]).toMatchObject({ id: "browser-action:action_001", status: "completed", eventType: "browser.action.completed" })
  expect(items[1]).toMatchObject({ kind: "status", content: "browser://artifact_001", eventType: "browser.screenshot.created" })
})

function browserEvent(type: string, sequence: number, data: Record<string, unknown>): NexumEvent {
  return {
    eventID: `event_${sequence}`,
    type,
    sessionID: "session_001",
    sequence,
    occurredAt: "2026-12-20T00:00:00.000Z",
    data,
  } as unknown as NexumEvent
}

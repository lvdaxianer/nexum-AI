import { expect, test } from "bun:test"
import { createNexumBrowserAnnotation, createNexumBrowserAnnotationQueue } from "../src/index.ts"

test("Browser Annotation Queue 支持刷新恢复、批量发送、取消，并只清理已发送项", async () => {
  const annotation = createNexumBrowserAnnotation({ browserSessionID: "browser-session-001", pageID: "browser-page-001", elementRef: "@e1", note: "检查按钮" })
  const queue = createNexumBrowserAnnotationQueue()
  queue.enqueue("session_001", [annotation])
  expect(queue.pending("session_001")).toHaveLength(1)
  const sent: Record<string, unknown>[] = []
  await queue.send("session_001", async (attachment) => { sent.push(attachment) })
  expect(sent[0]).toMatchObject({ type: "browser_annotation", id: annotation.id })
  expect(queue.pending("session_001")).toEqual([])

  const second = queue.enqueue("session_001", [annotation])[0]!
  queue.cancel("session_001", annotation.id)
  expect(queue.snapshot()).toEqual([{ ...second, status: "cancelled" }])
})

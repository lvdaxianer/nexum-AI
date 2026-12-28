import { expect, test } from "bun:test"
import { Nexum } from "../src/index.ts"

test("cancels and releases the response reader when an SSE consumer exits early", async () => {
  let cancelCalls = 0
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode('data: {"eventID":"event_1","type":"run.phase","sessionID":"session_001","sequence":1,"data":{"phase":"running_tool"}}\n\n'))
    },
    cancel() {
      cancelCalls += 1
    },
  })
  const client = Nexum.make({
    baseUrl: "http://nexum.test",
    fetch: async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }),
  })

  const iterator = client.experimental.nexum.session.events({ sessionID: "session_001" }, { reconnectBaseDelayMs: 0 })[Symbol.asyncIterator]()
  const first = await iterator.next()
  expect(first.done).toBe(false)
  await iterator.return?.(undefined)

  expect(cancelCalls).toBe(1)
  expect(stream.locked).toBe(false)
})

import { expect, test } from "bun:test"
import { createNexumBrowserJsonCommandBridge } from "../src/commands/browser.ts"

test("Browser JSON Bridge 保持 snapshot → action → snapshot 的协议输入和输出", async () => {
  const calls: Array<{ readonly toolName: string; readonly input: Record<string, unknown> }> = []
  const bridge = createNexumBrowserJsonCommandBridge({
    execute: async (request) => {
      calls.push({ toolName: request.toolName, input: request.input })
      return { ok: true, output: JSON.stringify({ toolName: request.toolName, revision: calls.length }) }
    },
  })

  const snapshot = JSON.parse(await bridge.executeLine(JSON.stringify({ sessionID: "session_a", toolName: "browser_snapshot", input: {} }))) as { ok: boolean }
  const action = JSON.parse(await bridge.executeLine(JSON.stringify({ sessionID: "session_a", toolName: "browser_click", input: { pageID: "page_001", observationID: "observation_001", revision: 1, elementRef: "@e1" } }))) as { ok: boolean }
  const nextSnapshot = JSON.parse(await bridge.executeLine(JSON.stringify({ sessionID: "session_a", toolName: "browser_snapshot", input: { pageID: "page_001" } }))) as { ok: boolean }
  expect([snapshot.ok, action.ok, nextSnapshot.ok]).toEqual([true, true, true])
  expect(calls.map((call) => call.toolName)).toEqual(["browser_snapshot", "browser_click", "browser_snapshot"])
})

test("Browser JSON Bridge 原样回传 stale error，不把协议错误变成文本成功", async () => {
  const bridge = createNexumBrowserJsonCommandBridge({
    execute: async () => ({ ok: false, output: "Browser Observation 已过期", errorCode: "invalid_input", status: "failed" }),
  })
  const result = JSON.parse(await bridge.executeLine(JSON.stringify({ sessionID: "session_a", toolName: "browser_click", input: { revision: 1 } }))) as { ok: boolean; output: string; errorCode?: string; status?: string }
  expect(result).toEqual({ ok: false, output: "Browser Observation 已过期", errorCode: "invalid_input", status: "failed" })
})

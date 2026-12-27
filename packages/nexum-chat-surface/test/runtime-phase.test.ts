import { expect, test } from "bun:test"
import { chatStatusAfterSessionSwitch, parseChatRuntimeActivity } from "../src/runtime-phase.ts"

test("shows recovery immediately when a Session is selected", () => {
  expect(chatStatusAfterSessionSwitch("session_1")).toBe("recovering")
  expect(chatStatusAfterSessionSwitch("")).toBe("no session")
})

test("accepts safe runtime activity and ignores unknown phases", () => {
  expect(parseChatRuntimeActivity({ executionID: "exec_1", phase: "waiting_model", updatedAt: "2026-12-27T00:00:00.000Z", step: 2 })).toEqual({
    executionID: "exec_1",
    phase: "waiting_model",
    updatedAt: "2026-12-27T00:00:00.000Z",
    step: 2,
  })
  expect(parseChatRuntimeActivity({ executionID: "exec_1", phase: "future_phase", updatedAt: "2026-12-27T00:00:00.000Z" })).toBeUndefined()
  expect(parseChatRuntimeActivity({ executionID: "exec_1", phase: "waiting_model", updatedAt: "2026-12-27T00:00:00.000Z", input: "secret" })).not.toHaveProperty("input")
})

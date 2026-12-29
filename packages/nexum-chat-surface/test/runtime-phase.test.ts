import { expect, test } from "bun:test"
import { chatStatusAfterSessionSwitch, chatTaskDisplayStatusFromEvent, isActiveChatRuntimeStatus, parseChatRuntimeActivity, shouldShowInlineRuntimePhase } from "../src/runtime-phase.ts"

test("shows recovery immediately when a Session is selected", () => {
  expect(chatStatusAfterSessionSwitch("session_1")).toBe("recovering")
  expect(chatStatusAfterSessionSwitch("")).toBe("no session")
})

test("keeps an inline runtime status visible until the run finishes or live output takes over", () => {
  expect(isActiveChatRuntimeStatus("recovering")).toBe(true)
  expect(isActiveChatRuntimeStatus("completed")).toBe(false)
  expect(isActiveChatRuntimeStatus("idle")).toBe(false)

  expect(shouldShowInlineRuntimePhase({ status: "recovering", liveTailVisible: false })).toBe(true)
  expect(shouldShowInlineRuntimePhase({ status: "running", liveTailVisible: false, tail: { kind: "user", status: "completed" } })).toBe(true)
  expect(shouldShowInlineRuntimePhase({ status: "running", liveTailVisible: false, tail: { kind: "execution", status: "completed" } })).toBe(true)

  expect(shouldShowInlineRuntimePhase({ status: "completed", liveTailVisible: false })).toBe(false)
  expect(shouldShowInlineRuntimePhase({ status: "running", liveTailVisible: true })).toBe(false)
  expect(shouldShowInlineRuntimePhase({ status: "running", liveTailVisible: false, tail: { kind: "assistant", status: "streaming" } })).toBe(false)
  expect(shouldShowInlineRuntimePhase({ status: "running", liveTailVisible: false, tail: { kind: "reasoning", status: "streaming", contentLength: 20 } })).toBe(false)
  expect(shouldShowInlineRuntimePhase({ status: "running", liveTailVisible: false, tail: { kind: "status", status: "running", thinking: true } })).toBe(false)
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

test("projects goal supervisor events into distinct task display states", () => {
  expect(chatTaskDisplayStatusFromEvent("run.settled", { recovery: "goal_supervisor", reason: "verification_incomplete" })).toBe("checking")
  expect(chatTaskDisplayStatusFromEvent("session.recovery.pending", { recovery: "orchestration_waiting", reason: "required_children_active" })).toBe("continuing")
  expect(chatTaskDisplayStatusFromEvent("session.recovery.pending", { recovery: "goal_supervisor", reason: "no_progress" })).toBe("needs_attention")
  expect(chatTaskDisplayStatusFromEvent("session.completed", { goalVerified: true })).toBe("verified")
  expect(chatTaskDisplayStatusFromEvent("session.completed", {})).toBeUndefined()
  expect(chatTaskDisplayStatusFromEvent("run.completed", { goalVerified: true })).toBeUndefined()
})

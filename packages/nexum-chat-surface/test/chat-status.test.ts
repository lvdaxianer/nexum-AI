import { expect, test } from "bun:test"
import { shouldApplyChatStatusEvent, shouldReconcileTerminalState, terminalStatusFromEvent } from "../src/chat-status.ts"

test("keeps completed status after a late thinking event", () => {
  expect(terminalStatusFromEvent("run.completed")).toBe("completed")
  expect(shouldApplyChatStatusEvent("completed", "run.completed")).toBe(true)
  expect(shouldApplyChatStatusEvent("completed", "assistant.thinking")).toBe(false)
  expect(shouldApplyChatStatusEvent("completed", "assistant.reasoning")).toBe(false)
  expect(shouldApplyChatStatusEvent("completed", "assistant.text")).toBe(false)
  expect(shouldApplyChatStatusEvent("completed", "tool.request")).toBe(false)
  expect(shouldApplyChatStatusEvent("completed", "tool.result")).toBe(false)
})

test("keeps failed and cancelled statuses after late activity", () => {
  for (const status of ["failed", "cancelled"]) {
    expect(shouldApplyChatStatusEvent(status, "assistant.thinking")).toBe(false)
    expect(shouldApplyChatStatusEvent(status, "tool.result")).toBe(false)
  }
})

test("allows recovery reconciliation to adopt a non-terminal backend snapshot", () => {
  expect(shouldReconcileTerminalState("recovering", "idle")).toBe(true)
  expect(shouldReconcileTerminalState("recovering", "running")).toBe(true)
  expect(shouldReconcileTerminalState("running", "idle")).toBe(false)
  expect(shouldReconcileTerminalState("running", "completed")).toBe(true)
})

import { expect, test } from "bun:test"
import { canOfferContinueForOutcome, chatRunOutcomeFromEvent, chatRunOutcomeFromState } from "../src/run-outcome.ts"

const baseState = {
  session: { status: "completed", goalMode: false },
  canContinue: false,
  pendingPermissions: [],
  pendingQuestions: [],
  recoveryRequired: [],
}

test("pending interactions take priority over the Session lifecycle status", () => {
  expect(chatRunOutcomeFromState({ ...baseState, session: { status: "failed", goalMode: false }, pendingQuestions: [{ id: "q1" }] })).toBe("waiting_user_input")
  expect(chatRunOutcomeFromState({ ...baseState, session: { status: "failed", goalMode: false }, pendingPermissions: [{ id: "p1" }] })).toBe("waiting_permission")
})

test("projects goal supervisor events into actionable outcomes", () => {
  expect(chatRunOutcomeFromEvent("session.recovery.pending", { recovery: "goal_supervisor", reason: "verification_incomplete" }, true)).toBe("checking_goal")
  expect(chatRunOutcomeFromEvent("session.recovery.pending", { recovery: "orchestration_waiting", reason: "required_children_active" }, true)).toBe("continuing_goal")
  expect(chatRunOutcomeFromEvent("session.recovery.pending", { recovery: "goal_supervisor", reason: "no_progress" }, true)).toBe("needs_attention")
  expect(chatRunOutcomeFromEvent("session.failed", { recovery: "goal_supervisor", reason: "unrecoverable_failure" }, true)).toBe("goal_blocked")
})

test("distinguishes retryable failures from missing continuation context", () => {
  expect(chatRunOutcomeFromEvent("session.failed", { continuationAvailable: true }, false)).toBe("retryable_failure")
  expect(chatRunOutcomeFromEvent("session.failed", { continuationAvailable: false }, false)).toBe("blocked_failure")
  expect(chatRunOutcomeFromState({ ...baseState, session: { status: "failed", goalMode: false }, canContinue: true })).toBe("retryable_failure")
  expect(chatRunOutcomeFromState({ ...baseState, session: { status: "failed", goalMode: true }, canContinue: true })).toBe("goal_blocked")
})

test("goal mode never exposes a manual continue action", () => {
  expect(canOfferContinueForOutcome("retryable_failure", false)).toBe(true)
  expect(canOfferContinueForOutcome("retryable_failure", true)).toBe(false)
  expect(canOfferContinueForOutcome("blocked_failure", false)).toBe(false)
  expect(canOfferContinueForOutcome("goal_blocked", true)).toBe(false)
})

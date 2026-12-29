import { expect, test } from "bun:test"
import { decideNexumGoalSupervisor, type NexumGoalSupervisorInput } from "../src/goal-supervisor.ts"

function input(overrides: Partial<NexumGoalSupervisorInput> = {}): NexumGoalSupervisorInput {
  return {
    goalRunID: "goal_001",
    criteria: [{ id: "criterion_001", text: "测试通过", source: "planner", status: "pending" }],
    observation: {
      fingerprint: "fingerprint_001",
      cancelled: false,
      pendingOrchestration: false,
      activeChildren: 0,
      verification: { status: "incomplete", summary: "还有测试未通过", evidence: [] },
    },
    previousFingerprint: "fingerprint_000",
    noProgressCount: 0,
    ...overrides,
  }
}

test("keeps a goal running when verification is incomplete", () => {
  expect(decideNexumGoalSupervisor(input())).toMatchObject({
    type: "continue",
    reason: "verification_incomplete",
    noProgressCount: 0,
  })
})

test("allows completion only when verification passes with evidence", () => {
  expect(decideNexumGoalSupervisor(input({
    criteria: [{ id: "criterion_001", text: "测试通过", source: "explicit", status: "passed" }],
    observation: {
      fingerprint: "fingerprint_002",
      cancelled: false,
      pendingOrchestration: false,
      activeChildren: 0,
      verification: { status: "passed", summary: "测试已通过", evidence: ["bun test"] },
    },
  }))).toEqual({
    type: "completed",
    evidence: ["bun test"],
    reason: "verification_passed",
  })
})

test("stops automatic continuation after repeated unchanged observations", () => {
  expect(decideNexumGoalSupervisor(input({
    previousFingerprint: "fingerprint_001",
    noProgressCount: 2,
    maxNoProgressCount: 3,
  })).type).toBe("continue")

  expect(decideNexumGoalSupervisor(input({
    previousFingerprint: "fingerprint_001",
    noProgressCount: 3,
    maxNoProgressCount: 3,
  }))).toMatchObject({
    type: "needs_attention",
    reason: "no_progress",
  })
})

test("cancellation wins over pending work", () => {
  expect(decideNexumGoalSupervisor(input({
    observation: {
      fingerprint: "fingerprint_002",
      cancelled: true,
      pendingOrchestration: true,
      activeChildren: 1,
      verification: { status: "incomplete", summary: "仍有子任务", evidence: [] },
    },
  }))).toEqual({ type: "cancelled", reason: "user_cancelled" })
})

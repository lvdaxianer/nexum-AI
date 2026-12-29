import { expect, test } from "bun:test"
import { replayNexumGoalRun, type NexumGoalRunJournalEntry } from "../src/goal-run.ts"

test("replays a GoalRun from durable facts without duplicating its identity", () => {
  const entries: readonly NexumGoalRunJournalEntry[] = [
    {
      type: "goal.started",
      data: {
        goalRunID: "goal_001",
        sessionID: "session_001",
        promptID: "prompt_001",
        objective: "完成目标",
      },
    },
    {
      type: "goal.started",
      data: {
        goalRunID: "goal_001",
        sessionID: "session_001",
        promptID: "prompt_001",
        objective: "不应覆盖原始目标",
      },
    },
    {
      type: "goal.criteria.frozen",
      data: {
        goalRunID: "goal_001",
        criteria: [{ id: "criterion_001", text: "测试通过", source: "planner", status: "pending" }],
      },
    },
    {
      type: "goal.evidence.recorded",
      data: { goalRunID: "goal_001", evidence: ["bun test"] },
    },
    {
      type: "goal.decision",
      data: {
        goalRunID: "goal_001",
        decision: "continue",
        fingerprint: "fingerprint_001",
        noProgressCount: 1,
      },
    },
  ]

  expect(replayNexumGoalRun(entries)).toEqual({
    goalRunID: "goal_001",
    sessionID: "session_001",
    promptID: "prompt_001",
    objective: "完成目标",
    criteria: [{ id: "criterion_001", text: "测试通过", source: "planner", status: "pending" }],
    criteriaFrozen: true,
    evidence: ["bun test"],
    lastDecision: "continue",
    lastFingerprint: "fingerprint_001",
    noProgressCount: 1,
    state: "active",
  })
})

test("rejects goal facts that do not belong to the same GoalRun", () => {
  expect(() => replayNexumGoalRun([
    {
      type: "goal.started",
      data: { goalRunID: "goal_001", sessionID: "session_001", promptID: "prompt_001", objective: "完成目标" },
    },
    {
      type: "goal.evidence.recorded",
      data: { goalRunID: "goal_002", evidence: ["invalid"] },
    },
  ])).toThrow("GoalRun 事实不匹配")
})

test("does not allow frozen criteria to be overwritten or unknown decisions to be replayed", () => {
  const started = {
    type: "goal.started" as const,
    data: { goalRunID: "goal_001", sessionID: "session_001", promptID: "prompt_001", objective: "完成目标" },
  }
  const frozen = {
    type: "goal.criteria.frozen" as const,
    data: { goalRunID: "goal_001", criteria: [{ id: "criterion_001", text: "原始条件", source: "explicit" as const, status: "pending" as const }] },
  }

  expect(() => replayNexumGoalRun([
    started,
    frozen,
    { ...frozen, data: { ...frozen.data, criteria: [{ ...frozen.data.criteria[0]!, text: "篡改条件" }] } },
  ])).toThrow("criteria 已冻结")

  expect(() => replayNexumGoalRun([
    started,
    { type: "goal.criteria.frozen", data: { goalRunID: "goal_001", criteria: [] } },
    { type: "goal.criteria.frozen", data: { goalRunID: "goal_001", criteria: [] } },
  ])).toThrow("criteria 已冻结")

  expect(() => replayNexumGoalRun([
    started,
    { type: "goal.decision", data: { goalRunID: "goal_001", decision: "unknown" } },
  ])).toThrow("GoalRun decision 无效")
})

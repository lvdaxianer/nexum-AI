import type { ModelMessage } from "./index.js"
import { NexumGoalVerificationError, type NexumGoal, type NexumGoalStore, type NexumGoalVerification, type NexumGoalVerifier } from "./goal.js"

export type NexumGoalTerminalDecision = "none" | "passed" | { readonly defer: true; readonly summary: string }

export async function verifyNexumGoalTerminal(input: {
  readonly goalStore?: NexumGoalStore
  readonly verifier?: NexumGoalVerifier
  readonly sessionID: string
  readonly executionID: string
  readonly messages: readonly ModelMessage[]
  readonly signal: AbortSignal
}): Promise<NexumGoalTerminalDecision> {
  const goalStore = input.goalStore
  if (!goalStore) return "none"
  const goal = (await goalStore.list(input.sessionID)).find((item) => item.status === "created" || item.status === "active")
  if (!goal) return "none"
  if (!input.verifier) {
    const inferred = goal.successCriteria.length === 0
    await updateGoal(goalStore, goal, "blocked", {
      status: "failed",
      summary: inferred
        ? `已从目标推断临时验收清单，但未配置业务验收器；无法把模型自述视为完成：${goal.objective.slice(0, 400)}`
        : "存在成功条件，但未配置业务验收器；无法把模型自述视为完成",
      verifiedAt: new Date().toISOString(),
    }, "goal_verifier_missing", inferred ? `推断验收清单：${goal.objective.slice(0, 400)}` : undefined)
    throw new NexumGoalVerificationError(goal.goalID, "Goal 缺少业务验收器，无法确认目标完成")
  }

  const result = await input.verifier.verify({
    goal,
    sessionID: input.sessionID,
    executionID: input.executionID,
    messages: input.messages,
    signal: input.signal,
  })
  const verification = {
    status: result.status === "passed" ? "passed" as const : "failed" as const,
    summary: result.summary.slice(0, 1000),
    ...(result.evidence ? { evidence: result.evidence.map((item) => item.slice(0, 500)).slice(0, 20) } : {}),
    verifiedAt: new Date().toISOString(),
  }
  if (result.status === "passed") {
    await updateGoal(goalStore, goal, "completed", verification)
    return "passed"
  }
  if (result.status === "incomplete" || result.recoverable === true) {
    await updateGoal(goalStore, goal, "active", verification)
    return { defer: true, summary: verification.summary }
  }
  await updateGoal(goalStore, goal, "blocked", verification, "goal_verification_failed")
  throw new NexumGoalVerificationError(goal.goalID, `Goal 验收失败：${verification.summary}`)
}

async function updateGoal(
  goalStore: NexumGoalStore,
  goal: NexumGoal,
  status: "active" | "blocked" | "completed",
  verification: NexumGoalVerification,
  failureCode?: string,
  progress?: string,
): Promise<void> {
  const now = new Date().toISOString()
  await goalStore.update(goal.goalID, {
    ...goal,
    status,
    verification,
    updatedAt: now,
    ...(status === "completed" ? { completedAt: now } : {}),
    ...(failureCode ? { failureCode } : {}),
    ...(progress ? { progress } : {}),
  })
}

import type { NexumGoalSupervisorInput } from "./goal-run.js"

export type { NexumGoalSupervisorInput } from "./goal-run.js"

export type NexumGoalDecision =
  | { readonly type: "continue"; readonly reason: "pending_children" | "verification_incomplete"; readonly noProgressCount: number }
  | { readonly type: "completed"; readonly reason: "verification_passed"; readonly evidence: readonly string[] }
  | { readonly type: "recover"; readonly reason: "verification_failed"; readonly noProgressCount: number }
  | { readonly type: "blocked"; readonly reason: "unrecoverable_failure" }
  | { readonly type: "cancelled"; readonly reason: "user_cancelled" }
  | { readonly type: "needs_attention"; readonly reason: "no_progress"; readonly noProgressCount: number }

const DEFAULT_MAX_NO_PROGRESS_COUNT = 3

export function decideNexumGoalSupervisor(input: NexumGoalSupervisorInput): NexumGoalDecision {
  if (input.observation.cancelled) return { type: "cancelled", reason: "user_cancelled" }
  if (input.observation.unrecoverableFailure) return { type: "blocked", reason: "unrecoverable_failure" }

  const noProgressCount = input.observation.fingerprint === input.previousFingerprint
    ? input.noProgressCount
    : 0
  const maxNoProgressCount = input.maxNoProgressCount ?? DEFAULT_MAX_NO_PROGRESS_COUNT
  if (noProgressCount >= maxNoProgressCount) return { type: "needs_attention", reason: "no_progress", noProgressCount }
  if (input.observation.pendingOrchestration || input.observation.activeChildren > 0) {
    return { type: "continue", reason: "pending_children", noProgressCount }
  }
  if (input.observation.verification.status === "failed") {
    if (input.observation.verification.recoverable === true) return { type: "recover", reason: "verification_failed", noProgressCount }
    return { type: "blocked", reason: "unrecoverable_failure" }
  }
  if (
    input.observation.verification.status === "passed"
    && input.observation.verification.evidence.length > 0
    && input.criteria.every((criterion) => criterion.status === "passed")
  ) {
    return { type: "completed", reason: "verification_passed", evidence: input.observation.verification.evidence }
  }
  return {
    type: "continue",
    reason: "verification_incomplete",
    noProgressCount: input.observation.fingerprint === input.previousFingerprint ? noProgressCount + 1 : 0,
  }
}

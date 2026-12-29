export type ChatRunOutcome =
  | "running"
  | "waiting_user_input"
  | "waiting_permission"
  | "recovering"
  | "retryable_failure"
  | "blocked_failure"
  | "goal_blocked"
  | "checking_goal"
  | "continuing_goal"
  | "needs_attention"
  | "completed"
  | "verified"
  | "cancelled"

export type ChatRunOutcomeState = {
  readonly session: { readonly status: string; readonly goalMode?: boolean }
  readonly canContinue: boolean
  readonly pendingPermissions: readonly unknown[]
  readonly pendingQuestions: readonly unknown[]
  readonly recoveryRequired?: readonly unknown[]
}

/**
 * 从 Session 快照计算当前用户下一步动作，交互请求优先于生命周期状态。
 *
 * @param state - Runtime 返回的 Session 状态摘要
 * @returns 当前运行结果和下一步动作
 */
export function chatRunOutcomeFromState(state: ChatRunOutcomeState): ChatRunOutcome {
  if (state.pendingQuestions.length > 0) return "waiting_user_input"
  if (state.pendingPermissions.length > 0) return "waiting_permission"
  if ((state.recoveryRequired?.length ?? 0) > 0) return "recovering"
  if (state.session.status === "running") return "running"
  if (state.session.status === "failed") return state.session.goalMode === true ? "goal_blocked" : !state.canContinue ? "blocked_failure" : "retryable_failure"
  if (state.session.status === "cancelled") return "cancelled"
  return "completed"
}

/**
 * 从 Runtime 事件原因计算终态动作，避免不同监督原因复用失败文案。
 *
 * @param type - Runtime 事件类型
 * @param data - 事件安全摘要
 * @param goalMode - 当前 Session 是否处于目标模式
 * @returns 事件对应的结果，非终态事件返回 undefined
 */
export function chatRunOutcomeFromEvent(type: string, data: Record<string, unknown> = {}, goalMode = false): ChatRunOutcome | undefined {
  const recovery = stringValue(data.recovery)
  const reason = stringValue(data.reason)
  if (recovery === "goal_mode") return "recovering"
  if (recovery === "goal_supervisor" && reason === "verification_incomplete") return "checking_goal"
  if (recovery === "orchestration_waiting" || reason === "required_children_active") return "continuing_goal"
  if (recovery === "goal_supervisor" && reason === "no_progress") return "needs_attention"
  if (recovery === "goal_supervisor" && reason === "unrecoverable_failure") return "goal_blocked"
  if (type === "session.completed" && data.goalVerified === true) return "verified"
  if (type === "session.completed" || (type === "run.settled" && data.result === "completed")) return "completed"
  if (type === "session.cancelled" || (type === "run.settled" && data.result === "cancelled")) return "cancelled"
  if (isFailedEvent(type, data)) return data.continuationAvailable === true && !goalMode ? "retryable_failure" : "blocked_failure"
  return undefined
}

/**
 * 判断结果是否允许显示人工继续入口。
 *
 * @param outcome - 当前运行结果
 * @param goalMode - 当前 Session 是否处于目标模式
 * @returns 是否可以显示人工继续入口
 */
export function canOfferContinueForOutcome(outcome: ChatRunOutcome, goalMode: boolean): boolean {
  return outcome === "retryable_failure" && !goalMode
}

function isFailedEvent(type: string, data: Record<string, unknown>): boolean {
  return type === "session.failed" || type === "run.failed" || type === "run.timeout" || (type === "run.settled" && (data.result === "failed" || data.result === "timeout"))
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : ""
}

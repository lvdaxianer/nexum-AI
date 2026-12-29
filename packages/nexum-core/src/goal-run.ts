import type { NexumGoalDecision } from "./goal-supervisor.js"

export const NEXUM_GOAL_CRITERION_SOURCES = ["explicit", "plan", "planner", "system"] as const
export type NexumGoalCriterionSource = (typeof NEXUM_GOAL_CRITERION_SOURCES)[number]

export const NEXUM_GOAL_CRITERION_STATUSES = ["pending", "passed", "failed"] as const
export type NexumGoalCriterionStatus = (typeof NEXUM_GOAL_CRITERION_STATUSES)[number]

export interface NexumGoalCriterion {
  readonly id: string
  readonly text: string
  readonly source: NexumGoalCriterionSource
  readonly status: NexumGoalCriterionStatus
}

export interface NexumGoalVerificationObservation {
  readonly status: "passed" | "incomplete" | "failed"
  readonly summary: string
  readonly evidence: readonly string[]
  readonly recoverable?: boolean
}

export interface NexumGoalObservation {
  readonly fingerprint: string
  readonly cancelled: boolean
  readonly pendingOrchestration: boolean
  readonly activeChildren: number
  readonly verification: NexumGoalVerificationObservation
  readonly unrecoverableFailure?: string
}

export interface NexumGoalSupervisorInput {
  readonly goalRunID: string
  readonly criteria: readonly NexumGoalCriterion[]
  readonly observation: NexumGoalObservation
  readonly previousFingerprint: string
  readonly noProgressCount: number
  readonly maxNoProgressCount?: number
}

export const NEXUM_GOAL_RUN_JOURNAL_FACT_TYPES = [
  "goal.started",
  "goal.criteria.frozen",
  "goal.evidence.recorded",
  "goal.decision",
] as const
export type NexumGoalRunJournalFactType = (typeof NEXUM_GOAL_RUN_JOURNAL_FACT_TYPES)[number]
const NEXUM_GOAL_DECISION_TYPES = ["continue", "completed", "recover", "blocked", "cancelled", "needs_attention"] as const

export interface NexumGoalRunJournalEntry {
  readonly type: NexumGoalRunJournalFactType
  readonly data: Record<string, unknown>
}

export interface NexumGoalCriteriaInput {
  readonly explicit?: readonly string[]
  readonly orchestration?: {
    readonly tasks: readonly { readonly id: string; readonly acceptanceCriteria: readonly string[] }[]
    readonly delegations: readonly { readonly id: string; readonly acceptanceCriteria: readonly string[] }[]
  }
}

export interface NexumGoalRun {
  readonly goalRunID: string
  readonly sessionID: string
  readonly promptID: string
  readonly objective: string
  readonly criteria: readonly NexumGoalCriterion[]
  readonly criteriaFrozen: boolean
  readonly evidence: readonly string[]
  readonly lastDecision?: NexumGoalDecision["type"]
  readonly lastFingerprint?: string
  readonly noProgressCount: number
  readonly state: "active" | "completed" | "blocked" | "cancelled" | "needs_attention"
}

export function createNexumGoalCriteria(input: NexumGoalCriteriaInput): readonly NexumGoalCriterion[] {
  const criteria: NexumGoalCriterion[] = []
  const seen = new Set<string>()
  for (const text of input.explicit ?? []) {
    const normalized = text.trim()
    if (!normalized || seen.has(normalized)) continue
    seen.add(normalized)
    criteria.push({ id: `explicit:${criteria.length}`, text: normalized, source: "explicit", status: "pending" })
  }
  for (const item of [
    ...(input.orchestration?.tasks ?? []).map((task) => ({ id: `plan:task:${task.id}`, criteria: task.acceptanceCriteria })),
    ...(input.orchestration?.delegations ?? []).map((delegation) => ({ id: `plan:delegation:${delegation.id}`, criteria: delegation.acceptanceCriteria })),
  ]) {
    for (const text of item.criteria) {
      const normalized = text.trim()
      if (!normalized || seen.has(normalized)) continue
      seen.add(normalized)
      criteria.push({ id: `${item.id}:${criteria.length}`, text: normalized, source: "plan", status: "pending" })
    }
  }
  return criteria
}

export function replayNexumGoalRun(entries: readonly NexumGoalRunJournalEntry[]): NexumGoalRun {
  return entries.reduce<NexumGoalRun | undefined>((goalRun, entry) => applyGoalRunFact(goalRun, entry), undefined)
    ?? (() => { throw new Error("GoalRun 缺少 goal.started 事实") })()
}

function applyGoalRunFact(goalRun: NexumGoalRun | undefined, entry: NexumGoalRunJournalEntry): NexumGoalRun | undefined {
  const goalRunID = requireString(entry.data, "goalRunID")
  if (entry.type === "goal.started") {
    if (goalRun) {
      if (goalRun.goalRunID !== goalRunID) throw new Error("GoalRun 事实不匹配")
      return goalRun
    }
    return {
      goalRunID,
      sessionID: requireString(entry.data, "sessionID"),
      promptID: requireString(entry.data, "promptID"),
      objective: requireString(entry.data, "objective"),
      criteria: [],
      criteriaFrozen: false,
      evidence: [],
      noProgressCount: 0,
      state: "active",
    }
  }
  if (!goalRun || goalRun.goalRunID !== goalRunID) throw new Error("GoalRun 事实不匹配")
  if (entry.type === "goal.criteria.frozen") {
    if (goalRun.criteriaFrozen) throw new Error("GoalRun criteria 已冻结")
    return { ...goalRun, criteria: readCriteria(entry.data.criteria), criteriaFrozen: true }
  }
  if (entry.type === "goal.evidence.recorded") return { ...goalRun, evidence: [...new Set([...goalRun.evidence, ...readEvidence(entry.data.evidence)])] }
  const decision = requireString(entry.data, "decision")
  if (!NEXUM_GOAL_DECISION_TYPES.includes(decision as (typeof NEXUM_GOAL_DECISION_TYPES)[number])) throw new Error("GoalRun decision 无效")
  return {
    ...goalRun,
    lastDecision: decision as NexumGoalDecision["type"],
    ...(entry.data.fingerprint ? { lastFingerprint: requireString(entry.data, "fingerprint") } : {}),
    ...(entry.data.noProgressCount !== undefined ? { noProgressCount: requireNumber(entry.data, "noProgressCount") } : {}),
    state: decision === "completed"
      ? "completed"
      : decision === "blocked"
        ? "blocked"
        : decision === "cancelled"
          ? "cancelled"
          : decision === "needs_attention"
            ? "needs_attention"
            : "active",
  }
}

function requireString(data: Record<string, unknown>, key: string): string {
  const value = data[key]
  if (typeof value !== "string" || value.length === 0) throw new Error(`GoalRun 事实缺少有效 ${key}`)
  return value
}

function requireNumber(data: Record<string, unknown>, key: string): number {
  const value = data[key]
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) throw new Error(`GoalRun 事实缺少有效 ${key}`)
  return value
}

function readEvidence(value: unknown): readonly string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string" && item.length > 0)) throw new Error("GoalRun evidence 格式无效")
  return value
}

function readCriteria(value: unknown): readonly NexumGoalCriterion[] {
  if (!Array.isArray(value)) throw new Error("GoalRun criteria 格式无效")
  return value.map((item) => {
    if (!isCriterion(item)) throw new Error("GoalRun criteria 格式无效")
    return item
  })
}

function isCriterion(value: unknown): value is NexumGoalCriterion {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return typeof record.id === "string"
    && typeof record.text === "string"
    && NEXUM_GOAL_CRITERION_SOURCES.includes(record.source as NexumGoalCriterionSource)
    && NEXUM_GOAL_CRITERION_STATUSES.includes(record.status as NexumGoalCriterionStatus)
}

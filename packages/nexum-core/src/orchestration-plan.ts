/**
 * Plugin 到 Runtime 的结构化编排计划协议。
 */

import type { NexumWorkspaceStatus } from "./workspace-lifecycle.js"

export const NEXUM_ORCHESTRATION_PLAN_SCHEMA_VERSION = "1" as const
const MAX_ORCHESTRATION_ITEMS = 30
const MAX_ORCHESTRATION_TEXT_LENGTH = 4_000
const ORCHESTRATION_STRATEGIES = ["single", "parallel-by-domain", "sequential", "hybrid"] as const
const ORCHESTRATION_PLAN_STATES = ["proposed", "validated", "running", "waiting", "waiting_children", "recovering", "cancelling", "blocked", "completed", "failed", "cancelled"] as const
const ORCHESTRATION_DELEGATION_STATES = ["queued", "running", "completed", "failed", "cancelled"] as const
const ORCHESTRATION_WORKTREE_POLICIES = ["isolated", "inherit"] as const
const ORCHESTRATION_TASK_PRIORITIES = ["low", "medium", "high", "critical"] as const
const ORCHESTRATION_WORKER_OUTCOMES = ["succeeded", "failed", "cancelled"] as const
const ORCHESTRATION_EVIDENCE_KINDS = ["summary", "event", "test", "commit", "workspace"] as const

/**
 * 编排计划协议的稳定版本。
 */
export type NexumOrchestrationPlanSchemaVersion = typeof NEXUM_ORCHESTRATION_PLAN_SCHEMA_VERSION

/**
 * Runtime 支持的编排策略。
 */
export type NexumOrchestrationStrategy = "single" | "parallel-by-domain" | "sequential" | "hybrid"

/**
 * 编排计划的生命周期状态。
 */
export type NexumOrchestrationPlanState = "proposed" | "validated" | "running" | "waiting" | "waiting_children" | "recovering" | "cancelling" | "blocked" | "completed" | "failed" | "cancelled"

/**
 * 编排委派的生命周期状态。
 */
export type NexumOrchestrationDelegationState = "queued" | "running" | "completed" | "failed" | "cancelled"

/**
 * 子任务 workspace 的隔离策略。
 */
export type NexumOrchestrationWorktreePolicy = "isolated" | "inherit"

/**
 * 编排计划所属父执行的稳定身份。
 */
export interface NexumOrchestrationParentExecution {
  readonly sessionID: string
  readonly executionID: string
}
/**
 * 编排计划中的可调度任务。
 */
export interface NexumOrchestrationTask {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly dependsOn: readonly string[]
  readonly parallelizable: boolean
  readonly inputs: readonly string[]
  readonly outputs: readonly string[]
  readonly acceptanceCriteria: readonly string[]
  readonly priority: "low" | "medium" | "high" | "critical"
}

/**
 * 编排计划中的 SubAgent 委派。
 */
export interface NexumOrchestrationDelegation {
  readonly id: string
  readonly name: string
  readonly mission: string
  readonly taskIDs: readonly string[]
  readonly scope: readonly string[]
  readonly dependsOn: readonly string[]
  readonly deliverables: readonly string[]
  readonly acceptanceCriteria: readonly string[]
  readonly state: NexumOrchestrationDelegationState
}

/**
 * Runtime 可消费的结构化编排计划。
 */
export interface NexumOrchestrationPlan {
  readonly schemaVersion: NexumOrchestrationPlanSchemaVersion
  readonly planID: string
  readonly parentExecution: NexumOrchestrationParentExecution
  readonly strategy: NexumOrchestrationStrategy
  readonly worktreePolicy: NexumOrchestrationWorktreePolicy
  readonly state: NexumOrchestrationPlanState
  readonly tasks: readonly NexumOrchestrationTask[]
  readonly delegations: readonly NexumOrchestrationDelegation[]
}

/** Runtime 持久化的计划执行状态。 */
export type NexumOrchestrationExecutionState = Exclude<NexumOrchestrationPlanState, "proposed">

/** Dispatch 的持久化生命周期。 */
export type NexumOrchestrationDispatchState = "created" | "running" | "reported" | "verifying" | "settled" | "lost" | "stopping" | "stopped"

/** WorkerDone 的稳定结果枚举。 */
export type NexumOrchestrationWorkerOutcome = (typeof ORCHESTRATION_WORKER_OUTCOMES)[number]

/** 子任务提交结果所引用的可重放证据。 */
export interface NexumOrchestrationEvidence {
  readonly evidenceID: string
  readonly kind: "summary" | "event" | "test" | "commit" | "workspace"
  readonly reference: string
  readonly accepted: boolean
}

/** 一次 Dispatch 尝试的稳定身份。 */
export interface NexumOrchestrationDispatchIdentity {
  readonly taskID: string
  readonly delegationID: string
  readonly dispatchID: string
  readonly attempt: number
  readonly executionEpoch: number
  /** Dispatch 被创建的 UTC 时间，用于有界 lease 检查。 */
  readonly startedAt?: string
  /** Runtime 最近一次确认 child 仍存在的 UTC 时间。 */
  readonly lastObservedAt?: string
}

/** 子代理向编排 Executor 报告的一次完成事实。 */
export interface NexumOrchestrationWorkerDone {
  readonly planID: string
  readonly taskID: string
  readonly delegationID: string
  readonly dispatchID: string
  readonly executionID: string
  readonly executionEpoch: number
  readonly outcome: NexumOrchestrationWorkerOutcome
  readonly summary?: string
  readonly evidence?: readonly NexumOrchestrationEvidence[]
  readonly failureCode?: string
  readonly completedAt: string
}

/** 可重放的父 Session 唤醒消息。 */
export interface NexumOrchestrationOutboxMessage {
  readonly messageID: string
  readonly type: "parent.resume_required"
  readonly planID: string
  readonly parentExecution: NexumOrchestrationParentExecution
  readonly delegationID: string
  readonly dispatchID: string
  readonly createdAt: string
  readonly deliveryAttempts?: number
  readonly lastAttemptAt?: string
  readonly lastDeliveryError?: string
  readonly deliveredAt?: string
}

/** 单个委派的持久化调度状态。 */
export interface NexumOrchestrationDelegationStatus {
  readonly id: string
  readonly state: NexumOrchestrationDelegationState
  readonly idempotencyKey: string
  readonly childSessionID?: string
  readonly executionID?: string
  readonly failureCode?: string
  readonly workspaceID?: string
  readonly workspaceStatus?: NexumWorkspaceStatus
  readonly workspaceReference?: string
  readonly dispatch?: NexumOrchestrationDispatchIdentity
  readonly dispatchState?: NexumOrchestrationDispatchState
  readonly evidence?: readonly NexumOrchestrationEvidence[]
}

/** Application 与 Persistence 共享的计划执行快照。 */
export interface NexumOrchestrationExecution {
  readonly planID: string
  readonly parentExecution: NexumOrchestrationPlan["parentExecution"]
  readonly strategy: NexumOrchestrationStrategy
  readonly state: NexumOrchestrationExecutionState
  readonly plan: NexumOrchestrationPlan
  readonly delegations: readonly NexumOrchestrationDelegationStatus[]
  readonly createdAt: string
  readonly updatedAt: string
  /** 单调递增的快照版本；旧快照缺失时按 1 读取。 */
  readonly version?: number
  /** 子任务结算后等待投递的父 Session 唤醒消息。 */
  readonly outbox?: readonly NexumOrchestrationOutboxMessage[]
  readonly idempotent?: boolean
}

/**
 * 在 Plugin/Runtime 边界校验并复制未知编排计划。
 *
 * @param input - 未知的计划值
 * @returns 通过边界校验的结构化计划
 * @throws {Error} 计划字段、依赖关系或执行身份非法时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
export function validateNexumOrchestrationPlan(input: unknown): NexumOrchestrationPlan {
  const record = requireRecord(input, "orchestration plan")
  const tasks = readTasks(record.tasks)
  validateTaskDependencies(tasks)
  const delegations = readDelegations(record.delegations)
  validateDelegationDependencies(delegations, tasks)
  validateLargePlanDeliverables(tasks, delegations)
  validateLargePlanCoverage(tasks, delegations)
  return createPlan(record, tasks, delegations)
}

/** 在 Runtime 边界校验 WorkerDone，确保结果绑定到稳定的 Dispatch 身份。 */
export function validateNexumWorkerDone(input: unknown): NexumOrchestrationWorkerDone {
  const record = requireRecord(input, "workerDone")
  const executionEpoch = record.executionEpoch
  if (typeof executionEpoch !== "number" || !Number.isInteger(executionEpoch) || executionEpoch < 1) throw new Error("workerDone.executionEpoch is invalid")
  const completedAt = requireText(record.completedAt, "workerDone.completedAt")
  if (Number.isNaN(Date.parse(completedAt))) throw new Error("workerDone.completedAt is invalid")
  const evidence = record.evidence === undefined ? undefined : readEvidence(record.evidence)
  return {
    planID: requireText(record.planID, "workerDone.planID"),
    taskID: requireText(record.taskID, "workerDone.taskID"),
    delegationID: requireText(record.delegationID, "workerDone.delegationID"),
    dispatchID: requireText(record.dispatchID, "workerDone.dispatchID"),
    executionID: requireText(record.executionID, "workerDone.executionID"),
    executionEpoch,
    outcome: requireEnum(record.outcome, ORCHESTRATION_WORKER_OUTCOMES, "workerDone.outcome"),
    ...(record.summary === undefined ? {} : { summary: requireText(record.summary, "workerDone.summary") }),
    ...(evidence === undefined ? {} : { evidence }),
    ...(record.failureCode === undefined ? {} : { failureCode: requireText(record.failureCode, "workerDone.failureCode") }),
    completedAt,
  }
}

/**
 * 校验大规模编排计划的可执行交付物。
 *
 * 三十个以上的委派必须代表真实的可验收工作，不能用空交付物占位。
 * 小型历史计划保持兼容，由创建计划的上层负责补齐其业务语义。
 *
 * @param tasks - 已校验字段的任务列表
 * @param delegations - 已校验字段的委派列表
 * @throws {Error} 大规模计划缺少任务输出或委派交付物时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function validateLargePlanDeliverables(
  tasks: readonly NexumOrchestrationTask[],
  delegations: readonly NexumOrchestrationDelegation[],
): void {
  if (tasks.length < MAX_ORCHESTRATION_ITEMS && delegations.length < MAX_ORCHESTRATION_ITEMS) return
  if (tasks.some((task) => task.outputs.length === 0 || task.acceptanceCriteria.length === 0)) throw new Error("large orchestration plan requires task outputs and acceptance criteria")
  if (delegations.some((delegation) => delegation.scope.length === 0 || delegation.deliverables.length === 0 || delegation.acceptanceCriteria.length === 0)) {
    throw new Error("large orchestration plan requires delegation scope, deliverables and acceptance criteria")
  }
}

/** 确认大规模计划中的每个 Task 都有唯一可追踪的委派覆盖。 */
function validateLargePlanCoverage(
  tasks: readonly NexumOrchestrationTask[],
  delegations: readonly NexumOrchestrationDelegation[],
): void {
  if (tasks.length < MAX_ORCHESTRATION_ITEMS) return
  const covered = new Set(delegations.flatMap((delegation) => delegation.taskIDs))
  if (tasks.some((task) => !covered.has(task.id))) throw new Error("large orchestration plan has uncovered tasks")
}

/**
 * 组装已完成校验的计划对象。
 *
 * @param record - 计划对象记录
 * @param tasks - 已校验的任务列表
 * @param delegations - 已校验的委派列表
 * @returns 类型安全的编排计划
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function createPlan(
  record: Record<string, unknown>,
  tasks: readonly NexumOrchestrationTask[],
  delegations: readonly NexumOrchestrationDelegation[],
): NexumOrchestrationPlan {
  return {
    schemaVersion: requireLiteral(record.schemaVersion, NEXUM_ORCHESTRATION_PLAN_SCHEMA_VERSION, "schemaVersion"),
    planID: requireText(record.planID, "planID"),
    parentExecution: readParentExecution(record.parentExecution),
    strategy: requireEnum(record.strategy, ORCHESTRATION_STRATEGIES, "strategy"),
    worktreePolicy: requireEnum(record.worktreePolicy, ORCHESTRATION_WORKTREE_POLICIES, "worktreePolicy"),
    state: requireEnum(record.state, ORCHESTRATION_PLAN_STATES, "state"),
    tasks,
    delegations,
  }
}

/**
 * 读取并校验父执行身份。
 *
 * @param input - 未知的父执行身份
 * @returns 已校验的父执行身份
 * @throws {Error} 身份字段缺失或为空时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function readParentExecution(input: unknown): NexumOrchestrationParentExecution {
  const record = requireRecord(input, "parentExecution")
  return { sessionID: requireText(record.sessionID, "parentExecution.sessionID"), executionID: requireText(record.executionID, "parentExecution.executionID") }
}

/**
 * 读取并校验计划任务列表。
 *
 * @param input - 未知的任务列表
 * @returns 已校验的任务列表
 * @throws {Error} 任务列表为空或字段非法时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function readTasks(input: unknown): readonly NexumOrchestrationTask[] {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_ORCHESTRATION_ITEMS) throw new Error("tasks must not be empty or exceed the limit")
  return input.map((item) => readTask(item))
}

/**
 * 读取并校验单个计划任务。
 *
 * @param input - 未知任务
 * @returns 已校验的任务
 * @throws {Error} 任务字段非法时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function readTask(input: unknown): NexumOrchestrationTask {
  const record = requireRecord(input, "task")
  return {
    id: requireText(record.id, "task.id"), title: requireText(record.title, "task.title"), description: requireText(record.description, "task.description"),
    dependsOn: readTextList(record.dependsOn, "task.dependsOn"), parallelizable: requireBoolean(record.parallelizable, "task.parallelizable"),
    inputs: readTextList(record.inputs, "task.inputs"), outputs: readTextList(record.outputs, "task.outputs"),
    acceptanceCriteria: readTextList(record.acceptanceCriteria, "task.acceptanceCriteria"), priority: requireEnum(record.priority, ORCHESTRATION_TASK_PRIORITIES, "task.priority"),
  }
}

/**
 * 读取并校验计划委派列表。
 *
 * @param input - 未知的委派列表
 * @returns 已校验的委派列表
 * @throws {Error} 委派列表为空或字段非法时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function readDelegations(input: unknown): readonly NexumOrchestrationDelegation[] {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_ORCHESTRATION_ITEMS) throw new Error("delegations must not be empty or exceed the limit")
  return input.map((item) => readDelegation(item))
}

/**
 * 读取并校验单个计划委派。
 *
 * @param input - 未知委派
 * @returns 已校验的委派
 * @throws {Error} 委派字段非法或没有任务时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function readDelegation(input: unknown): NexumOrchestrationDelegation {
  const record = requireRecord(input, "delegation")
  const taskIDs = readTextList(record.taskIDs, "delegation.taskIDs")
  if (taskIDs.length === 0) throw new Error("delegation must not be empty")
  return {
    id: requireText(record.id, "delegation.id"), name: requireText(record.name, "delegation.name"), mission: requireText(record.mission, "delegation.mission"),
    taskIDs, scope: readTextList(record.scope, "delegation.scope"), dependsOn: readTextList(record.dependsOn, "delegation.dependsOn"),
    deliverables: readTextList(record.deliverables, "delegation.deliverables"), acceptanceCriteria: readTextList(record.acceptanceCriteria, "delegation.acceptanceCriteria"),
    state: requireEnum(record.state, ORCHESTRATION_DELEGATION_STATES, "delegation.state"),
  }
}

/**
 * 校验任务 ID、依赖引用和任务依赖图。
 *
 * @param tasks - 已校验字段的任务列表
 * @throws {Error} 任务 ID 重复、引用悬空或形成循环时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function validateTaskDependencies(tasks: readonly NexumOrchestrationTask[]): void {
  const ids = new Set(tasks.map((task) => task.id))
  if (ids.size !== tasks.length) throw new Error("duplicate task id")
  validateDependencyReferences(tasks, ids, "task dependency")
  visitDependencies(tasks.map((task) => [task.id, task.dependsOn] as const), "task dependency cycle")
}

/**
 * 校验委派 ID、任务引用、依赖引用和委派依赖图。
 *
 * @param delegations - 已校验字段的委派列表
 * @param tasks - 已校验字段的任务列表
 * @throws {Error} 委派 ID 重复、任务引用悬空或形成循环时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function validateDelegationDependencies(
  delegations: readonly NexumOrchestrationDelegation[],
  tasks: readonly NexumOrchestrationTask[],
): void {
  const ids = new Set(delegations.map((delegation) => delegation.id))
  if (ids.size !== delegations.length) throw new Error("duplicate delegation id")
  validateTaskReferences(delegations, new Set(tasks.map((task) => task.id)))
  validateDependencyReferences(delegations, ids, "delegation dependency")
  visitDependencies(delegations.map((delegation) => [delegation.id, delegation.dependsOn] as const), "delegation dependency cycle")
}

/**
 * 校验委派引用的任务都存在。
 *
 * @param delegations - 已校验字段的委派列表
 * @param taskIDs - 可引用的任务 ID 集合
 * @throws {Error} 委派引用未知任务时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function validateTaskReferences(delegations: readonly NexumOrchestrationDelegation[], taskIDs: ReadonlySet<string>): void {
  delegations.flatMap((delegation) => delegation.taskIDs).forEach((taskID) => {
    if (!taskIDs.has(taskID)) throw new Error("unknown task reference")
  })
}

/**
 * 校验依赖列表中的所有引用都指向已存在的 ID。
 *
 * @param items - 带依赖字段的实体列表
 * @param ids - 可引用的实体 ID 集合
 * @param name - 错误消息中的依赖类型名称
 * @throws {Error} 任一依赖没有对应实体时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function validateDependencyReferences(items: readonly { readonly dependsOn: readonly string[] }[], ids: ReadonlySet<string>, name: string): void {
  items.flatMap((item) => item.dependsOn).forEach((dependency) => {
    if (!ids.has(dependency)) throw new Error(`${name} reference is unknown`)
  })
}

/**
 * 构造依赖索引并遍历全部节点，确认依赖图无环。
 *
 * @param items - 实体 ID 与依赖 ID 列表
 * @param cycleError - 检测到循环时使用的错误消息
 * @throws {Error} 依赖图形成循环时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function visitDependencies(items: readonly (readonly [string, readonly string[]])[], cycleError: string): void {
  const dependencies = new Map(items)
  const visited = new Set<string>()
  items.forEach(([id]) => visitDependency(id, dependencies, visited, new Set<string>(), cycleError))
}

/**
 * 深度优先遍历单个依赖节点。
 *
 * @param id - 当前节点 ID
 * @param dependencies - 依赖索引
 * @param visited - 已完成遍历的节点
 * @param visiting - 当前递归路径中的节点
 * @param cycleError - 检测到循环时使用的错误消息
 * @throws {Error} 节点重复进入当前路径或引用不存在时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function visitDependency(id: string, dependencies: ReadonlyMap<string, readonly string[]>, visited: Set<string>, visiting: Set<string>, cycleError: string): void {
  if (visited.has(id)) return
  if (visiting.has(id)) throw new Error(cycleError)
  const item = dependencies.get(id)
  if (!item) throw new Error("dependency reference is unknown")
  visiting.add(id)
  item.forEach((dependency) => visitDependency(dependency, dependencies, visited, visiting, cycleError))
  visiting.delete(id)
  visited.add(id)
}

/**
 * 将未知值收窄为普通对象记录。
 *
 * @param input - 未知值
 * @param name - 错误消息中的字段名称
 * @returns 普通对象记录
 * @throws {Error} 输入不是普通对象时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function requireRecord(input: unknown, name: string): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) throw new Error(`${name} is invalid`)
  return input as Record<string, unknown>
}

/**
 * 读取非空文本字段。
 *
 * @param input - 未知值
 * @param name - 错误消息中的字段名称
 * @returns 去除首尾空白的文本
 * @throws {Error} 输入不是非空文本时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function requireText(input: unknown, name: string): string {
  if (typeof input !== "string") throw new Error(`${name} is invalid`)
  const value = input.trim()
  if (value.length === 0 || value.length > MAX_ORCHESTRATION_TEXT_LENGTH) throw new Error(`${name} is invalid`)
  return value
}
/**
 * 读取文本列表并校验每个元素。
 *
 * @param input - 未知值
 * @param name - 错误消息中的字段名称
 * @returns 已校验的文本列表
 * @throws {Error} 输入不是文本列表时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function readTextList(input: unknown, name: string): readonly string[] {
  if (!Array.isArray(input) || input.length > MAX_ORCHESTRATION_ITEMS) throw new Error(`${name} is invalid`)
  return input.map((item) => requireText(item, name))
}

function readEvidence(input: unknown): readonly NexumOrchestrationEvidence[] {
  if (!Array.isArray(input) || input.length > MAX_ORCHESTRATION_ITEMS) throw new Error("workerDone.evidence is invalid")
  return input.map((item) => {
    const record = requireRecord(item, "workerDone.evidence")
    return {
      evidenceID: requireText(record.evidenceID, "workerDone.evidence.evidenceID"),
      kind: requireEnum(record.kind, ORCHESTRATION_EVIDENCE_KINDS, "workerDone.evidence.kind"),
      reference: requireText(record.reference, "workerDone.evidence.reference"),
      accepted: requireBoolean(record.accepted, "workerDone.evidence.accepted"),
    }
  })
}

/**
 * 读取布尔字段。
 *
 * @param input - 未知值
 * @param name - 错误消息中的字段名称
 * @returns 布尔值
 * @throws {Error} 输入不是布尔值时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function requireBoolean(input: unknown, name: string): boolean {
  if (typeof input !== "boolean") throw new Error(`${name} is invalid`)
  return input
}

/**
 * 读取受限字符串枚举字段。
 *
 * @param input - 未知值
 * @param values - 允许的字符串集合
 * @param name - 错误消息中的字段名称
 * @returns 通过校验的枚举值
 * @throws {Error} 输入不在允许集合中时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function requireEnum<T extends string>(input: unknown, values: readonly T[], name: string): T {
  if (typeof input !== "string" || !values.includes(input as T)) throw new Error(`${name} is invalid`)
  return input as T
}

/**
 * 读取固定字面量字段。
 *
 * @param input - 未知值
 * @param value - 唯一允许的字面量
 * @param name - 错误消息中的字段名称
 * @returns 通过校验的固定字面量
 * @throws {Error} 输入与固定字面量不一致时抛出
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function requireLiteral<T extends string>(input: unknown, value: T, name: string): T {
  if (input !== value) throw new Error(`${name} is invalid`)
  return value
}

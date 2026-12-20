/** Application 层把结构化编排计划调度到 SubAgent Coordinator。 */

import {
  validateNexumOrchestrationPlan,
  type NexumOrchestrationDelegation,
  type NexumOrchestrationDelegationState,
  type NexumOrchestrationPlan,
  type NexumOrchestrationStrategy,
  type NexumSubagentCoordinator,
  type NexumSubagentResult,
} from "@nexum/core"

/** 编排执行器对外暴露的稳定状态。 */
export type NexumOrchestrationExecutionState = Exclude<NexumOrchestrationPlan["state"], "proposed">

/** 单个委派在 Runtime 中的状态和 child 身份。 */
export interface NexumOrchestrationDelegationStatus {
  readonly id: string
  readonly state: NexumOrchestrationDelegationState
  readonly idempotencyKey: string
  readonly childSessionID?: string
  readonly executionID?: string
  readonly failureCode?: string
}

/** Application 层保存的计划执行快照。 */
export interface NexumOrchestrationExecution {
  readonly planID: string
  readonly parentExecution: NexumOrchestrationPlan["parentExecution"]
  readonly strategy: NexumOrchestrationStrategy
  readonly state: NexumOrchestrationExecutionState
  readonly plan: NexumOrchestrationPlan
  readonly delegations: readonly NexumOrchestrationDelegationStatus[]
  readonly createdAt: string
  readonly updatedAt: string
  readonly idempotent?: boolean
}

/** 编排执行器的受控 Coordinator 端口。 */
export type NexumOrchestrationCoordinatorPort = Pick<NexumSubagentCoordinator, "spawn" | "fork" | "cancel" | "collect">

/** 编排执行器的构造参数。 */
export interface NexumOrchestrationExecutorOptions {
  readonly coordinator: NexumOrchestrationCoordinatorPort
  /** 单个计划最多同时运行的 delegation 数量；默认与 Coordinator 的默认容量一致。 */
  readonly maxConcurrentChildren?: number
  /** 宿主侧编排授权策略；拒绝时不会创建 child 或 workspace。 */
  readonly authorize?: (plan: NexumOrchestrationPlan) => Promise<void>
}

/** 编排执行器的稳定错误码。 */
export type NexumOrchestrationExecutorErrorCode = "invalid_plan" | "idempotency_conflict" | "plan_not_found" | "executor_closed" | "cancel_failed" | "not_authorized"

/** 编排执行器的调用方安全错误。 */
export class NexumOrchestrationExecutorError extends Error {
  /**
   * 创建带稳定错误码的编排执行器错误。
   *
   * @param code - 稳定错误码
   * @param message - 面向调用方的安全消息
   */
  constructor(readonly code: NexumOrchestrationExecutorErrorCode, message: string) {
    super(message)
    this.name = "NexumOrchestrationExecutorError"
  }
}

/** 编排计划的 Application 执行端口。 */
export interface NexumOrchestrationExecutor {
  readonly submit: (plan: NexumOrchestrationPlan) => Promise<NexumOrchestrationExecution>
  readonly get: (planID: string) => Promise<NexumOrchestrationExecution | undefined>
  readonly list: (parentSessionID?: string) => Promise<readonly NexumOrchestrationExecution[]>
  readonly cancel: (planID: string) => Promise<NexumOrchestrationExecution>
  readonly recover: () => Promise<readonly NexumOrchestrationExecution[]>
  readonly close: () => Promise<void>
}

/** 创建使用内存状态的编排执行器；T3 再替换为持久化存储。 */
export function createNexumOrchestrationExecutor(options: NexumOrchestrationExecutorOptions): NexumOrchestrationExecutor {
  const executions = new Map<string, InternalExecution>()
  const admissions = new Map<string, Promise<unknown>>()
  const maxConcurrentChildren = Math.max(1, Math.floor(options.maxConcurrentChildren ?? 8))
  let closed = false

  return {
    submit: async (plan) => {
      const normalized = normalizePlan(plan)
      return withAdmission(normalized.planID, () => submitPlan(normalized))
    },
    get: async (planID) => {
      const execution = executions.get(planID)?.execution
      return execution ? copyExecution(execution) : undefined
    },
    list: async (parentSessionID) => [...executions.values()]
      .map((record) => record.execution)
      .filter((execution) => !parentSessionID || execution.parentExecution.sessionID === parentSessionID)
      .map(copyExecution),
    cancel: async (planID) => withAdmission(planID, () => cancelPlan(planID)),
    recover: async () => {
      await Promise.all([...executions.values()].map(async (record) => {
        await withAdmission(record.execution.planID, () => recoverPlan(record))
      }))
      return [...executions.values()].map((record) => copyExecution(record.execution))
    },
    close: async () => {
      closed = true
      const records = [...executions.values()]
      records.forEach((record) => record.observerControllers.forEach((controller) => controller.abort()))
      await Promise.all([...admissions.values(), ...records.flatMap((record) => [...record.observers])])
    },
  }

  async function submitPlan(plan: NexumOrchestrationPlan): Promise<NexumOrchestrationExecution> {
    if (closed) throw new NexumOrchestrationExecutorError("executor_closed", "编排执行器已关闭")
    const fingerprint = JSON.stringify(plan)
    const existing = executions.get(plan.planID)
    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        throw new NexumOrchestrationExecutorError("idempotency_conflict", "planID 已用于不同的编排计划")
      }
      return copyExecution({ ...existing.execution, idempotent: true })
    }
    if (options.authorize) await options.authorize(plan).catch(() => {
      throw new NexumOrchestrationExecutorError("not_authorized", "编排计划未通过授权")
    })
    const now = new Date().toISOString()
    const execution: NexumOrchestrationExecution = {
      planID: plan.planID,
      parentExecution: plan.parentExecution,
      strategy: plan.strategy,
      state: "validated",
      plan,
      delegations: plan.delegations.map((delegation) => createDelegationStatus(plan.planID, delegation)),
      createdAt: now,
      updatedAt: now,
    }
    const record = { execution, fingerprint, observing: new Set<string>(), observers: new Set<Promise<void>>(), observerControllers: new Map<string, AbortController>() }
    executions.set(plan.planID, record)
    await schedule(record)
    return copyExecution(record.execution)
  }

  async function cancelPlan(planID: string): Promise<NexumOrchestrationExecution> {
    const record = requireExecution(planID)
    if (record.execution.state === "cancelled" || record.execution.state === "completed" || record.execution.state === "failed") {
      return copyExecution(record.execution)
    }
    const active = record.execution.delegations.filter((delegation) => delegation.state === "running")
    const cancellations = await Promise.allSettled(active.flatMap((delegation) => delegation.childSessionID ? [options.coordinator.cancel(delegation.childSessionID)] : []))
    if (cancellations.some((cancellation) => cancellation.status === "rejected")) {
      throw new NexumOrchestrationExecutorError("cancel_failed", "至少一个子代理取消失败")
    }
    replaceExecution(record, {
      state: "cancelled",
      delegations: record.execution.delegations.map((delegation) => delegation.state === "completed"
        ? delegation
        : { ...delegation, state: "cancelled" }),
    })
    return copyExecution(record.execution)
  }

  async function recoverPlan(record: InternalExecution): Promise<void> {
    if (record.execution.state === "cancelled" || record.execution.state === "completed" || record.execution.state === "failed") return
    await Promise.all(record.execution.delegations
      .filter((delegation) => delegation.state === "running" && delegation.childSessionID)
      .map((delegation) => observe(record, delegation.id, delegation.childSessionID!)))
    await schedule(record)
  }

  async function schedule(record: InternalExecution): Promise<void> {
    if (closed || record.execution.state === "cancelled" || record.execution.state === "completed" || record.execution.state === "failed") return
    const blocked = record.execution.delegations.filter((delegation) => delegation.state === "queued" && record.execution.plan.delegations
      .find((item) => item.id === delegation.id)?.dependsOn.some((dependency) => {
        const dependencyState = record.execution.delegations.find((item) => item.id === dependency)?.state
        return dependencyState === "failed" || dependencyState === "cancelled"
      }))
    if (blocked.length > 0) {
      replaceExecution(record, { delegations: record.execution.delegations.map((delegation) => blocked.some((item) => item.id === delegation.id)
        ? { ...delegation, state: "failed", failureCode: "dependency_failed" }
        : delegation) })
    }
    const activeCount = record.execution.delegations.filter((delegation) => delegation.state === "running").length
    if (record.execution.delegations.some((delegation) => delegation.state === "failed" || delegation.state === "cancelled")) {
      replaceExecution(record, {
        state: activeCount > 0 ? "waiting" : "failed",
        ...(activeCount === 0
          ? { delegations: record.execution.delegations.map((delegation) => delegation.state === "queued" ? { ...delegation, state: "failed", failureCode: "plan_failed" } : delegation) }
          : {}),
      })
      return
    }
    const eligible = record.execution.delegations.filter((delegation) => delegation.state === "queued" && isEligible(record, delegation.id))
    const oneAtATime = record.execution.strategy === "single" || record.execution.strategy === "sequential"
    const available = oneAtATime ? Math.max(0, 1 - activeCount) : Math.max(0, maxConcurrentChildren - activeCount)
    const selected = selectEligible(record, eligible, available)
    if (selected.length > 0) {
      replaceExecution(record, { state: "running" })
      await Promise.all(selected.map((delegation) => start(record, delegation.id)))
      return
    }
    if (activeCount > 0) {
      replaceExecution(record, { state: "waiting" })
      return
    }
    if (record.execution.delegations.every((delegation) => delegation.state === "completed")) {
      replaceExecution(record, { state: "completed" })
    }
  }

  async function start(record: InternalExecution, delegationID: string): Promise<void> {
    const delegation = record.execution.plan.delegations.find((item) => item.id === delegationID)
    if (!delegation) return
    replaceDelegation(record, delegationID, { state: "running" })
    const input = {
      parentSessionID: record.execution.parentExecution.sessionID,
      executionID: record.execution.parentExecution.executionID,
      text: formatMission(delegation),
      name: delegation.name,
      label: delegation.id,
      mode: "one_shot" as const,
      idempotencyKey: `${record.execution.planID}:${delegation.id}`,
    }
    const activate = record.execution.plan.worktreePolicy === "inherit" ? options.coordinator.fork : options.coordinator.spawn
    const receipt = await activate(input).catch((error: unknown) => {
      replaceDelegation(record, delegationID, { state: "failed", failureCode: errorCode(error) })
      return undefined
    })
    if (!receipt) {
      await schedule(record)
      return
    }
    replaceDelegation(record, delegationID, {
      childSessionID: receipt.childSessionID,
      executionID: receipt.executionID,
    })
    const controller = new AbortController()
    record.observerControllers.set(delegationID, controller)
    const observation = observe(record, delegationID, receipt.childSessionID, controller.signal).catch((error: unknown) => {
      if (closed || controller.signal.aborted) return
      return withAdmission(record.execution.planID, () => settleFailure(record, delegationID, errorCode(error))).catch(() => undefined)
    })
    record.observers.add(observation)
    void observation.finally(() => {
      record.observers.delete(observation)
      record.observerControllers.delete(delegationID)
    }).catch(() => undefined)
  }

  async function observe(record: InternalExecution, delegationID: string, childSessionID: string, signal?: AbortSignal): Promise<void> {
    if (record.observing.has(delegationID)) return
    record.observing.add(delegationID)
    const result = await options.coordinator.collect({
      parentSessionID: record.execution.parentExecution.sessionID,
      childSessionID,
      wait: true,
      ...(signal ? { signal } : {}),
    })
    await withAdmission(record.execution.planID, () => settle(record, delegationID, result))
  }

  async function settle(record: InternalExecution, delegationID: string, result: NexumSubagentResult): Promise<void> {
    if (record.execution.state === "cancelled") return
    replaceDelegation(record, delegationID, {
      state: result.status === "completed" ? "completed" : result.status === "cancelled" ? "cancelled" : "failed",
      ...(result.failureCode ? { failureCode: result.failureCode } : {}),
    })
    await schedule(record)
  }

  async function settleFailure(record: InternalExecution, delegationID: string, failureCode: string): Promise<void> {
    if (record.execution.state === "cancelled") return
    replaceDelegation(record, delegationID, { state: "failed", failureCode })
    await schedule(record)
  }

  function isEligible(record: InternalExecution, delegationID: string): boolean {
    const delegation = record.execution.plan.delegations.find((item) => item.id === delegationID)
    return Boolean(delegation?.dependsOn.every((dependency) => record.execution.delegations.find((item) => item.id === dependency)?.state === "completed"))
  }

  function selectEligible(record: InternalExecution, eligible: readonly NexumOrchestrationDelegationStatus[], available: number): readonly NexumOrchestrationDelegationStatus[] {
    if (record.execution.strategy !== "hybrid") return eligible.slice(0, available)
    const active = record.execution.delegations.filter((delegation) => delegation.state === "running")
    const parallel = eligible.filter((delegation) => isParallelizable(record, delegation.id))
    const serial = eligible.find((delegation) => !isParallelizable(record, delegation.id))
    if (active.some((delegation) => !isParallelizable(record, delegation.id)) || (serial && active.length > 0)) return []
    if (serial) return [serial]
    return parallel.slice(0, available)
  }

  function isParallelizable(record: InternalExecution, delegationID: string): boolean {
    const delegation = record.execution.plan.delegations.find((item) => item.id === delegationID)
    return Boolean(delegation?.taskIDs.every((taskID) => record.execution.plan.tasks.find((task) => task.id === taskID)?.parallelizable))
  }

  function withAdmission<T>(planID: string, operation: () => Promise<T>): Promise<T> {
    const previous = admissions.get(planID) ?? Promise.resolve()
    const current = previous.then(operation, operation)
    admissions.set(planID, current.then(() => undefined, () => undefined))
    return current
  }

  function requireExecution(planID: string): InternalExecution {
    const record = executions.get(planID)
    if (!record) throw new NexumOrchestrationExecutorError("plan_not_found", "编排计划不存在")
    return record
  }

  function replaceExecution(record: InternalExecution, patch: Partial<Pick<NexumOrchestrationExecution, "state" | "delegations">>): void {
    record.execution = { ...record.execution, ...patch, updatedAt: new Date().toISOString() }
  }

  function replaceDelegation(record: InternalExecution, delegationID: string, patch: Partial<NexumOrchestrationDelegationStatus>): void {
    replaceExecution(record, {
      delegations: record.execution.delegations.map((delegation) => delegation.id === delegationID ? { ...delegation, ...patch } : delegation),
    })
  }
}

interface InternalExecution {
  execution: NexumOrchestrationExecution
  readonly fingerprint: string
  readonly observing: Set<string>
  readonly observers: Set<Promise<void>>
  readonly observerControllers: Map<string, AbortController>
}

function normalizePlan(plan: NexumOrchestrationPlan): NexumOrchestrationPlan {
  try {
    return validateNexumOrchestrationPlan(plan)
  } catch {
    throw new NexumOrchestrationExecutorError("invalid_plan", "编排计划校验失败")
  }
}

function createDelegationStatus(planID: string, delegation: NexumOrchestrationDelegation): NexumOrchestrationDelegationStatus {
  return { id: delegation.id, state: "queued", idempotencyKey: `${planID}:${delegation.id}` }
}

function formatMission(delegation: NexumOrchestrationDelegation): string {
  return [
    `Mission: ${delegation.mission}`,
    `Scope: ${delegation.scope.join(", ")}`,
    `Task IDs: ${delegation.taskIDs.join(", ")}`,
    `Deliverables: ${delegation.deliverables.join(", ")}`,
    `Acceptance criteria: ${delegation.acceptanceCriteria.join(", ")}`,
  ].join("\n")
}

function errorCode(error: unknown): string {
  if (error instanceof Error && error.name) return error.name
  return "coordinator_failed"
}

function copyExecution(execution: NexumOrchestrationExecution): NexumOrchestrationExecution {
  return {
    ...execution,
    parentExecution: { ...execution.parentExecution },
    plan: {
      ...execution.plan,
      parentExecution: { ...execution.plan.parentExecution },
      tasks: execution.plan.tasks.map((task) => ({ ...task, dependsOn: [...task.dependsOn], inputs: [...task.inputs], outputs: [...task.outputs], acceptanceCriteria: [...task.acceptanceCriteria] })),
      delegations: execution.plan.delegations.map((delegation) => ({ ...delegation, taskIDs: [...delegation.taskIDs], scope: [...delegation.scope], dependsOn: [...delegation.dependsOn], deliverables: [...delegation.deliverables], acceptanceCriteria: [...delegation.acceptanceCriteria] })),
    },
    delegations: execution.delegations.map((delegation) => ({ ...delegation })),
  }
}

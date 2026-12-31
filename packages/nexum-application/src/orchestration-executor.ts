/** Application 层把结构化编排计划调度到 SubAgent Coordinator。 */

import {
  validateNexumOrchestrationPlan,
  validateNexumWorkerDone,
  type NexumOrchestrationDelegation,
  type NexumOrchestrationDelegationStatus,
  type NexumOrchestrationExecution,
  type NexumOrchestrationPlan,
  type NexumOrchestrationOutboxMessage,
  type NexumOrchestrationWorkerDone,
  type NexumExecutionJournalEntry,
  type NexumExecutionJournalFactType,
  type NexumExecutionJournalStore,
  type NexumOrchestrationStore,
  type NexumWorkspaceStatus,
  type NexumSubagentCoordinator,
  type NexumSubagentResult,
  type EventSink,
} from "@nexum/core"
import { randomUUID } from "node:crypto"
import { toNexumTaskProgress } from "./task-progress.ts"
import type { NexumOrchestrationTaskUpdatedEventData } from "@nexum/protocol"
export type { NexumOrchestrationDelegationStatus, NexumOrchestrationExecution, NexumOrchestrationExecutionState } from "@nexum/core"

/** 编排执行器的受控 Coordinator 端口。 */
export type NexumOrchestrationCoordinatorPort = Pick<NexumSubagentCoordinator, "spawn" | "fork" | "cancel" | "collect" | "integrateWorkspace" | "cleanupWorkspace"> & {
  readonly get?: NexumSubagentCoordinator["get"]
}

/** 编排执行器的构造参数。 */
export interface NexumOrchestrationExecutorOptions {
  readonly coordinator: NexumOrchestrationCoordinatorPort
  /** 向父 Session 发布可恢复的任务进度事件。 */
  readonly events?: EventSink
  /** 单个计划最多同时运行的 delegation 数量；默认与 Coordinator 的默认容量一致。 */
  readonly maxConcurrentChildren?: number
  /** 宿主侧编排授权策略；拒绝时不会创建 child 或 workspace。 */
  readonly authorize?: (plan: NexumOrchestrationPlan) => Promise<void>
  /** 记录计划和 delegation 生命周期，用于跨 Runtime 重启恢复。 */
  readonly journal?: NexumExecutionJournalStore
  /** 计划快照与幂等 claim 的持久化端口。 */
  readonly store?: NexumOrchestrationStore
  /** 投递已持久化的父 Session 唤醒消息；返回 false 表示尚未接受，保留 Outbox 并重试。 */
  readonly onParentResumeRequired?: (message: NexumOrchestrationOutboxMessage) => Promise<boolean | void>
  /** Watchdog 检查间隔；未设置时只在启动恢复和显式 sweep 时检查。 */
  readonly recoverySweepIntervalMs?: number
  /** Dispatch lease；只用于判断 child 丢失，不用于打断仍然存在的思考进程。 */
  readonly dispatchLeaseMs?: number
  /** 单个 delegation 最多允许的 Dispatch 尝试次数。 */
  readonly maxDispatchAttempts?: number
}

/** 编排执行器的稳定错误码。 */
export type NexumOrchestrationExecutorErrorCode = "invalid_plan" | "idempotency_conflict" | "plan_not_found" | "executor_closed" | "cancel_failed" | "not_authorized" | "stale_dispatch_result"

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
  readonly reportWorkerDone: (input: NexumOrchestrationWorkerDone) => Promise<NexumOrchestrationExecution>
  readonly get: (planID: string) => Promise<NexumOrchestrationExecution | undefined>
  readonly list: (parentSessionID?: string) => Promise<readonly NexumOrchestrationExecution[]>
  /** 查询父 Session 是否仍有未满足完成屏障的持久化编排。 */
  readonly hasPending: (parentSessionID: string) => Promise<boolean>
  readonly cancel: (planID: string) => Promise<NexumOrchestrationExecution>
  readonly recover: () => Promise<readonly NexumOrchestrationExecution[]>
  /** 扫描 lease 过期的 Dispatch，并有界地恢复或终止它们。 */
  readonly sweep: () => Promise<readonly NexumOrchestrationExecution[]>
  readonly integrate: (planID: string, delegationID: string) => Promise<NexumOrchestrationExecution>
  readonly cleanup: (planID: string, delegationID: string) => Promise<NexumOrchestrationExecution>
  readonly deleteSession: (sessionID: string) => Promise<void>
  readonly close: () => Promise<void>
}

/** 创建使用内存状态的编排执行器；T3 再替换为持久化存储。 */
export function createNexumOrchestrationExecutor(options: NexumOrchestrationExecutorOptions): NexumOrchestrationExecutor {
  const executions = new Map<string, InternalExecution>()
  const admissions = new Map<string, Promise<unknown>>()
  let restored = false
  let restoring: Promise<void> | undefined
  let storeLoaded = false
  let storeLoading: Promise<void> | undefined
  let recovering: Promise<readonly NexumOrchestrationExecution[]> | undefined
  let sweeping: Promise<readonly NexumOrchestrationExecution[]> | undefined
  const parentResumeRetryTimers = new Map<string, ReturnType<typeof setTimeout>>()
  const maxConcurrentChildren = Math.max(1, Math.floor(options.maxConcurrentChildren ?? 8))
  const dispatchLeaseMs = Math.max(1, Math.floor(options.dispatchLeaseMs ?? 60_000))
  const maxDispatchAttempts = Math.max(1, Math.floor(options.maxDispatchAttempts ?? 3))
  let closed = false
  const watchdog = options.recoverySweepIntervalMs && options.recoverySweepIntervalMs > 0
    ? setInterval(() => { void sweep().catch(() => undefined) }, options.recoverySweepIntervalMs)
    : undefined

  return {
    submit: async (plan) => {
      const normalized = normalizePlan(plan)
      return withAdmission(normalized.planID, () => submitPlan(normalized))
    },
    reportWorkerDone: async (input) => {
      const normalized = validateNexumWorkerDone(input)
      await hydrateStore()
      return withAdmission(normalized.planID, async () => copyExecution(await reportWorkerDoneNow(normalized)))
    },
    get: async (planID) => {
      await hydrateStore()
      const execution = executions.get(planID)?.execution
      return execution ? copyExecution(execution) : undefined
    },
    list: async (parentSessionID) => {
      await hydrateStore()
      return [...executions.values()]
      .map((record) => record.execution)
      .filter((execution) => !parentSessionID || execution.parentExecution.sessionID === parentSessionID)
      .map(copyExecution)
    },
    hasPending: async (parentSessionID) => {
      await hydrateStore()
      return [...executions.values()].some(({ execution }) =>
        execution.parentExecution.sessionID === parentSessionID &&
        !["completed", "failed", "cancelled"].includes(execution.state),
      )
    },
    cancel: async (planID) => {
      await hydrateStore()
      return withAdmission(planID, () => cancelPlan(planID))
    },
    recover: async () => {
      const current = recovering ?? (recovering = recoverExecutions())
      return current.finally(() => {
        if (recovering === current) recovering = undefined
      })
    },
    sweep: async () => {
      const current = sweeping ?? (sweeping = sweep())
      return current.finally(() => {
        if (sweeping === current) sweeping = undefined
      })
    },
    integrate: async (planID, delegationID) => {
      await hydrateStore()
      return withAdmission(planID, () => changeWorkspace(planID, delegationID, "integrate"))
    },
    cleanup: async (planID, delegationID) => {
      await hydrateStore()
      return withAdmission(planID, () => changeWorkspace(planID, delegationID, "cleanup"))
    },
    deleteSession: async (sessionID) => {
      await hydrateStore()
      const records = [...executions.values()].filter((record) => record.execution.parentExecution.sessionID === sessionID)
      await Promise.all(records.map(async (record) => {
        const active = record.execution.delegations
          .filter((delegation) => delegation.state === "running" && delegation.childSessionID)
          .map((delegation) => options.coordinator.cancel(delegation.childSessionID!))
        await Promise.allSettled(active)
        record.observerControllers.forEach((controller) => controller.abort())
        await Promise.all([...record.observers])
        executions.delete(record.execution.planID)
      }))
      await options.store?.deleteSession(sessionID)
      await options.journal?.deleteSession(sessionID)
    },
    close: async () => {
      closed = true
      if (watchdog) clearInterval(watchdog)
      parentResumeRetryTimers.forEach((timer) => clearTimeout(timer))
      parentResumeRetryTimers.clear()
      const records = [...executions.values()]
      records.forEach((record) => record.observerControllers.forEach((controller) => controller.abort()))
      await Promise.all([...admissions.values(), ...records.flatMap((record) => [...record.observers])])
    },
  }

  async function submitPlan(plan: NexumOrchestrationPlan): Promise<NexumOrchestrationExecution> {
    if (closed) throw new NexumOrchestrationExecutorError("executor_closed", "编排执行器已关闭")
    await hydrateStore()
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
    const record = createRecord(plan, fingerprint)
    const claimed = await options.store?.claim({ planID: plan.planID, fingerprint, execution: record.execution })
    if (claimed?.conflict) throw new NexumOrchestrationExecutorError("idempotency_conflict", "planID 已用于不同的编排计划")
    if (claimed && !claimed.created) {
      const restoredRecord = createRestoredRecord(claimed.record.execution, claimed.record.fingerprint)
      executions.set(plan.planID, restoredRecord)
      await recoverPlan(restoredRecord)
      return copyExecution({ ...restoredRecord.execution, idempotent: true })
    }
    if (claimed?.created) record.execution = claimed.record.execution
    await appendJournal({
      sessionID: plan.parentExecution.sessionID,
      executionID: plan.parentExecution.executionID,
      type: "orchestration.plan.accepted",
      data: { planID: plan.planID, plan },
    })
    executions.set(plan.planID, record)
    await schedule(record)
    return copyExecution(record.execution)
  }

  async function cancelPlan(planID: string): Promise<NexumOrchestrationExecution> {
    const record = requireExecution(planID)
    if (record.execution.state === "cancelled" || record.execution.state === "completed" || record.execution.state === "failed") {
      return copyExecution(record.execution)
    }
    replaceExecution(record, { state: "cancelling" })
    await persistRecord(record)
    const active = record.execution.delegations.filter((delegation) => delegation.state === "running")
    const cancellations = await Promise.allSettled(active.flatMap((delegation) => delegation.childSessionID ? [options.coordinator.cancel(delegation.childSessionID)] : []))
    if (cancellations.some((cancellation) => cancellation.status === "rejected")) {
      throw new NexumOrchestrationExecutorError("cancel_failed", "至少一个子代理取消失败")
    }
    if (cancellations.some((cancellation) => cancellation.status === "fulfilled" && (cancellation.value.status === "starting" || cancellation.value.status === "running"))) {
      throw new NexumOrchestrationExecutorError("cancel_failed", "仍有子代理未确认停止")
    }
    replaceExecution(record, {
      state: "cancelled",
      delegations: record.execution.delegations.map((delegation) => delegation.state === "completed"
        ? delegation
        : { ...delegation, state: "cancelled" }),
    })
    await persistRecord(record)
    await appendJournal({
      sessionID: record.execution.parentExecution.sessionID,
      executionID: record.execution.parentExecution.executionID,
      type: "orchestration.plan.cancelled",
      data: { planID },
    })
    return copyExecution(record.execution)
  }

  async function recoverPlan(record: InternalExecution): Promise<void> {
    if (record.execution.state === "cancelled" || record.execution.state === "completed" || record.execution.state === "failed") {
      await flushParentResumeOutbox(record)
      return
    }
    const interrupted = (await Promise.all(record.execution.delegations
      .filter((delegation) => delegation.state === "running")
      .map(async (delegation) => await isLostDispatch(delegation) ? delegation : undefined)))
      .filter((delegation): delegation is NexumOrchestrationDelegationStatus => Boolean(delegation))
    if (interrupted.length > 0) {
      replaceExecution(record, {
        delegations: record.execution.delegations.map((delegation) => interrupted.some((item) => item.id === delegation.id)
          ? { ...delegation, state: "queued", childSessionID: undefined, executionID: undefined }
          : delegation),
      })
      await persistRecord(record)
    }
    record.execution.delegations
      .filter((delegation) => delegation.state === "running" && delegation.childSessionID)
      .forEach((delegation) => watch(record, delegation.id, delegation.childSessionID!))
    await schedule(record)
    await flushParentResumeOutbox(record)
  }

  async function sweep(): Promise<readonly NexumOrchestrationExecution[]> {
    if (closed) return []
    await hydrateStore()
    const records = [...executions.values()]
    await Promise.all(records.map((record) => withAdmission(record.execution.planID, () => sweepRecord(record))))
    return records.map((record) => copyExecution(record.execution))
  }

  async function sweepRecord(record: InternalExecution): Promise<void> {
    const now = Date.now()
    const expired = record.execution.delegations.filter((delegation) => {
      if (delegation.state !== "running") return false
      const startedAt = delegation.dispatch?.lastObservedAt ?? delegation.dispatch?.startedAt
      return startedAt !== undefined && now - Date.parse(startedAt) >= dispatchLeaseMs
    })
    for (const delegation of expired) {
      if (!options.coordinator.get) continue
      const child = delegation.childSessionID ? await options.coordinator.get(delegation.childSessionID) : undefined
      if (child) {
        replaceDelegation(record, delegation.id, {
          dispatch: delegation.dispatch ? { ...delegation.dispatch, lastObservedAt: new Date(now).toISOString() } : delegation.dispatch,
        })
        watch(record, delegation.id, delegation.childSessionID!)
        await persistRecord(record)
        continue
      }
      if ((delegation.dispatch?.attempt ?? 1) >= maxDispatchAttempts) {
        await settleFailure(record, delegation.id, "recovery_exhausted")
        continue
      }
      replaceDelegation(record, delegation.id, {
        state: "queued",
        childSessionID: undefined,
        executionID: undefined,
        dispatchState: "lost",
      })
      await persistRecord(record)
      await schedule(record)
    }
    await flushParentResumeOutbox(record)
  }

  async function recoverExecutions(): Promise<readonly NexumOrchestrationExecution[]> {
    await hydrateStore()
    await restoreJournal()
    await Promise.all([...executions.values()].map((record) => recoverPlan(record)))
    return [...executions.values()].map((record) => copyExecution(record.execution))
  }

  async function isLostDispatch(delegation: NexumOrchestrationDelegationStatus): Promise<boolean> {
    if (!delegation.childSessionID) return true
    if (!options.coordinator.get) return false
    return !(await options.coordinator.get(delegation.childSessionID))
  }

  async function schedule(record: InternalExecution): Promise<void> {
    if (closed || record.execution.state === "cancelled" || record.execution.state === "completed" || record.execution.state === "failed" || record.execution.state === "cancelling") return
    const blocked = record.execution.delegations.filter((delegation) => delegation.state === "queued" && record.execution.plan.delegations
      .find((item) => item.id === delegation.id)?.dependsOn.some((dependency) => {
        const dependencyState = record.execution.delegations.find((item) => item.id === dependency)?.state
        return dependencyState === "failed" || dependencyState === "cancelled"
      }))
    if (blocked.length > 0) {
      replaceExecution(record, { delegations: record.execution.delegations.map((delegation) => blocked.some((item) => item.id === delegation.id)
        ? { ...delegation, state: "failed", failureCode: "dependency_failed" }
        : delegation) })
      await persistRecord(record)
    }
    const retryable = record.execution.delegations.filter((delegation) =>
      delegation.state === "failed" &&
      delegation.failureCode !== "dependency_failed" &&
      delegation.failureCode !== "recovery_exhausted" &&
      (delegation.dispatch?.attempt ?? 1) < maxDispatchAttempts,
    )
    if (retryable.length > 0) {
      replaceExecution(record, {
        delegations: record.execution.delegations.map((delegation) => retryable.some((item) => item.id === delegation.id)
          ? {
              ...delegation,
              state: "queued",
              childSessionID: undefined,
              executionID: undefined,
              dispatchState: "created",
              failureCode: undefined,
            }
          : delegation),
      })
      await persistRecord(record)
    }
    const activeCount = record.execution.delegations.filter((delegation) => delegation.state === "running").length
    if (record.execution.delegations.some((delegation) =>
      (delegation.state === "failed" && !retryable.some((item) => item.id === delegation.id)) || delegation.state === "cancelled",
    )) {
      replaceExecution(record, {
        state: activeCount > 0 ? "waiting" : "failed",
        ...(activeCount === 0
          ? { delegations: record.execution.delegations.map((delegation) => delegation.state === "queued" ? { ...delegation, state: "failed", failureCode: "plan_failed" } : delegation) }
          : {}),
      })
      await persistRecord(record)
      if (activeCount === 0) await appendJournal({
        sessionID: record.execution.parentExecution.sessionID,
        executionID: record.execution.parentExecution.executionID,
        type: "orchestration.plan.failed",
        data: { planID: record.execution.planID },
      })
      return
    }
    const eligible = record.execution.delegations.filter((delegation) => delegation.state === "queued" && isEligible(record, delegation.id))
    const oneAtATime = record.execution.strategy === "single" || record.execution.strategy === "sequential"
    const available = oneAtATime ? Math.max(0, 1 - activeCount) : Math.max(0, maxConcurrentChildren - activeCount)
    const selected = selectEligible(record, eligible, available)
    if (selected.length > 0) {
      replaceExecution(record, { state: "running" })
      await persistRecord(record)
      await Promise.all(selected.map((delegation) => start(record, delegation.id)))
      if (record.execution.state === "running" && record.execution.delegations.some((delegation) => delegation.state === "running")) {
        replaceExecution(record, { state: "waiting_children" })
        await persistRecord(record)
      }
      return
    }
    if (activeCount > 0) {
      replaceExecution(record, { state: "waiting_children" })
      await persistRecord(record)
      return
    }
    if (record.execution.delegations.every((delegation) => delegation.state === "completed")) {
      replaceExecution(record, { state: "completed" })
      await persistRecord(record)
      await appendJournal({
        sessionID: record.execution.parentExecution.sessionID,
        executionID: record.execution.parentExecution.executionID,
        type: "orchestration.plan.completed",
        data: { planID: record.execution.planID },
      })
    }
  }

  async function start(record: InternalExecution, delegationID: string): Promise<void> {
    const delegation = record.execution.plan.delegations.find((item) => item.id === delegationID)
    if (!delegation) return
    const previousDispatch = record.execution.delegations.find((item) => item.id === delegationID)?.dispatch
    const attempt = (previousDispatch?.attempt ?? 0) + 1
    const executionEpoch = (previousDispatch?.executionEpoch ?? 0) + 1
    const dispatchID = `${record.execution.planID}:${delegationID}:dispatch:${attempt}`
    const startedAt = new Date().toISOString()
    replaceDelegation(record, delegationID, {
      state: "running",
      dispatch: {
        taskID: delegation.taskIDs[0] ?? delegationID,
        delegationID,
        dispatchID,
        attempt,
        executionEpoch,
        startedAt,
        lastObservedAt: startedAt,
      },
      dispatchState: "running",
    })
    const input = {
      parentSessionID: record.execution.parentExecution.sessionID,
      executionID: record.execution.parentExecution.executionID,
      text: formatMission(delegation),
      name: delegation.name,
      label: delegation.id,
      taskID: delegation.taskIDs[0] ?? delegation.id,
      dispatchID,
      executionEpoch,
      acceptanceCriteria: delegation.acceptanceCriteria,
      mode: "one_shot" as const,
      idempotencyKey: attempt === 1
        ? `${record.execution.planID}:${delegation.id}`
        : `${record.execution.planID}:${delegation.id}:attempt:${attempt}`,
    }
    const activate = record.execution.plan.worktreePolicy === "inherit" ? options.coordinator.fork : options.coordinator.spawn
    const receipt = await activate(input).catch((error: unknown) => {
      replaceDelegation(record, delegationID, { state: "failed", dispatchState: "lost", failureCode: errorCode(error) })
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
    await persistRecord(record)
    await appendJournal({
      sessionID: record.execution.parentExecution.sessionID,
      executionID: record.execution.parentExecution.executionID,
      type: "orchestration.delegation.started",
      data: { planID: record.execution.planID, delegationID, childSessionID: receipt.childSessionID, executionID: receipt.executionID },
    })
    watch(record, delegationID, receipt.childSessionID)
  }

  function watch(record: InternalExecution, delegationID: string, childSessionID: string): void {
    if (record.observing.has(delegationID) || closed) return
    const controller = new AbortController()
    record.observerControllers.set(delegationID, controller)
    const observation = observe(record, delegationID, childSessionID, controller.signal).catch((error: unknown) => {
      if (closed || controller.signal.aborted) return
      return withAdmission(record.execution.planID, () => settleFailure(record, delegationID, errorCode(error))).catch(() => undefined)
    })
    record.observers.add(observation)
    void observation.finally(() => {
      record.observers.delete(observation)
      record.observerControllers.delete(delegationID)
      record.observing.delete(delegationID)
    }).catch(() => undefined)
  }

  function createRecord(plan: NexumOrchestrationPlan, fingerprint = JSON.stringify(plan)): InternalExecution {
    const now = new Date().toISOString()
    return {
      execution: {
        planID: plan.planID,
        parentExecution: plan.parentExecution,
        strategy: plan.strategy,
        state: "validated",
        plan,
        delegations: plan.delegations.map((delegation) => createDelegationStatus(plan.planID, delegation)),
        createdAt: now,
        updatedAt: now,
      },
      fingerprint,
      observing: new Set<string>(),
      observers: new Set<Promise<void>>(),
      observerControllers: new Map<string, AbortController>(),
    }
  }

  function createRestoredRecord(execution: NexumOrchestrationExecution, fingerprint: string): InternalExecution {
    return {
      execution,
      fingerprint,
      observing: new Set<string>(),
      observers: new Set<Promise<void>>(),
      observerControllers: new Map<string, AbortController>(),
    }
  }

  async function appendJournal(input: {
    readonly sessionID: string
    readonly executionID: string
    readonly type: NexumExecutionJournalFactType
    readonly data: Record<string, unknown>
  }): Promise<void> {
    if (!options.journal) return
    await options.journal.append(input).catch(() => undefined)
  }

  async function appendDelegationState(record: InternalExecution, delegationID: string, state: "completed" | "failed" | "cancelled", failureCode?: string): Promise<void> {
    await appendJournal({
      sessionID: record.execution.parentExecution.sessionID,
      executionID: record.execution.parentExecution.executionID,
      type: `orchestration.delegation.${state}` as NexumExecutionJournalFactType,
      data: { planID: record.execution.planID, delegationID, ...(failureCode ? { failureCode } : {}) },
    })
  }

  async function observe(record: InternalExecution, delegationID: string, childSessionID: string, signal?: AbortSignal): Promise<void> {
    if (record.observing.has(delegationID)) return
    record.observing.add(delegationID)
    try {
      const result = await options.coordinator.collect({
        parentSessionID: record.execution.parentExecution.sessionID,
        childSessionID,
        wait: true,
        ...(signal ? { signal } : {}),
      })
      record.observing.delete(delegationID)
      await withAdmission(record.execution.planID, () => settle(record, delegationID, result))
    } finally {
      record.observing.delete(delegationID)
    }
  }

  async function settle(record: InternalExecution, delegationID: string, result: NexumSubagentResult): Promise<void> {
    if (record.execution.state === "cancelled") return
    const current = record.execution.delegations.find((delegation) => delegation.id === delegationID)
    const stale = !current
      || Boolean(current.executionID && current.executionID !== result.executionID)
      || Boolean(current?.dispatch && result.dispatchID && current.dispatch.dispatchID !== result.dispatchID)
      || Boolean(current?.dispatch && result.taskID && current.dispatch.taskID !== result.taskID)
      || Boolean(current?.dispatch && result.executionEpoch !== undefined && current.dispatch.executionEpoch !== result.executionEpoch)
    if (stale) {
      await settleFailure(record, delegationID, "stale_dispatch_result")
      return
    }
    if (!current?.dispatch) {
      await settleFailure(record, delegationID, "missing_dispatch_identity")
      return
    }
    await reportWorkerDoneNow({
      planID: record.execution.planID,
      taskID: result.taskID ?? current.dispatch.taskID,
      delegationID,
      dispatchID: result.dispatchID ?? current.dispatch.dispatchID,
      executionID: result.executionID,
      executionEpoch: result.executionEpoch ?? current.dispatch.executionEpoch,
      outcome: result.status === "completed" ? "succeeded" : result.status === "cancelled" ? "cancelled" : "failed",
      ...(result.summary ? { summary: result.summary } : {}),
      ...(result.evidence ? { evidence: result.evidence } : {}),
      ...(result.failureCode ? { failureCode: result.failureCode } : {}),
      completedAt: result.completedAt,
    })
  }

  async function settleFailure(record: InternalExecution, delegationID: string, failureCode: string): Promise<void> {
    if (record.execution.state === "cancelled") return
    const current = record.execution.delegations.find((delegation) => delegation.id === delegationID)
    if (!current?.dispatch) return
    await reportWorkerDoneNow({
      planID: record.execution.planID,
      taskID: current.dispatch.taskID,
      delegationID,
      dispatchID: current.dispatch.dispatchID,
      executionID: current.executionID ?? record.execution.parentExecution.executionID,
      executionEpoch: current.dispatch.executionEpoch,
      outcome: "failed",
      failureCode,
      completedAt: new Date().toISOString(),
    })
  }

  async function reportWorkerDoneNow(input: NexumOrchestrationWorkerDone): Promise<NexumOrchestrationExecution> {
    const record = requireExecution(input.planID)
    const current = record.execution.delegations.find((delegation) => delegation.id === input.delegationID)
    if (!current?.dispatch) throw new NexumOrchestrationExecutorError("plan_not_found", "委派或 Dispatch 不存在")
    if (
      current.dispatch.taskID !== input.taskID
      || current.dispatch.dispatchID !== input.dispatchID
      || current.executionID !== input.executionID
      || current.dispatch.executionEpoch !== input.executionEpoch
    ) {
      throw new NexumOrchestrationExecutorError("stale_dispatch_result", "WorkerDone 不属于当前 Dispatch")
    }
    if (["completed", "failed", "cancelled"].includes(current.state)) return record.execution
    const completed = input.outcome === "succeeded"
    const state = completed ? "completed" : input.outcome === "cancelled" ? "cancelled" : "failed"
    const dispatchState = completed ? "settled" : input.outcome === "cancelled" ? "stopped" : "lost"
    replaceDelegation(record, input.delegationID, {
      state,
      dispatchState,
      ...(input.failureCode ? { failureCode: input.failureCode } : {}),
      ...(input.evidence ? { evidence: input.evidence } : {}),
      ...(input.summary && !input.evidence ? {
        evidence: [{ evidenceID: input.dispatchID, kind: "summary" as const, reference: input.summary, accepted: completed }],
      } : {}),
    })
    await appendJournal({
      sessionID: record.execution.parentExecution.sessionID,
      executionID: record.execution.parentExecution.executionID,
      type: "orchestration.worker_done",
      data: {
        planID: input.planID,
        taskID: input.taskID,
        delegationID: input.delegationID,
        dispatchID: input.dispatchID,
        executionID: input.executionID,
        executionEpoch: input.executionEpoch,
        outcome: input.outcome,
        ...(input.failureCode ? { failureCode: input.failureCode } : {}),
      },
    })
    queueParentResume(record, input.delegationID)
    await persistRecord(record)
    await appendDelegationState(record, input.delegationID, state === "completed" ? "completed" : state === "cancelled" ? "cancelled" : "failed", input.failureCode)
    await schedule(record)
    await flushParentResumeOutbox(record)
    return record.execution
  }

  function queueParentResume(record: InternalExecution, delegationID: string): void {
    const delegation = record.execution.delegations.find((item) => item.id === delegationID)
    if (!delegation) return
    const dispatchID = delegation.dispatch?.dispatchID ?? delegation.childSessionID ?? delegationID
    const messageID = `${record.execution.planID}:${delegationID}:${dispatchID}:resume`
    if (record.execution.outbox?.some((message) => message.messageID === messageID)) return
    const message: NexumOrchestrationOutboxMessage = {
      messageID,
      type: "parent.resume_required",
      planID: record.execution.planID,
      parentExecution: record.execution.parentExecution,
      delegationID,
      dispatchID,
      createdAt: new Date().toISOString(),
    }
    replaceExecution(record, { outbox: [...(record.execution.outbox ?? []), message] })
  }

  async function flushParentResumeOutbox(record: InternalExecution): Promise<void> {
    if (!options.onParentResumeRequired) return
    for (const message of record.execution.outbox ?? []) {
      if (message.deliveredAt) continue
      const attemptedAt = new Date().toISOString()
      const attempted = {
        ...message,
        deliveryAttempts: (message.deliveryAttempts ?? 0) + 1,
        lastAttemptAt: attemptedAt,
        lastDeliveryError: undefined,
      }
      replaceExecution(record, {
        outbox: (record.execution.outbox ?? []).map((item) => item.messageID === message.messageID ? attempted : item),
      })
      await persistRecord(record)
      try {
        const accepted = await options.onParentResumeRequired(attempted)
        if (accepted === false) {
          replaceExecution(record, {
            outbox: (record.execution.outbox ?? []).map((item) => item.messageID === message.messageID
              ? { ...item, lastDeliveryError: "parent_resume_not_accepted" }
              : item),
          })
          await persistRecord(record)
          scheduleParentResumeRetry(record.execution.planID)
          return
        }
      } catch (error) {
        replaceExecution(record, {
          outbox: (record.execution.outbox ?? []).map((item) => item.messageID === message.messageID
            ? { ...item, lastDeliveryError: error instanceof Error ? error.message : String(error) }
            : item),
        })
        await persistRecord(record)
        return
      }
      replaceExecution(record, {
        outbox: (record.execution.outbox ?? []).map((item) => item.messageID === message.messageID
          ? { ...item, deliveredAt: new Date().toISOString(), lastDeliveryError: undefined }
          : item),
      })
      await persistRecord(record)
    }
  }

  function scheduleParentResumeRetry(planID: string): void {
    if (closed || parentResumeRetryTimers.has(planID)) return
    const timer = setTimeout(() => {
      parentResumeRetryTimers.delete(planID)
      const record = executions.get(planID)
      if (!record) return
      void withAdmission(planID, () => flushParentResumeOutbox(record)).catch(() => undefined)
    }, 50)
    parentResumeRetryTimers.set(planID, timer)
  }

  async function restoreJournal(): Promise<void> {
    if (restored || !options.journal || options.store) return
    if (restoring) return restoring
    restoring = (async () => {
      const entries = await options.journal!.list()
      entries.forEach((entry) => applyJournalEntry(entry))
      restored = true
    })()
    await restoring
  }

  async function hydrateStore(): Promise<void> {
    if (storeLoaded || !options.store) return
    if (storeLoading) return storeLoading
    storeLoading = (async () => {
      const records = await options.store!.list()
      records.forEach((stored) => executions.set(stored.planID, createRestoredRecord(stored.execution, stored.fingerprint)))
      storeLoaded = true
    })()
    await storeLoading
  }

  async function persistRecord(record: InternalExecution): Promise<void> {
    if (options.store) {
      await options.store.update({
        planID: record.execution.planID,
        fingerprint: record.fingerprint,
        execution: record.execution,
      })
    }
    await publishTaskProgress(record)
  }

  async function publishTaskProgress(record: InternalExecution): Promise<void> {
    if (!options.events) return
    const progress = toNexumTaskProgress(record.execution)
    const fingerprint = JSON.stringify({ state: progress.state, tasks: progress.tasks })
    if (record.lastProgressFingerprint === fingerprint) return
    const task = progress.tasks?.find((item) => item.status === "running") ?? progress.tasks?.[0]
    const data: NexumOrchestrationTaskUpdatedEventData = {
      planID: progress.planID,
      task: task ?? {
        id: "",
        title: "",
        status: "queued",
        dependsOn: [],
        updatedAt: progress.updatedAt,
      },
      progress,
    }
    const event = {
      eventID: randomUUID(),
      runID: record.execution.parentExecution.executionID,
      executionID: record.execution.parentExecution.executionID,
      sessionID: record.execution.parentExecution.sessionID,
      type: "orchestration.task.updated",
      occurredAt: progress.updatedAt,
      data: data as Record<string, unknown>,
    }
    const published = options.events.append
      ? await options.events.append(event).then(() => true, () => false)
      : await options.events.publish({ ...event, sequence: options.events.nextSequence ? await options.events.nextSequence(event.sessionID) : 0 }).then(() => true, () => false)
    if (published) record.lastProgressFingerprint = fingerprint
  }

  function applyJournalEntry(entry: NexumExecutionJournalEntry): void {
    const data = entry.data
    const planID = readJournalText(data, "planID")
    if (entry.type === "orchestration.plan.accepted") {
      const plan = readJournalPlan(data?.plan)
      if (!plan || executions.has(plan.planID)) return
      executions.set(plan.planID, createRecord(plan))
      return
    }
    if (!planID) return
    const record = executions.get(planID)
    if (!record) return
    const delegationID = readJournalText(data, "delegationID")
    if (delegationID && entry.type.startsWith("orchestration.delegation.")) {
      const childSessionID = readJournalText(data, "childSessionID")
      const executionID = readJournalText(data, "executionID")
      const state = entry.type.endsWith("started") ? "running" : entry.type.endsWith("completed") ? "completed" : entry.type.endsWith("cancelled") ? "cancelled" : "failed"
      replaceDelegation(record, delegationID, {
        state,
        ...(childSessionID ? { childSessionID } : {}),
        ...(executionID ? { executionID } : {}),
        ...(readJournalText(data, "failureCode") ? { failureCode: readJournalText(data, "failureCode") } : {}),
      })
      return
    }
    if (delegationID && (entry.type === "orchestration.workspace.integrated" || entry.type === "orchestration.workspace.cleaned")) {
      replaceDelegation(record, delegationID, {
        ...(readJournalText(data, "workspaceID") ? { workspaceID: readJournalText(data, "workspaceID") } : {}),
        ...(readJournalText(data, "workspaceStatus") ? { workspaceStatus: readJournalText(data, "workspaceStatus") as NexumWorkspaceStatus } : {}),
        ...(readJournalText(data, "workspaceReference") ? { workspaceReference: readJournalText(data, "workspaceReference") } : {}),
      })
      return
    }
    if (entry.type === "orchestration.plan.completed") replaceExecution(record, { state: "completed" })
    if (entry.type === "orchestration.plan.failed") replaceExecution(record, { state: "failed" })
    if (entry.type === "orchestration.plan.cancelled") replaceExecution(record, { state: "cancelled" })
  }

  async function changeWorkspace(planID: string, delegationID: string, action: "integrate" | "cleanup"): Promise<NexumOrchestrationExecution> {
    const record = requireExecution(planID)
    const delegation = record.execution.delegations.find((item) => item.id === delegationID)
    if (!delegation?.childSessionID) throw new NexumOrchestrationExecutorError("plan_not_found", "委派尚未创建 child workspace")
    const entry = await options.coordinator[action === "integrate" ? "integrateWorkspace" : "cleanupWorkspace"]({
      parentSessionID: record.execution.parentExecution.sessionID,
      childSessionID: delegation.childSessionID,
      executionID: record.execution.parentExecution.executionID,
    })
    if (entry.workspace) replaceDelegation(record, delegationID, {
      workspaceID: entry.workspace.workspaceID,
      workspaceStatus: entry.workspace.lifecycleStatus,
      ...(entry.workspace.reference ? { workspaceReference: entry.workspace.reference } : {}),
    })
    await persistRecord(record)
    await appendJournal({
      sessionID: record.execution.parentExecution.sessionID,
      executionID: record.execution.parentExecution.executionID,
      type: action === "integrate" ? "orchestration.workspace.integrated" : "orchestration.workspace.cleaned",
      data: {
        planID,
        delegationID,
        ...(entry.workspace ? {
          workspaceID: entry.workspace.workspaceID,
          workspaceStatus: entry.workspace.lifecycleStatus,
          ...(entry.workspace.reference ? { workspaceReference: entry.workspace.reference } : {}),
        } : {}),
      },
    })
    return copyExecution(record.execution)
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

  function replaceExecution(record: InternalExecution, patch: Partial<Pick<NexumOrchestrationExecution, "state" | "delegations" | "outbox">>): void {
    record.execution = {
      ...record.execution,
      ...patch,
      version: (record.execution.version ?? 0) + 1,
      updatedAt: new Date().toISOString(),
    }
  }

  function replaceDelegation(record: InternalExecution, delegationID: string, patch: Partial<NexumOrchestrationDelegationStatus>): void {
    replaceExecution(record, {
      delegations: record.execution.delegations.map((delegation) => delegation.id === delegationID ? { ...delegation, ...patch } : delegation),
    })
  }
}

function readJournalText(data: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = data?.[key]
  return typeof value === "string" && value.length > 0 ? value : undefined
}

function readJournalPlan(input: unknown): NexumOrchestrationPlan | undefined {
  if (!input) return undefined
  try {
    return validateNexumOrchestrationPlan(input)
  } catch {
    return undefined
  }
}

interface InternalExecution {
  execution: NexumOrchestrationExecution
  readonly fingerprint: string
  readonly observing: Set<string>
  readonly observers: Set<Promise<void>>
  readonly observerControllers: Map<string, AbortController>
  lastProgressFingerprint?: string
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

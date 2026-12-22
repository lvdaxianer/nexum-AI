/**
 * Nexum Core 本地子代理的创建、激活、取消和 parent-child 目录协调器。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-06
 */

import { createHash, randomUUID } from "node:crypto"
import { join } from "node:path"
import { NexumSessionError } from "./index.js"
import type {
  MessageStore,
  ModelMessage,
  NexumExecutionContext,
  PermissionRequestSnapshot,
  NexumSubagentActivationReceipt,
  NexumSubagentCloseReceipt,
  NexumSubagentCompletionGate,
  NexumSubagentCoordinator,
  NexumSubagentEntry,
  NexumSubagentErrorCode,
  NexumSubagentRunner,
  NexumSubagentPermissionRequest,
  NexumSubagentParentTerminalReason,
  NexumSubagentResult,
  NexumSubagentStartInput,
  NexumSubagentStore,
  NexumSubagentWorkspace,
  NexumSubagentWorkspaceControlInput,
  NexumSubagentWorkspaceManager,
  EventSink,
  RuntimeEvent,
  SessionRecord,
} from "./index.js"
import type { NexumPermissionBroker } from "./permission.js"
import { isNexumSubagentTerminalStatus, NexumSubagentError } from "./subagent.js"

const MAX_SUBAGENT_PROMPT_LENGTH = 64_000
const MAX_SUBAGENT_RESULT_LENGTH = 32_000
const MAX_PARENT_SETTLEMENT_LENGTH = 4_000
const MAX_PARENT_SETTLEMENT_REFERENCES = 8
const SETTLEMENT_CONTINUATION_RETRY_DELAY_MS = 50

/** 子代理协调器的容量和运行端口。 */
export interface NexumSubagentCoordinatorOptions {
  readonly store: NexumSubagentStore
  readonly runner: NexumSubagentRunner
  readonly messageStore: MessageStore
  readonly events: EventSink
  readonly maxDepth?: number
  readonly maxConcurrentChildren?: number
  readonly maxRecoveryAttempts?: number
  /** 子代理无新事件时的单个响应窗口，默认 2000ms。 */
  readonly responseWindowMs?: number
  /** 连续无事件窗口上限，默认 10 次。 */
  readonly maxMissedAttempts?: number
  /** 子 Agent 使用的权限 Broker；请求只通过父 Session 事件和 scoped reply 暴露。 */
  readonly permissions?: Pick<NexumPermissionBroker, "list" | "reply" | "observe">
  /** Fork 子 Session 后复制 Session 私有 Skill、Tool 等运行时元数据。 */
  readonly forkSession?: (sourceSessionID: string, targetSessionID: string) => Promise<void>
  readonly workspaceManager?: NexumSubagentWorkspaceManager
  /** 子代理报告 completed 前的交付证据门禁。 */
  readonly completionGate?: NexumSubagentCompletionGate
}

/** 创建 Core 子代理协调器；激活只写入目录并异步运行，不阻塞父 Agent。 */
export function createNexumSubagentCoordinator(options: NexumSubagentCoordinatorOptions): NexumSubagentCoordinator {
  const maxDepth = normalizeLimit(options.maxDepth, 3)
  const maxConcurrentChildren = normalizeLimit(options.maxConcurrentChildren, 8)
  const maxRecoveryAttempts = normalizeLimit(options.maxRecoveryAttempts, 3)
  const responseWindowMs = normalizeLimit(options.responseWindowMs, 2_000)
  const maxMissedAttempts = normalizeLimit(options.maxMissedAttempts, 10)
  const workspaceManager = options.workspaceManager ?? createDefaultWorkspaceManager()
  const parentAdmissions = new Map<string, Promise<unknown>>()
  const sequenceAdmissions = new Map<string, Promise<unknown>>()
  const sequences = new Map<string, number>()
  const pendingPermissions = new Map<string, Set<string>>()
  const resultWaiters = new Map<string, Set<{
    readonly resolve: (result: NexumSubagentResult) => void
    readonly reject: (error: unknown) => void
  }>>()
  const closeAdmissions = new Map<string, Promise<unknown>>()
  const parentCloseReasons = new Map<string, NexumSubagentParentTerminalReason>()
  const closedParentReasons = new Map<string, NexumSubagentParentTerminalReason>()
  const parentAdmissionEpochs = new Map<string, number>()
  const orchestratingParents = new Set<string>()
  const settlementDrains = new Map<string, Promise<void>>()
  const settlementContinuations = new Map<string, Promise<unknown>>()
  const settlementContinuationDepth = new Map<string, number>()

  options.permissions?.observe?.((request) => relayPermission(request).catch(() => undefined))

  const queueForParent = <T>(parentSessionID: string, operation: () => Promise<T>, signal?: AbortSignal): Promise<T> => {
    const previous = parentAdmissions.get(parentSessionID) ?? Promise.resolve()
    const run = async (): Promise<T> => {
      throwIfAborted(signal)
      return operation()
    }
    const current = previous.then(run, run)
    parentAdmissions.set(parentSessionID, current.then(() => undefined, () => undefined))
    return current
  }

  const queueSettlementContinuation = <T>(parentSessionID: string, operation: () => Promise<T>): Promise<T> => {
    const previous = settlementContinuations.get(parentSessionID) ?? Promise.resolve()
    const current = previous.then(operation, operation)
    const settled = current.then(() => undefined, () => undefined)
    settlementContinuations.set(parentSessionID, settled)
    void settled.finally(() => {
      if (settlementContinuations.get(parentSessionID) === settled) settlementContinuations.delete(parentSessionID)
    }).catch(() => undefined)
    return current
  }

  const publishEvent = async (event: Omit<RuntimeEvent, "sequence">): Promise<void> => {
    if (options.events.append) {
      await options.events.append(event)
      return
    }
    await options.events.publish({ ...event, sequence: await nextSequence(event.sessionID) })
  }

  const activate = (input: NexumSubagentStartInput, kind: "spawn" | "fork") => {
    const admissionEpoch = parentAdmissionEpochs.get(input.parentSessionID) ?? 0
    return queueForParent(input.parentSessionID, async () => {
    const parent = await options.runner.sessions.get(input.parentSessionID)
    if (!parent) throw subagentError("parent_not_found", "父 Session 不存在")
    if ((parentAdmissionEpochs.get(input.parentSessionID) ?? 0) !== admissionEpoch) throw subagentError("parent_terminal", "父 Session 已进入终态，不能启动子代理")
    if (closedParentReasons.has(input.parentSessionID)) throw subagentError("parent_terminal", "父 Session 已进入终态，不能启动子代理")
    if (parent.status === "cancelled" || parent.status === "failed") throw subagentError("parent_terminal", "父 Session 已进入终态，不能启动子代理")
    const text = requirePrompt(input.text)
    const name = requireName(input.name)
    const mode = input.mode ?? "continuable"
    const requestHash = hashRequest({ kind, text, name, mode, label: input.label })
    const existing = input.idempotencyKey
      ? await options.store.getByIdempotency(input.parentSessionID, input.idempotencyKey)
      : undefined
    if (existing) {
      if (existing.requestHash !== requestHash) throw subagentError("idempotency_conflict", "幂等键已用于不同子代理请求", existing.childSessionID)
      if (isNexumSubagentTerminalStatus(existing.status) || existing.status === "running" || existing.status === "starting") {
        return toReceipt(existing, true)
      }
    }
    const parentEntry = await options.store.get(input.parentSessionID)
    if (parentEntry) {
      throw subagentError("depth_exceeded", "子代理是叶子执行单元，不能再创建子代理")
    }
    const depth = 1
    if (depth > maxDepth) throw subagentError("depth_exceeded", "子代理嵌套深度已达到上限")
    const activeChildren = (await options.store.list(input.parentSessionID)).filter(
      (entry) => (entry.status === "starting" || entry.status === "running") && entry.activityState !== "queued",
    )

    const childSessionID = randomUUID()
    const createdWorkspace = await workspaceManager.create({
      parentSessionID: input.parentSessionID,
      childSessionID,
      parentDirectory: parent.directory,
    })
    const workspace = { ...createdWorkspace, lifecycleStatus: createdWorkspace.lifecycleStatus ?? "active" as const }
    let child: SessionRecord | undefined
    let entryPersisted = false
    try {
      child = await options.runner.sessions.create({
        sessionID: childSessionID,
        directory: workspace.path,
        name,
        ...(parent.mode ? { mode: parent.mode } : {}),
        ...(parent.goalMode !== undefined ? { goalMode: parent.goalMode } : {}),
        ...(parent.promptProfile ? { promptProfile: parent.promptProfile } : {}),
        ...(parent.sessionPrompt ? { sessionPrompt: parent.sessionPrompt } : {}),
        ...(parent.modelSnapshot ? { modelSnapshot: parent.modelSnapshot } : {}),
        ...(parent.extensionContext ? { extensionContext: parent.extensionContext } : {}),
      })
      await assertParentAdmission(input.parentSessionID, admissionEpoch, input.signal)
      if (kind === "fork") {
        await options.messageStore.save(child.sessionID, await options.messageStore.load(parent.sessionID))
        await options.forkSession?.(input.parentSessionID, child.sessionID)
      }
      await assertParentAdmission(input.parentSessionID, admissionEpoch, input.signal)
      const executionID = randomUUID()
      const timestamp = new Date().toISOString()
      const entry: NexumSubagentEntry = {
        parentSessionID: input.parentSessionID,
        childSessionID: child.sessionID,
        ...(input.label ? { label: input.label } : {}),
        ...(input.taskID ? { taskID: input.taskID } : {}),
        ...(input.dispatchID ? { dispatchID: input.dispatchID } : {}),
        ...(input.acceptanceCriteria ? { acceptanceCriteria: [...input.acceptanceCriteria] } : {}),
        taskPreview: text.slice(0, 240),
        taskText: text,
        name,
        mode,
        status: "starting",
        depth,
        createdAt: timestamp,
        updatedAt: timestamp,
        startedAt: timestamp,
        lastExecutionID: executionID,
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        requestHash,
        ...(input.requestId ? { requestId: input.requestId } : {}),
        executionEpoch: input.executionEpoch ?? 1,
        attempt: 0,
        missedAttempts: 0,
        lastEventAt: timestamp,
        activityState: activeChildren.length < maxConcurrentChildren ? "active" : "queued",
        workspace,
      }
      await options.store.save(entry)
      entryPersisted = true
      orchestratingParents.add(input.parentSessionID)
      await publishLifecycle("subagent.started", entry, input)
      if (entry.activityState === "active") void runChild({ entry, input, executionID, text })
      else void scheduleQueuedChildren(input.parentSessionID)
      return toReceipt(entry, false)
    } catch (error) {
      if (!entryPersisted) {
        if (child) await discardChild(child.sessionID)
        await workspaceManager.cleanup(workspace).catch(() => undefined)
      }
      throw error
    }
    }, input.signal)
  }

  const prompt = (input: NexumSubagentStartInput & { readonly childSessionID: string }) => queueForParent(input.parentSessionID, async () => {
    const entry = await options.store.get(input.childSessionID)
    if (!entry) throw subagentError("child_not_found", "子 Session 不存在", input.childSessionID)
    if (entry.parentSessionID !== input.parentSessionID) throw subagentError("parent_child_mismatch", "子 Session 不属于当前父 Session", input.childSessionID)
    if (entry.mode !== "continuable") throw subagentError("not_continuable", "该子代理不支持继续执行", input.childSessionID)
    if (entry.status === "starting" || entry.status === "running") throw subagentError("session_busy", "子代理当前正在运行", input.childSessionID)
    const text = requirePrompt(input.text)
    const executionID = randomUUID()
    const updated: NexumSubagentEntry = {
      ...entry,
      status: "starting",
      taskPreview: text.slice(0, 240),
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      lastExecutionID: executionID,
      failureCode: undefined,
      completedAt: undefined,
      requestId: input.requestId,
      executionEpoch: (entry.executionEpoch ?? 1) + 1,
      attempt: 0,
      missedAttempts: 0,
      lastEventAt: new Date().toISOString(),
      activityState: "active",
    }
    await options.store.update(entry.childSessionID, updated)
    await publishLifecycle("subagent.started", updated, input)
    void runChild({ entry: updated, input, executionID, text })
    return toReceipt(updated, false)
  }, input.signal)

  async function runChild(input: {
    readonly entry: NexumSubagentEntry
    readonly input: NexumSubagentStartInput
    readonly executionID: string
    readonly text: string
  }): Promise<void> {
    if (parentCloseReasons.has(input.entry.childSessionID)) return
    let running: NexumSubagentEntry = { ...input.entry, status: "running", updatedAt: new Date().toISOString() }
    let baselineMessageCount: number | undefined
    let stopWatchdog: () => void = () => undefined
    try {
      await options.store.update(running.childSessionID, running)
      baselineMessageCount = await options.messageStore.load(running.childSessionID).then((messages) => messages.length, () => 0)
      stopWatchdog = startWatchdog(running, input.executionID, input.input)
      const result = await options.runner.run({ sessionID: running.childSessionID, text: input.text, executionID: input.executionID, ...toContext(input.input) })
      const parentReason = parentCloseReasons.get(running.childSessionID)
      if (parentReason) {
        await finalizeEntry(running, input.executionID, "cancelled", parentReason, baselineMessageCount, input.input)
      } else if (result.status === "cancelled") {
        await finalizeEntry(running, input.executionID, "cancelled", "cancelled", baselineMessageCount, input.input)
      } else if (result.status === "failed") {
        await finalizeEntry(running, input.executionID, "failed", undefined, baselineMessageCount, input.input)
      } else {
        const provisional = await buildResult(running, input.executionID, "completed", undefined, new Date().toISOString(), baselineMessageCount)
        const gate = options.completionGate
          ? await options.completionGate({ entry: running, result: provisional })
          : { accepted: true }
        await finalizeEntry(
          running,
          input.executionID,
          gate.accepted ? "completed" : "failed",
          gate.accepted ? undefined : gate.failureCode ?? "result_pending",
          baselineMessageCount,
          input.input,
        )
      }
    } catch (error) {
      const parentReason = parentCloseReasons.get(running.childSessionID)
      if (!parentReason) {
        const current = await options.runner.sessions.get(running.childSessionID)
        if (current?.status === "running") await options.runner.sessions.setStatus(running.childSessionID, "failed").catch(() => undefined)
      }
      await finalizeEntry(
        running,
        input.executionID,
        parentReason ? "cancelled" : "failed",
        parentReason ?? childFailureCode(error),
        baselineMessageCount,
        input.input,
      )
    } finally {
      stopWatchdog()
    }
  }

  function childFailureCode(error: unknown): string {
    if (error instanceof NexumSubagentError) return error.code
    if (error instanceof Error && "code" in error && typeof error.code === "string") return error.code
    if (error instanceof Error) return error.name
    return "unknown"
  }

  function startWatchdog(entry: NexumSubagentEntry, executionID: string, context: NexumExecutionContext): () => void {
    let stopped = false
    void monitor()
    return () => { stopped = true }

    async function monitor(): Promise<void> {
      const initialSequence = await options.events.lastSequence?.(entry.childSessionID) ?? 0
      let previousSequence = initialSequence
      let attempt = 0
      let missedAttempts = 0
      while (!stopped) {
        await wait(responseWindowMs)
        if (stopped) return
        const current = await options.store.get(entry.childSessionID)
        if (!current || current.lastExecutionID !== executionID || isNexumSubagentTerminalStatus(current.status)) return
        const currentSequence = await options.events.lastSequence?.(entry.childSessionID) ?? previousSequence
        attempt += 1
        if (pendingPermissions.get(entry.childSessionID)?.size) {
          missedAttempts = 0
          const waiting = await updateActivity(current, { attempt, missedAttempts, activityState: "waiting_permission" })
          if (waiting) await publishLifecycle("subagent.progress", waiting, context)
          continue
        }
        if (currentSequence !== previousSequence) {
          previousSequence = currentSequence
          missedAttempts = 0
          const active = await updateActivity(current, {
            attempt,
            missedAttempts,
            lastEventAt: new Date().toISOString(),
            activityState: "active",
          })
          if (active) await publishLifecycle("subagent.heartbeat", active, context)
          continue
        }
        missedAttempts += 1
        if (missedAttempts < maxMissedAttempts) {
          const waiting = await updateActivity(current, { attempt, missedAttempts, activityState: "waiting_response" })
          if (waiting) await publishLifecycle("subagent.progress", waiting, context)
          continue
        }
        const fallback = await updateActivity(current, { attempt, missedAttempts, activityState: "fallback" })
        if (!fallback) return
        await publishLifecycle("subagent.fallback.started", fallback, context)
        void options.runner.cancel(entry.childSessionID).then(() => undefined, () => undefined)
        await finalizeEntry(fallback, executionID, "failed", "no_response_after_10_attempts", undefined, context)
        return
      }
    }
  }

  async function updateActivity(
    entry: NexumSubagentEntry,
    patch: Partial<NexumSubagentEntry>,
  ): Promise<NexumSubagentEntry | undefined> {
    const current = await options.store.get(entry.childSessionID)
    if (!current || current.lastExecutionID !== entry.lastExecutionID || isNexumSubagentTerminalStatus(current.status)) return undefined
    const updated = { ...current, ...patch, updatedAt: new Date().toISOString() }
    await options.store.update(entry.childSessionID, updated)
    return updated
  }

  async function recover(): Promise<readonly NexumSubagentEntry[]> {
    const candidates = (await options.runner.sessions.list())
      .map((session) => session.sessionID)
      .map((childSessionID) => options.store.get(childSessionID))
    const entries = (await Promise.all(candidates)).filter((entry): entry is NexumSubagentEntry => Boolean(entry))
    await Promise.all(entries.filter((entry) => isNexumSubagentTerminalStatus(entry.status) && entry.workspace && entry.workspace.cleanupStatus !== "cleaned" && entry.workspace.lifecycleStatus !== "awaiting_review").map((entry) => cleanupWorkspace(entry)))
    const activeEntries = entries.filter((entry) => entry.status === "starting" || entry.status === "running")
    activeEntries.forEach((entry) => orchestratingParents.add(entry.parentSessionID))
    const recovered = await activeEntries.reduce<Promise<readonly NexumSubagentEntry[]>>(
      async (previous, entry) => [...await previous, await recoverEntry(entry)],
      Promise.resolve([]),
    )
    await Promise.all(
      [...new Set(activeEntries.map((entry) => entry.parentSessionID))].map(async (parentSessionID) => {
        const remaining = await options.store.list(parentSessionID)
        if (!remaining.some((entry) => entry.status === "starting" || entry.status === "running")) {
          orchestratingParents.delete(parentSessionID)
        }
      }),
    )
    await Promise.all([...new Set(entries.map((entry) => entry.parentSessionID))].map((parentSessionID) => scheduleQueuedChildren(parentSessionID)))
    await Promise.all(entries.filter((entry) => entry.result && entry.settlement?.continuationStatus === "started").map(async (entry) => {
      const parent = await options.runner.sessions.get(entry.parentSessionID)
      if (!parent || parent.status === "running" || parent.status === "cancelled") return
      await queueForParent(entry.parentSessionID, async () => {
        const current = await options.store.get(entry.childSessionID)
        if (!current?.settlement || current.settlement.continuationStatus !== "started") return
        await options.store.update(entry.childSessionID, {
          ...current,
          updatedAt: new Date().toISOString(),
          settlement: {
            ...current.settlement,
            continuationStatus: parent.status === "failed" && parent.goalMode !== true ? "blocked" : "pending",
          },
        })
      })
    }))
    await Promise.all([...new Set(entries.map((entry) => entry.parentSessionID))].map((parentSessionID) => flushSettlements(parentSessionID).catch(() => undefined)))
    return recovered
  }

  async function recoverEntry(entry: NexumSubagentEntry): Promise<NexumSubagentEntry> {
    const attempts = entry.recoveryAttempts ?? 0
    if (attempts >= maxRecoveryAttempts) return markInactive(entry, "recovery_exhausted")
    if (!options.runner.canContinue || !(await options.runner.canContinue(entry.childSessionID)) || !options.runner.continue) {
      return markInactive(entry, "not_continuable")
    }
    const recovering: NexumSubagentEntry = {
      ...entry,
      status: "running",
      recoveryAttempts: attempts + 1,
      updatedAt: new Date().toISOString(),
    }
    const executionID = recovering.lastExecutionID ?? randomUUID()
    await options.store.update(entry.childSessionID, recovering)
    try {
      await options.runner.continue(entry.childSessionID)
      return await finalizeEntry(recovering, executionID, "completed", undefined, undefined, {})
    } catch (error) {
      const failureCode = error instanceof Error ? error.name : "unknown"
      return await finalizeEntry(recovering, executionID, "failed", failureCode, undefined, {})
    }
  }

  async function markInactive(entry: NexumSubagentEntry, failureCode: "not_continuable" | "recovery_exhausted"): Promise<NexumSubagentEntry> {
    return await finalizeEntry(entry, entry.lastExecutionID ?? randomUUID(), "inactive", failureCode, undefined, {})
  }

  function closeSubagent(input: { readonly parentSessionID: string; readonly childSessionID: string }): Promise<NexumSubagentCloseReceipt> {
    const previous = closeAdmissions.get(input.childSessionID) ?? Promise.resolve()
    const current = previous.then(() => closeSubagentNow(input), () => closeSubagentNow(input))
    closeAdmissions.set(input.childSessionID, current.then(() => undefined, () => undefined))
    return current
  }

  async function closeSubagentNow(input: { readonly parentSessionID: string; readonly childSessionID: string }): Promise<NexumSubagentCloseReceipt> {
    const entry = await requireChild(input.parentSessionID, input.childSessionID)
    if (entry.closedAt) return {
      parentSessionID: entry.parentSessionID,
      childSessionID: entry.childSessionID,
      status: "closed",
      closedAt: entry.closedAt,
      idempotent: true,
    }
    if (!isNexumSubagentTerminalStatus(entry.status)) throw subagentError("invalid_transition", "子代理尚未进入终态，不能关闭", entry.childSessionID)
    await publishLifecycle("subagent.close.requested", entry, {})
    if (options.runner.close) void options.runner.close(entry.childSessionID).then(() => undefined, () => undefined)
    const closedAt = new Date().toISOString()
    const closed: NexumSubagentEntry = { ...entry, updatedAt: closedAt, closedAt, activityState: "closed" }
    await options.store.update(entry.childSessionID, closed)
    await publishClosed(closed)
    return {
      parentSessionID: closed.parentSessionID,
      childSessionID: closed.childSessionID,
      status: "closed",
      closedAt,
      idempotent: false,
    }
  }

  async function closeChildren(
    parentSessionID: string,
    reason: NexumSubagentParentTerminalReason = "parent_completed",
  ): Promise<void> {
    if (reason !== "parent_completed") {
      closedParentReasons.set(parentSessionID, reason)
      parentAdmissionEpochs.set(parentSessionID, (parentAdmissionEpochs.get(parentSessionID) ?? 0) + 1)
      await queueForParent(parentSessionID, async () => undefined)
    }
    const children = await options.store.list(parentSessionID)
    await Promise.all(children.map((entry) => closeChildren(entry.childSessionID, reason)))
    await Promise.all(children.map(async (entry) => {
      const current = await options.store.get(entry.childSessionID)
      if (!current || current.closedAt) return
      if (!isNexumSubagentTerminalStatus(current.status)) {
        if (!parentCloseReasons.has(current.childSessionID)) parentCloseReasons.set(current.childSessionID, reason)
        void options.runner.cancel(current.childSessionID).then(() => undefined, () => undefined)
        const cancelled = await options.store.get(current.childSessionID)
        if (cancelled && !isNexumSubagentTerminalStatus(cancelled.status)) {
          await finalizeEntry(cancelled, cancelled.lastExecutionID ?? randomUUID(), "cancelled", reason, undefined, {})
        }
      }
      const terminal = await options.store.get(current.childSessionID)
      if (terminal && !terminal.closedAt && isNexumSubagentTerminalStatus(terminal.status)) {
        await closeSubagent({ parentSessionID, childSessionID: terminal.childSessionID }).then(() => undefined, () => undefined)
      }
      parentCloseReasons.delete(current.childSessionID)
    }))
    await refreshOrchestration(parentSessionID)
  }

  async function publishLifecycle(type: string, entry: NexumSubagentEntry, context: NexumExecutionContext): Promise<void> {
    await publishEvent({
      type,
      sessionID: entry.parentSessionID,
      runID: entry.lastRunID,
      requestId: context.requestId,
      traceId: context.traceId,
      workflowId: context.workflowId,
      data: {
        childSessionID: entry.childSessionID,
        parentSessionID: entry.parentSessionID,
        name: entry.name,
        mode: entry.mode,
        status: entry.status,
        depth: entry.depth,
        ...(entry.label ? { label: entry.label } : {}),
        ...(entry.taskID ? { taskID: entry.taskID } : {}),
        ...(entry.dispatchID ? { dispatchID: entry.dispatchID } : {}),
        ...(entry.acceptanceCriteria ? { acceptanceCriteria: [...entry.acceptanceCriteria] } : {}),
        ...(entry.taskPreview ? { taskPreview: entry.taskPreview } : {}),
        ...(entry.lastExecutionID ? { executionID: entry.lastExecutionID } : {}),
        ...(entry.failureCode ? { failureCode: entry.failureCode } : {}),
        ...(entry.result?.resultID ? { resultID: entry.result.resultID } : {}),
        ...(entry.requestId ?? context.requestId ? { requestId: entry.requestId ?? context.requestId } : {}),
        ...(entry.executionEpoch === undefined ? {} : { executionEpoch: entry.executionEpoch }),
        ...(entry.attempt === undefined ? {} : { attempt: entry.attempt }),
        ...(entry.missedAttempts === undefined ? {} : { missedAttempts: entry.missedAttempts }),
        ...(entry.lastEventAt ? { lastEventAt: entry.lastEventAt } : {}),
        ...(entry.activityState ? { activityState: entry.activityState } : {}),
        ...(entry.closedAt ? { closedAt: entry.closedAt } : {}),
        ...(entry.workspace ? { workspace: entry.workspace } : {}),
      },
    })
  }

  async function publishClosed(entry: NexumSubagentEntry): Promise<void> {
    await publishEvent({
      type: "subagent.closed",
      sessionID: entry.parentSessionID,
      requestId: entry.requestId,
      data: {
        childSessionID: entry.childSessionID,
        parentSessionID: entry.parentSessionID,
        name: entry.name,
        mode: entry.mode,
        status: "closed",
        depth: entry.depth,
        ...(entry.label ? { label: entry.label } : {}),
        ...(entry.taskPreview ? { taskPreview: entry.taskPreview } : {}),
        ...(entry.lastExecutionID ? { executionID: entry.lastExecutionID } : {}),
        ...(entry.failureCode ? { failureCode: entry.failureCode } : {}),
        ...(entry.result?.resultID ? { resultID: entry.result.resultID } : {}),
        ...(entry.executionEpoch === undefined ? {} : { executionEpoch: entry.executionEpoch }),
        ...(entry.attempt === undefined ? {} : { attempt: entry.attempt }),
        ...(entry.missedAttempts === undefined ? {} : { missedAttempts: entry.missedAttempts }),
        ...(entry.lastEventAt ? { lastEventAt: entry.lastEventAt } : {}),
        ...(entry.workspace ? { workspace: entry.workspace } : {}),
        activityState: "closed",
        closedAt: entry.closedAt,
      },
    })
  }

  async function relayPermission(request: PermissionRequestSnapshot): Promise<void> {
    const entry = await options.store.get(request.sessionID)
    if (!entry) return
    const pending = pendingPermissions.get(entry.childSessionID) ?? new Set<string>()
    pending.add(request.id)
    pendingPermissions.set(entry.childSessionID, pending)
    await publishEvent({
      type: "subagent.permission.requested",
      sessionID: entry.parentSessionID,
      data: {
        parentSessionID: entry.parentSessionID,
        childSessionID: entry.childSessionID,
        requestID: request.id,
        action: request.action,
        resource: request.resource,
        ...(request.reason ? { reason: request.reason } : {}),
        status: "pending",
        ...(entry.lastExecutionID ? { executionID: entry.lastExecutionID } : {}),
        name: entry.name,
        ...(entry.label ? { label: entry.label } : {}),
      },
    })
  }

  async function requireChild(parentSessionID: string, childSessionID: string): Promise<NexumSubagentEntry> {
    const entry = await options.store.get(childSessionID)
    if (!entry) throw subagentError("child_not_found", "子 Session 不存在", childSessionID)
    if (entry.parentSessionID !== parentSessionID) throw subagentError("parent_child_mismatch", "子 Session 不属于当前父 Session", childSessionID)
    return entry
  }

  async function finalizeEntry(
    entry: NexumSubagentEntry,
    executionID: string,
    status: Extract<NexumSubagentEntry["status"], "completed" | "failed" | "cancelled" | "inactive">,
    failureCode: string | undefined,
    baselineMessageCount: number | undefined,
    context: NexumExecutionContext,
  ): Promise<NexumSubagentEntry> {
    const current = await options.store.get(entry.childSessionID)
    if (!current) return entry
    if ((current.lastExecutionID && current.lastExecutionID !== executionID) || isNexumSubagentTerminalStatus(current.status)) return current
    const completedAt = new Date().toISOString()
    const result = await buildResult(current, executionID, status, failureCode, completedAt, baselineMessageCount)
    const workspace = status === "completed" || failureCode === "result_pending"
      ? markWorkspaceAwaitingReview(current.workspace)
      : await cleanupWorkspace(current)
    const settled: NexumSubagentEntry = {
      ...current,
      status,
      updatedAt: completedAt,
      completedAt,
      ...(failureCode ? { failureCode } : { failureCode: undefined }),
      result,
      ...(workspace ? { workspace } : {}),
      settlement: {
        notificationID: settlementNotificationID(result.resultID),
        status: "pending",
      },
    }
    pendingPermissions.delete(current.childSessionID)
    await options.store.update(current.childSessionID, settled)
    await publishLifecycle(`subagent.${status}`, settled, context)
    if (status === "completed") await publishReviewReady(settled, context)
    await deliverSettlement(settled).catch(() => undefined)
    await publishResultReady(settled, context)
    if (settled.mode === "one_shot") {
      await closeSubagent({ parentSessionID: settled.parentSessionID, childSessionID: settled.childSessionID }).catch(() => undefined)
      const closed = await options.store.get(settled.childSessionID)
      await refreshOrchestration(settled.parentSessionID)
      void scheduleQueuedChildren(settled.parentSessionID)
      resolveResultWaiters(closed?.result ?? result)
      return closed ?? settled
    }
    resolveResultWaiters(result)
    await refreshOrchestration(settled.parentSessionID)
    void scheduleQueuedChildren(settled.parentSessionID)
    return settled
  }

  async function buildResult(
    entry: NexumSubagentEntry,
    executionID: string,
    status: Extract<NexumSubagentEntry["status"], "completed" | "failed" | "cancelled" | "inactive">,
    failureCode: string | undefined,
    completedAt: string,
    baselineMessageCount: number | undefined,
  ): Promise<NexumSubagentResult> {
    const messages = await options.messageStore.load(entry.childSessionID).catch(() => [] as readonly { readonly role: string; readonly content?: string }[])
    const runMessages = baselineMessageCount === undefined ? messages : messages.slice(baselineMessageCount)
    const summary = [...runMessages].reverse().find((message) => message.role === "assistant" && typeof message.content === "string" && message.content.trim())?.content?.trim()
    const resultID = `${entry.childSessionID}:${executionID}`
    return {
      resultID,
      parentSessionID: entry.parentSessionID,
      childSessionID: entry.childSessionID,
      executionID,
      ...(entry.taskID ? { taskID: entry.taskID } : {}),
      ...(entry.dispatchID ? { dispatchID: entry.dispatchID } : {}),
      status,
      ...(summary ? { summary: summary.slice(0, MAX_SUBAGENT_RESULT_LENGTH) } : {}),
      ...(summary ? {
        evidence: [{ evidenceID: `${resultID}:summary`, kind: "summary" as const, reference: resultID, accepted: true }],
      } : {}),
      acceptance: {
        accepted: Boolean(summary),
        criteria: entry.acceptanceCriteria ?? [],
        verifier: "runtime",
      },
      ...(failureCode ? { failureCode } : {}),
      ...(entry.executionEpoch === undefined ? {} : { executionEpoch: entry.executionEpoch }),
      completedAt,
      version: 1,
    }
  }

  async function publishResultReady(entry: NexumSubagentEntry, context: NexumExecutionContext): Promise<void> {
    if (!entry.result) return
    await publishEvent({
      type: "subagent.result.ready",
      sessionID: entry.parentSessionID,
      requestId: context.requestId,
      traceId: context.traceId,
      workflowId: context.workflowId,
      data: {
        parentSessionID: entry.parentSessionID,
        childSessionID: entry.childSessionID,
        executionID: entry.result.executionID,
        resultID: entry.result.resultID,
        status: entry.result.status,
        ...(entry.settlement?.notificationID ? { notificationID: entry.settlement.notificationID } : {}),
      },
    })
  }

  async function deliverSettlement(entry: NexumSubagentEntry): Promise<void> {
    if (!entry.result) return
    const parent = await options.runner.sessions.get(entry.parentSessionID)
    if (!parent || parent.status === "cancelled" || closedParentReasons.has(entry.parentSessionID)) return
    const continuation = await queueForParent(entry.parentSessionID, async () => {
      const current = await options.store.get(entry.childSessionID)
      if (!current?.result) return undefined
      const parent = await options.runner.sessions.get(current.parentSessionID)
      if (!parent || parent.status === "cancelled" || closedParentReasons.has(current.parentSessionID)) return undefined
      // A settlement is a new parent-session message. Keep it pending while the
      // parent is still consuming the current tool batch; otherwise it can be
      // inserted between the assistant tool-call message and its tool results.
      // The parent drain flushes these pending settlements after the run reaches
      // a safe boundary.
      if (parent.status === "running") {
        await options.store.update(current.childSessionID, {
          ...current,
          updatedAt: new Date().toISOString(),
          settlement: {
            notificationID: current.settlement?.notificationID ?? settlementNotificationID(current.result.resultID),
            status: current.settlement?.status ?? "pending",
            ...(current.settlement?.deliveredAt ? { deliveredAt: current.settlement.deliveredAt } : {}),
            ...(current.settlement?.continuationID ? { continuationID: current.settlement.continuationID } : {}),
            continuationStatus: "pending",
          },
        })
        if (options.runner.continue) scheduleSettlementDrain(current.parentSessionID)
        return undefined
      }
      if (current.settlement?.status === "delivered") {
        if (current.settlement.continuationStatus === "blocked" || current.settlement.continuationStatus === "started") return undefined
        if (parent.status === "failed" && parent.goalMode !== true) {
          await options.store.update(current.childSessionID, {
            ...current,
            updatedAt: new Date().toISOString(),
            settlement: { ...current.settlement, continuationStatus: "blocked" },
          })
          return undefined
        }
        return startSettlementContinuation(current)
      }
      const notificationID = current.settlement?.notificationID ?? settlementNotificationID(current.result.resultID)
      const entries = await options.store.list(current.parentSessionID)
      const message: ModelMessage = {
        role: "user",
        source: "runtime",
        sourceID: parentSettlementProjectionID(current.parentSessionID),
        content: settlementMessage(current, entries),
      }
      await appendSettlementMessage(current.parentSessionID, message)
      const deliveredAt = new Date().toISOString()
      const delivered: NexumSubagentEntry = {
        ...current,
        updatedAt: deliveredAt,
        settlement: {
          notificationID,
          status: "delivered",
          deliveredAt,
          continuationID: settlementContinuationID(current.result.resultID),
          continuationStatus: parent.status === "failed" && parent.goalMode !== true ? "blocked" : "pending",
        },
      }
      await options.store.update(current.childSessionID, delivered)
      if (parent.status !== "failed" || parent.goalMode === true) {
        return startSettlementContinuation(delivered)
      }
      return undefined
    })
    if (continuation) await queueSettlementContinuation(continuation.parentSessionID, () => runSettlementContinuation(continuation))
  }

  function createSettlementDrain(parentSessionID: string): Promise<void> {
    return (async () => {
      while (true) {
        const parent = await options.runner.sessions.get(parentSessionID)
        if (!parent || parent.status === "cancelled") return
        if (parent.status === "running") {
          await wait(10)
          continue
        }
        const pending = (await options.store.list(parentSessionID)).filter((entry) =>
          entry.result && (entry.settlement?.status !== "delivered" || entry.settlement.continuationStatus === "pending"),
        )
        if (pending.length === 0) return
        const next = pending[0]
        if (!next) {
          await wait(100)
          continue
        }
        await deliverSettlement(next)
        const settled = await options.store.get(next.childSessionID)
        const refreshedParent = await options.runner.sessions.get(parentSessionID)
        if (refreshedParent?.status === "running") continue
        if (settled?.settlement?.continuationStatus !== "completed") return
      }
    })()
  }

  function scheduleSettlementDrain(parentSessionID: string): void {
    if (settlementDrains.has(parentSessionID)) return
    const drain = createSettlementDrain(parentSessionID)
    settlementDrains.set(parentSessionID, drain)
    void drain.finally(() => {
      if (settlementDrains.get(parentSessionID) === drain) settlementDrains.delete(parentSessionID)
    }).catch(() => undefined)
  }

  async function startSettlementContinuation(entry: NexumSubagentEntry): Promise<NexumSubagentEntry | undefined> {
    if (!entry.result || !options.runner.continue || entry.settlement?.continuationStatus === "completed") return
    const parent = await options.runner.sessions.get(entry.parentSessionID)
    if (!parent || parent.status === "running" || (parent.status === "failed" && parent.goalMode !== true) || parent.status === "cancelled" || closedParentReasons.has(entry.parentSessionID)) return
    const continuationID = entry.settlement?.continuationID ?? settlementContinuationID(entry.result.resultID)
    const startedAt = new Date().toISOString()
    const started: NexumSubagentEntry = {
      ...entry,
      updatedAt: startedAt,
      settlement: {
        notificationID: entry.settlement?.notificationID ?? settlementNotificationID(entry.result.resultID),
        status: "delivered",
        ...(entry.settlement?.deliveredAt ? { deliveredAt: entry.settlement.deliveredAt } : {}),
        continuationID,
        continuationStatus: "started",
      },
    }
    await options.store.update(entry.childSessionID, started)
    return started
  }

  async function runSettlementContinuation(started: NexumSubagentEntry): Promise<void> {
    if (!started.result || !options.runner.continue || started.settlement?.continuationStatus !== "started") return
    settlementContinuationDepth.set(started.parentSessionID, (settlementContinuationDepth.get(started.parentSessionID) ?? 0) + 1)
    try {
      const settlementProjection = (await options.messageStore.load(started.parentSessionID)).find(
        (message) => message.role === "user" && message.sourceID === parentSettlementProjectionID(started.parentSessionID),
      )
      const resumed = await options.runner.continue(started.parentSessionID, {
        executionID: started.settlement.continuationID,
        ...(settlementProjection?.content ? { continuationHint: settlementProjection.content } : {}),
      })
      if (resumed.status === "failed") throw new Error("父 Session 恢复后仍处于 failed")
      const completedAt = new Date().toISOString()
      await queueForParent(started.parentSessionID, async () => {
        const current = await options.store.get(started.childSessionID)
        if (!current?.settlement || current.settlement.continuationStatus === "blocked" || current.settlement.continuationStatus === "completed") return
        const parent = await options.runner.sessions.get(started.parentSessionID)
        await options.store.update(started.childSessionID, {
          ...current,
          updatedAt: completedAt,
          settlement: {
            ...current.settlement,
            continuationStatus: !parent || parent.status === "cancelled" || (parent.status === "failed" && parent.goalMode !== true) ? "blocked" : "completed",
          },
        })
      })
    } catch (error) {
      if (error instanceof NexumSessionError && error.code === "session_busy") {
        setTimeout(() => {
          void (async () => {
            const current = await options.store.get(started.childSessionID)
            if (current?.settlement?.continuationStatus !== "started") return
            await queueSettlementContinuation(started.parentSessionID, () => runSettlementContinuation(current))
          })().catch(() => undefined)
        }, SETTLEMENT_CONTINUATION_RETRY_DELAY_MS)
        return
      }
      await queueForParent(started.parentSessionID, async () => {
        const current = await options.store.get(started.childSessionID)
        if (!current?.settlement || current.settlement.continuationStatus !== "started") return
        const parent = await options.runner.sessions.get(started.parentSessionID)
        await options.store.update(started.childSessionID, {
          ...current,
          updatedAt: new Date().toISOString(),
          settlement: {
            ...current.settlement,
            continuationStatus: !parent || parent.status === "cancelled" || (parent.status === "failed" && parent.goalMode !== true) ? "blocked" : "pending",
          },
        })
      })
      scheduleSettlementContinuationRetry(started.parentSessionID, started.childSessionID)
    }
    finally {
      const depth = settlementContinuationDepth.get(started.parentSessionID) ?? 1
      if (depth <= 1) settlementContinuationDepth.delete(started.parentSessionID)
      else settlementContinuationDepth.set(started.parentSessionID, depth - 1)
    }
  }

  function scheduleSettlementContinuationRetry(parentSessionID: string, childSessionID: string): void {
    setTimeout(() => {
      void queueSettlementContinuation(parentSessionID, async () => {
        const current = await options.store.get(childSessionID)
        if (!current?.result || current.settlement?.continuationStatus !== "pending") return
        const parent = await options.runner.sessions.get(parentSessionID)
        if (!parent || parent.status === "cancelled" || parent.goalMode !== true || closedParentReasons.has(parentSessionID)) return
        if (parent.status === "running") {
          scheduleSettlementDrain(parentSessionID)
          return
        }
        const retry = await startSettlementContinuation(current)
        if (retry) await runSettlementContinuation(retry)
      }).catch(() => undefined)
    }, SETTLEMENT_CONTINUATION_RETRY_DELAY_MS)
  }

  async function flushSettlements(parentSessionID: string, dispatchID?: string): Promise<boolean> {
    const parent = await options.runner.sessions.get(parentSessionID)
    if (!parent || parent.status === "running" || parent.status === "cancelled") return false
    const matching = (await options.store.list(parentSessionID)).filter((entry) => {
      if (dispatchID && entry.dispatchID !== dispatchID && entry.result?.dispatchID !== dispatchID) return false
      return Boolean(entry.result)
    })
    const before = matching.filter((entry) => entry.settlement?.status !== "delivered" || entry.settlement.continuationStatus === "pending")
    if (before.length === 0) {
      return matching.some((entry) => ["started", "completed", "blocked"].includes(entry.settlement?.continuationStatus ?? ""))
    }
    scheduleSettlementDrain(parentSessionID)
    if (!settlementContinuationDepth.has(parentSessionID)) await settlementDrains.get(parentSessionID)
    const entries = await options.store.list(parentSessionID)
    return before.some((entry) => {
      const current = entries.find((candidate) => candidate.childSessionID === entry.childSessionID)
      return ["started", "completed", "blocked"].includes(current?.settlement?.continuationStatus ?? "")
    })
  }

  async function appendSettlementMessage(parentSessionID: string, message: ModelMessage): Promise<void> {
    const sourceID = "sourceID" in message ? message.sourceID : undefined
    if (sourceID) {
      const current = await options.messageStore.load(parentSessionID)
      if (current.some((item) => "sourceID" in item && item.sourceID === sourceID && JSON.stringify(item) === JSON.stringify(message))) return
    }
    if (options.messageStore.upsert) {
      await options.messageStore.upsert(parentSessionID, message)
      return
    }
    if (options.messageStore.append) {
      const current = await options.messageStore.load(parentSessionID)
      if (sourceID && [...current].some((item) => "sourceID" in item && item.sourceID === sourceID)) {
        await options.messageStore.save(parentSessionID, current.map((item) =>
          "sourceID" in item && item.sourceID === sourceID ? message : item,
        ))
        return
      }
      await options.messageStore.append(parentSessionID, message)
      return
    }
    const current = await options.messageStore.load(parentSessionID)
    if (!sourceID) {
      await options.messageStore.save(parentSessionID, [...current, message])
      return
    }
    const index = current.findIndex((item) => "sourceID" in item && item.sourceID === sourceID)
    await options.messageStore.save(parentSessionID, index < 0
      ? [...current, message]
      : current.map((item, currentIndex) => currentIndex === index ? message : item))
  }

  async function cleanupWorkspace(entry: NexumSubagentEntry): Promise<NexumSubagentWorkspace | undefined> {
    if (!entry.workspace || entry.workspace.cleanupStatus === "cleaned") return entry.workspace
    const workspace = await workspaceManager.cleanup(entry.workspace)
    const current = await options.store.get(entry.childSessionID)
    if (current && current.workspace?.workspaceID === workspace.workspaceID && current.workspace.cleanupStatus !== workspace.cleanupStatus) {
      await options.store.update(entry.childSessionID, { ...current, workspace, updatedAt: new Date().toISOString() })
    }
    return workspace
  }

  async function integrateWorkspace(input: NexumSubagentWorkspaceControlInput): Promise<NexumSubagentEntry> {
    const entry = await requireChild(input.parentSessionID, input.childSessionID)
    if (!entry.workspace) throw subagentError("invalid_transition", "子代理没有可集成的 workspace", input.childSessionID)
    if (!isNexumSubagentTerminalStatus(entry.status)) throw subagentError("invalid_transition", "子代理尚未完成，不能集成 workspace", input.childSessionID)
    if (entry.workspace.lifecycleStatus === "integrated") return entry
    if (entry.workspace.cleanupStatus === "cleaned") throw subagentError("invalid_transition", "workspace 已清理，不能再次集成", input.childSessionID)
    if (!workspaceManager.integrate) throw subagentError("invalid_transition", "workspace provider 不支持集成", input.childSessionID)
    const result = await workspaceManager.integrate(entry.workspace)
    const conflicted = result.cleanupStatus === "failed"
    const workspace = {
      ...result,
      lifecycleStatus: conflicted ? "conflicted" as const : "integrated" as const,
    }
    const updated: NexumSubagentEntry = { ...entry, workspace, updatedAt: new Date().toISOString() }
    await options.store.update(entry.childSessionID, updated)
    await publishWorkspaceEvent(conflicted ? "subagent.workspace.integration.conflicted" : "subagent.workspace.integration.completed", updated, input)
    return updated
  }

  async function requestWorkspaceCleanup(input: NexumSubagentWorkspaceControlInput): Promise<NexumSubagentEntry> {
    const entry = await requireChild(input.parentSessionID, input.childSessionID)
    if (!entry.workspace) throw subagentError("invalid_transition", "子代理没有可清理的 workspace", input.childSessionID)
    if (!isNexumSubagentTerminalStatus(entry.status)) throw subagentError("invalid_transition", "子代理尚未结束，不能清理 workspace", input.childSessionID)
    if (entry.workspace.cleanupStatus === "cleaned") return entry
    const workspace = await cleanupWorkspace(entry)
    if (!workspace) return entry
    const updated: NexumSubagentEntry = {
      ...entry,
      workspace: {
        ...workspace,
        lifecycleStatus: workspace.cleanupStatus === "cleaned" ? "cleaned" : "failed",
      },
      updatedAt: new Date().toISOString(),
    }
    await options.store.update(entry.childSessionID, updated)
    await publishWorkspaceEvent(workspace.cleanupStatus === "cleaned" ? "subagent.workspace.cleanup.completed" : "subagent.workspace.cleanup.failed", updated, input)
    return updated
  }

  async function publishWorkspaceEvent(
    type: string,
    entry: NexumSubagentEntry,
    context: NexumExecutionContext,
  ): Promise<void> {
    if (!entry.workspace) return
    await publishEvent({
      type,
      sessionID: entry.parentSessionID,
      requestId: context.requestId,
      traceId: context.traceId,
      workflowId: context.workflowId,
      data: {
        parentSessionID: entry.parentSessionID,
        childSessionID: entry.childSessionID,
        workspaceID: entry.workspace.workspaceID,
        workspaceStatus: entry.workspace.lifecycleStatus,
        cleanupStatus: entry.workspace.cleanupStatus,
        ...(entry.workspace.branch ? { branch: entry.workspace.branch } : {}),
        ...(entry.workspace.baselineRevision ? { baselineRevision: entry.workspace.baselineRevision } : {}),
        ...(entry.workspace.cleanupFailureCode ? { failureCode: entry.workspace.cleanupFailureCode } : {}),
      },
    })
  }

  function markWorkspaceAwaitingReview(workspace: NexumSubagentWorkspace | undefined): NexumSubagentWorkspace | undefined {
    if (!workspace) return undefined
    return { ...workspace, lifecycleStatus: "awaiting_review" }
  }

  async function publishReviewReady(entry: NexumSubagentEntry, context: NexumExecutionContext): Promise<void> {
    if (!entry.result || !entry.workspace) return
    await publishEvent({
      type: "subagent.review.ready",
      sessionID: entry.parentSessionID,
      requestId: context.requestId,
      traceId: context.traceId,
      workflowId: context.workflowId,
      data: {
        parentSessionID: entry.parentSessionID,
        childSessionID: entry.childSessionID,
        executionID: entry.result.executionID,
        resultID: entry.result.resultID,
        workspaceID: entry.workspace.workspaceID,
        workspaceStatus: entry.workspace.lifecycleStatus,
      },
    })
  }

  async function assertParentAdmission(parentSessionID: string, admissionEpoch: number, signal?: AbortSignal): Promise<void> {
    throwIfAborted(signal)
    const parent = await options.runner.sessions.get(parentSessionID)
    if (
      !parent ||
      parent.status === "cancelled" ||
      parent.status === "failed" ||
      closedParentReasons.has(parentSessionID) ||
      (parentAdmissionEpochs.get(parentSessionID) ?? 0) !== admissionEpoch
    ) {
      throw subagentError("parent_terminal", "父 Session 已进入终态，不能启动子代理")
    }
  }

  async function discardChild(childSessionID: string): Promise<void> {
    await options.runner.cancel(childSessionID).then(() => undefined, () => undefined)
    if (options.runner.close) await options.runner.close(childSessionID).then(() => undefined, () => undefined)
  }

  async function nextSequence(sessionID: string): Promise<number> {
    let next = 0
    const previous = sequenceAdmissions.get(sessionID) ?? Promise.resolve()
    const current = previous.then(async () => {
      const last = sequences.get(sessionID) ?? await options.events.lastSequence?.(sessionID) ?? 0
      next = last + 1
      sequences.set(sessionID, next)
    })
    sequenceAdmissions.set(sessionID, current.then(() => undefined, () => undefined))
    await current
    return next
  }

  function waitForResult(childSessionID: string, signal?: AbortSignal, onActivity?: () => void): Promise<NexumSubagentResult> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(subagentError("result_pending", "等待子代理结果已取消", childSessionID))
        return
      }
      const waiters = resultWaiters.get(childSessionID) ?? new Set()
      let active = true
      let remove = () => undefined
      let activityTimer: ReturnType<typeof setInterval> | undefined
      let polling = false
      let lastEventAt: string | undefined
      const resolveWaiter = (result: NexumSubagentResult) => {
        if (!active) return
        active = false
        remove()
        resolve(result)
      }
      const rejectWaiter = (error: unknown) => {
        if (!active) return
        active = false
        remove()
        reject(error)
      }
      const waiter = { resolve: resolveWaiter, reject: rejectWaiter }
      waiters.add(waiter)
      resultWaiters.set(childSessionID, waiters)
      const abort = () => rejectWaiter(subagentError("result_pending", "等待子代理结果已取消", childSessionID))
      remove = () => {
        waiters.delete(waiter)
        if (waiters.size === 0) resultWaiters.delete(childSessionID)
        signal?.removeEventListener("abort", abort)
        if (activityTimer) clearInterval(activityTimer)
      }
      signal?.addEventListener("abort", abort, { once: true })
      if (signal?.aborted) abort()
      const observeActivity = async () => {
        if (!active || polling) return
        polling = true
        try {
          const entry = await options.store.get(childSessionID)
          if (!entry) return
          if (entry.result) {
            resolveWaiter(entry.result)
            return
          }
          if (lastEventAt === undefined) {
            lastEventAt = entry.lastEventAt
            return
          }
          if (entry.activityState === "waiting_permission" || entry.lastEventAt !== lastEventAt) {
            lastEventAt = entry.lastEventAt
            onActivity?.()
          }
        } catch (error) {
          rejectWaiter(error)
        } finally {
          polling = false
        }
      }
      void observeActivity()
      if (onActivity && active) activityTimer = setInterval(() => void observeActivity(), responseWindowMs)
    })
  }

  async function isOrchestrating(parentSessionID: string, ignoredContinuationID?: string): Promise<boolean> {
    const entries = await options.store.list(parentSessionID)
    const pending = entries.some((entry) =>
      entry.status === "starting" ||
      entry.status === "running" ||
      (Boolean(options.runner.continue) && entry.result !== undefined && !(ignoredContinuationID && entry.settlement?.continuationID === ignoredContinuationID) && (
        entry.settlement?.status !== "delivered" ||
        entry.settlement.continuationStatus === "pending" ||
        entry.settlement.continuationStatus === "started"
      )),
    )
    if (pending) orchestratingParents.add(parentSessionID)
    return pending
  }

  async function waitForChildren(parentSessionID: string): Promise<void> {
    while ((await options.store.list(parentSessionID)).some((entry) =>
      entry.status === "starting" || entry.status === "running" || (entry.result !== undefined && entry.settlement?.status !== "delivered"),
    )) {
      await new Promise<void>((resolve) => setTimeout(resolve, 250))
    }
    orchestratingParents.delete(parentSessionID)
  }

  async function refreshOrchestration(parentSessionID: string): Promise<void> {
    const active = (await options.store.list(parentSessionID)).some(
      (entry) => entry.status === "starting" || entry.status === "running",
    )
    const parent = await options.runner.sessions.get(parentSessionID)
    if (active || parent?.status === "running") {
      orchestratingParents.add(parentSessionID)
      return
    }
    orchestratingParents.delete(parentSessionID)
  }

  async function scheduleQueuedChildren(parentSessionID: string): Promise<void> {
    await queueForParent(parentSessionID, async () => {
      const parent = await options.runner.sessions.get(parentSessionID)
      if (!parent || parent.status === "cancelled" || parent.status === "failed" || closedParentReasons.has(parentSessionID)) return
      const entries = await options.store.list(parentSessionID)
      const activeCount = entries.filter((entry) =>
        (entry.status === "starting" || entry.status === "running") && entry.activityState !== "queued",
      ).length
      const available = Math.max(0, maxConcurrentChildren - activeCount)
      const queued = entries.filter((entry) => entry.status === "starting" && entry.activityState === "queued").slice(0, available)
      if (queued.length === 0) return
      const updatedAt = new Date().toISOString()
      await Promise.all(queued.map(async (entry) => {
        const current = await options.store.get(entry.childSessionID)
        if (!current || current.status !== "starting" || current.activityState !== "queued" || !current.taskText) return
        const started = { ...current, activityState: "active" as const, updatedAt }
        await options.store.update(current.childSessionID, started)
        const input: NexumSubagentStartInput = {
          parentSessionID,
          name: started.name,
          text: current.taskText,
          ...(started.label ? { label: started.label } : {}),
          ...(started.taskID ? { taskID: started.taskID } : {}),
          ...(started.dispatchID ? { dispatchID: started.dispatchID } : {}),
          ...(started.executionEpoch !== undefined ? { executionEpoch: started.executionEpoch } : {}),
          ...(started.acceptanceCriteria ? { acceptanceCriteria: started.acceptanceCriteria } : {}),
          mode: started.mode,
          ...(started.idempotencyKey ? { idempotencyKey: started.idempotencyKey } : {}),
        }
        void runChild({
          entry: started,
          input,
          executionID: started.lastExecutionID ?? randomUUID(),
          text: current.taskText,
        })
      }))
    })
  }

  function resolveResultWaiters(result: NexumSubagentResult): void {
    const waiters = resultWaiters.get(result.childSessionID)
    if (!waiters) return
    resultWaiters.delete(result.childSessionID)
    waiters.forEach((waiter) => waiter.resolve(result))
  }

  return {
    spawn: (input) => activate(input, "spawn"),
    fork: (input) => activate(input, "fork"),
    prompt,
    beginRun: (parentSessionID) => {
      parentAdmissionEpochs.set(parentSessionID, (parentAdmissionEpochs.get(parentSessionID) ?? 0) + 1)
      closedParentReasons.delete(parentSessionID)
      orchestratingParents.delete(parentSessionID)
    },
    list: (parentSessionID) => options.store.list(parentSessionID),
    isOrchestrating,
    waitForChildren,
    get: (childSessionID) => options.store.get(childSessionID),
    async cancel(childSessionID) {
      const entry = await options.store.get(childSessionID)
      if (!entry) throw subagentError("child_not_found", "子 Session 不存在", childSessionID)
      if (isNexumSubagentTerminalStatus(entry.status)) return entry
      void options.runner.cancel(childSessionID).then(() => undefined, () => undefined)
      return await finalizeEntry(entry, entry.lastExecutionID ?? randomUUID(), "cancelled", "cancelled", undefined, {})
    },
    close: closeSubagent,
    integrateWorkspace,
    cleanupWorkspace: requestWorkspaceCleanup,
    closeChildren,
    flushSettlements,
    async collect(input) {
      const entry = await requireChild(input.parentSessionID, input.childSessionID)
      if (entry.result) {
        if (entry.mode === "one_shot") await closeSubagent({ parentSessionID: input.parentSessionID, childSessionID: input.childSessionID })
        return entry.result
      }
      if (input.wait && (entry.status === "starting" || entry.status === "running")) {
        return waitForResult(entry.childSessionID, input.signal, input.onActivity)
      }
      throw subagentError("result_pending", "子代理最终结果尚未就绪", input.childSessionID)
    },
    async listPermissions(input) {
      const entry = await requireChild(input.parentSessionID, input.childSessionID)
      if (!options.permissions) return []
      return (await options.permissions.list(entry.childSessionID)).map((request): NexumSubagentPermissionRequest => ({
        ...request,
        parentSessionID: entry.parentSessionID,
        childSessionID: entry.childSessionID,
        status: "pending",
      }))
    },
    async replyPermission(input) {
      const entry = await requireChild(input.parentSessionID, input.childSessionID)
      if (!options.permissions) throw subagentError("invalid_transition", "子代理权限 Broker 尚未配置", entry.childSessionID)
      const decision = await options.permissions.reply({
        sessionID: entry.childSessionID,
        requestID: input.requestID,
        decision: input.decision,
      })
      const pending = pendingPermissions.get(entry.childSessionID)
      pending?.delete(input.requestID)
      if (pending?.size === 0) pendingPermissions.delete(entry.childSessionID)
      await publishEvent({
        type: "subagent.permission.resolved",
        sessionID: entry.parentSessionID,
        data: {
          parentSessionID: entry.parentSessionID,
          childSessionID: entry.childSessionID,
          requestID: input.requestID,
          decision,
          status: decision === "deny" ? "denied" : "approved",
        },
      })
      return decision
    },
    recover,
  }

  function toReceipt(entry: NexumSubagentEntry, idempotent: boolean): NexumSubagentActivationReceipt {
    return {
      parentSessionID: entry.parentSessionID,
      childSessionID: entry.childSessionID,
      name: entry.name,
      mode: entry.mode,
      status: "started",
      executionID: entry.lastExecutionID ?? randomUUID(),
      idempotent,
    }
  }
}

function requirePrompt(text: string): string {
  const normalized = text.trim()
  if (!normalized || normalized.length > MAX_SUBAGENT_PROMPT_LENGTH) throw subagentError("invalid_prompt", "子代理任务不能为空或超过长度上限")
  return normalized
}

function requireName(name: string): string {
  const normalized = name.trim()
  if (!normalized) throw subagentError("invalid_prompt", "子代理名称不能为空")
  return normalized
}

function hashRequest(input: Record<string, unknown>): string {
  return `sha256:${createHash("sha256").update(JSON.stringify(input)).digest("hex")}`
}

function toContext(input: NexumSubagentStartInput): NexumExecutionContext {
  return {
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(input.traceId ? { traceId: input.traceId } : {}),
    ...(input.workflowId ? { workflowId: input.workflowId } : {}),
  }
}

function settlementNotificationID(resultID: string): string {
  return `runtime:subagent-settlement:${resultID}`
}

function settlementContinuationID(resultID: string): string {
  return `runtime:subagent-continuation:${resultID}`
}

function parentSettlementProjectionID(parentSessionID: string): string {
  return `runtime:subagent-settlement:${parentSessionID}`
}

function settlementMessage(current: NexumSubagentEntry, entries: readonly NexumSubagentEntry[]): string {
  const allEntries = entries.some((entry) => entry.childSessionID === current.childSessionID) ? entries : [...entries, current]
  const results = allEntries.filter((entry) => entry.result)
  const completed = results.filter((entry) => entry.result?.status === "completed").length
  const failed = results.filter((entry) => entry.result?.status === "failed").length
  const cancelled = results.filter((entry) => entry.result?.status === "cancelled" || entry.result?.status === "inactive").length
  const active = allEntries.filter((entry) => entry.status === "starting" || entry.status === "running").length
  const references = results
    .slice()
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
    .slice(0, MAX_PARENT_SETTLEMENT_REFERENCES)
    .map((entry) => `${entry.name}:${entry.result!.status}:${entry.result!.resultID}${entry.result!.failureCode ? `:${entry.result!.failureCode}` : ""}`)
  const header = `子代理结算进度：已结算 ${results.length}，完成 ${completed}，失败 ${failed}，取消/停止 ${cancelled}，进行中 ${active}。`
  const referenceLine = references.length > 0 ? `\n最近结果引用：${references.join("；")}` : ""
  const footer = "\n完整结果保留在子 Session；如需详情请按 resultID 调用 subagent_collect。"
  return `${header}${referenceLine}${footer}`.slice(0, MAX_PARENT_SETTLEMENT_LENGTH)
}

function normalizeLimit(value: number | undefined, fallback: number): number {
  return value === undefined ? fallback : Math.max(1, Math.floor(value))
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

function subagentError(code: NexumSubagentErrorCode, message: string, childSessionID?: string): NexumSubagentError {
  return new NexumSubagentError(code, message, childSessionID)
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException("子代理激活已取消", "AbortError")
}

function createDefaultWorkspaceManager(): NexumSubagentWorkspaceManager {
  return {
    async create(input) {
      return {
        workspaceID: input.childSessionID,
        path: join(input.parentDirectory, ".nexum", "workspaces", input.childSessionID),
        reference: "directory",
        cleanupStatus: "active",
      }
    },
    async cleanup(workspace) {
      if (workspace.cleanupStatus === "cleaned") return workspace
      return {
        ...workspace,
        cleanupStatus: "cleaned",
        cleanedAt: new Date().toISOString(),
      }
    },
  }
}

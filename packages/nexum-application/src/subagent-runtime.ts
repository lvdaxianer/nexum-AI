/** Nexum Application 对 Core 子代理协调器的组合适配。 */

import {
  createNexumSubagentCoordinator,
  NexumRunError,
  NexumSessionError,
  type EventSink,
  type MessageStore,
  type NexumCodingLoop,
  type NexumPermissionBroker,
  type NexumSessionService,
  type NexumSubagentCoordinator,
  type NexumSubagentCompletionGate,
  type NexumSubagentStore,
  type NexumSubagentWorkspaceManager,
} from "@nexum/core"

/** Application 层创建子代理 Runtime 所需的持久化、事件和 Loop 端口。 */
export interface NexumSubagentRuntimeOptions {
  readonly store: NexumSubagentStore
  readonly sessions: NexumSessionService
  readonly messageStore: MessageStore
  readonly events: EventSink
  readonly codingLoop: () => NexumCodingLoop
  readonly permission?: Pick<NexumPermissionBroker, "list" | "reply" | "observe">
  readonly maxDepth?: number
  readonly maxConcurrentChildren?: number
  readonly maxRecoveryAttempts?: number
  readonly responseWindowMs?: number
  readonly maxMissedAttempts?: number
  readonly forkSession?: (sourceSessionID: string, targetSessionID: string) => Promise<void>
  readonly workspaceManager?: NexumSubagentWorkspaceManager
  readonly completionGate?: NexumSubagentCompletionGate
}

/** 组合 Core coordinator，并把实际模型执行延迟到 Coding Loop 完成创建后。 */
export function createNexumSubagentRuntime(options: NexumSubagentRuntimeOptions): NexumSubagentCoordinator {
  return createNexumSubagentCoordinator({
    store: options.store,
    messageStore: options.messageStore,
    events: options.events,
    maxDepth: options.maxDepth,
    maxConcurrentChildren: options.maxConcurrentChildren,
    maxRecoveryAttempts: options.maxRecoveryAttempts,
    responseWindowMs: options.responseWindowMs,
    maxMissedAttempts: options.maxMissedAttempts,
    ...(options.permission ? { permissions: options.permission } : {}),
    ...(options.forkSession ? { forkSession: options.forkSession } : {}),
    ...(options.workspaceManager ? { workspaceManager: options.workspaceManager } : {}),
    completionGate: options.completionGate ?? (async ({ entry, result }) => {
      const child = await options.sessions.get(entry.childSessionID)
      if (child?.goalMode !== true) return { accepted: true }
      if (child?.status !== "completed") return { accepted: false, failureCode: "child_not_terminal" }
      if (!result.evidence?.some((evidence) => evidence.accepted)) return { accepted: false, failureCode: "evidence_missing" }
      if (!result.acceptance?.accepted) return { accepted: false, failureCode: "acceptance_pending" }
      return {
        accepted: Boolean(result.summary),
        ...(result.summary ? {} : { failureCode: "result_pending" }),
      }
    }),
    runner: {
      sessions: options.sessions,
      run: (input) => options.codingLoop().run({ ...input, goalSupervisor: false }),
      cancel: (sessionID) => options.codingLoop().cancel(sessionID),
      close: (sessionID) => options.codingLoop().cancel(sessionID),
      canContinue: async (sessionID) => {
        const canContinue = options.codingLoop().canContinue
        return canContinue ? canContinue(sessionID) : false
      },
      continue: async (sessionID, context) => {
        const codingLoop = options.codingLoop()
        if (codingLoop.continueStart) {
          const started = await codingLoop.continueStart(sessionID, { ...context, goalSupervisor: false })
          if (started.accepted) return started.promise
          if (started.reason === "not_continuable") throw new NexumRunError("not_continuable", "子代理没有可继续的历史", sessionID)
          throw new NexumSessionError("session_busy", "Session 当前正在运行", sessionID)
        }
        if (!codingLoop.continue) throw new NexumRunError("not_continuable", "子代理没有可继续的历史", sessionID)
        return codingLoop.continue(sessionID)
      },
    },
  })
}

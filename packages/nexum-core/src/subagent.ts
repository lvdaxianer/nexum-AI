/**
 * Nexum Core 的本地子代理领域契约与生命周期辅助函数。
 *
 * 该模块只描述可持久化的安全状态和执行端口，不依赖 Protocol、Server 或 UI。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-06
 */

import type { NexumExecutionContext, NexumSessionService, SessionRecord } from "./index.js"
import type { NexumPermissionDecision, NexumPermissionRequest } from "./permission.js"
import type { NexumWorkspaceStatus } from "./workspace-lifecycle.js"

/** 本期支持的本地子代理模式。 */
export const NEXUM_SUBAGENT_MODES = ["continuable", "one_shot"] as const

/** 本地子代理模式。 */
export type NexumSubagentMode = (typeof NEXUM_SUBAGENT_MODES)[number]

/** 子代理生命周期状态。 */
export const NEXUM_SUBAGENT_STATUSES = [
  "starting",
  "running",
  "completed",
  "failed",
  "cancelled",
  "inactive",
] as const

/** 子代理生命周期状态。 */
export type NexumSubagentStatus = (typeof NEXUM_SUBAGENT_STATUSES)[number]

/** 父 Session 终态导致子代理收敛时使用的稳定原因。 */
export type NexumSubagentParentTerminalReason =
  | "parent_completed"
  | "parent_cancelled"
  | "parent_timeout"
  | "parent_failed"

/** 子代理结算通知的持久化投递状态。 */
export type NexumSubagentSettlementStatus = "pending" | "delivered"

/** 子代理 workspace 的清理状态。 */
export type NexumSubagentWorkspaceCleanupStatus = "active" | "cleaned" | "failed"

/** 子代理 workspace 的稳定身份与资源引用。 */
export interface NexumSubagentWorkspace {
  readonly workspaceID: string
  readonly path: string
  readonly reference?: string
  readonly backend?: "git" | "filesystem"
  readonly sourceDirectory?: string
  readonly branch?: string
  readonly baselineRevision?: string
  readonly lifecycleStatus?: NexumWorkspaceStatus
  readonly cleanupStatus: NexumSubagentWorkspaceCleanupStatus
  readonly cleanedAt?: string
  readonly cleanupFailureCode?: string
}

/** 子代理 workspace 的创建与幂等清理端口。 */
export interface NexumSubagentWorkspaceManager {
  readonly create: (input: { readonly parentSessionID: string; readonly childSessionID: string; readonly parentDirectory: string }) => Promise<NexumSubagentWorkspace>
  readonly integrate?: (workspace: NexumSubagentWorkspace) => Promise<NexumSubagentWorkspace>
  readonly cleanup: (workspace: NexumSubagentWorkspace) => Promise<NexumSubagentWorkspace>
}

/** 子代理领域错误码。 */
export type NexumSubagentErrorCode =
  | "invalid_prompt"
  | "parent_not_found"
  | "parent_terminal"
  | "child_not_found"
  | "parent_child_mismatch"
  | "depth_exceeded"
  | "session_busy"
  | "idempotency_conflict"
  | "not_continuable"
  | "recovery_exhausted"
  | "result_pending"
  | "no_response_after_10_attempts"
  | "invalid_transition"

/** 子代理领域错误，供 Application 映射为公共错误。 */
export class NexumSubagentError extends Error {
  /**
   * 创建一个携带稳定错误码的子代理领域错误。
   *
   * @param code 子代理错误码
   * @param message 面向调用方的安全消息
   * @param childSessionID 可选的 child Session 标识
   */
  constructor(
    readonly code: NexumSubagentErrorCode,
    message: string,
    readonly childSessionID?: string,
  ) {
    super(message)
    this.name = "NexumSubagentError"
  }
}

/** 可持久化的直接子代理目录项。 */
export interface NexumSubagentEntry {
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly label?: string
  /** 上层持久化编排绑定的 Task 身份。 */
  readonly taskID?: string
  /** 上层持久化编排绑定的 Dispatch 身份。 */
  readonly dispatchID?: string
  /** 上层计划要求子代理交付的验收条件。 */
  readonly acceptanceCriteria?: readonly string[]
  /** 已接纳但等待并发槽位时保留的完整任务输入。 */
  readonly taskText?: string
  readonly taskPreview?: string
  readonly name: string
  readonly mode: NexumSubagentMode
  readonly status: NexumSubagentStatus
  readonly depth: number
  readonly createdAt: string
  readonly updatedAt: string
  readonly startedAt?: string
  readonly completedAt?: string
  readonly lastRunID?: string
  readonly lastExecutionID?: string
  readonly failureCode?: string
  readonly idempotencyKey?: string
  readonly requestHash?: string
  readonly recoveryAttempts?: number
  readonly requestId?: string
  readonly executionEpoch?: number
  readonly attempt?: number
  readonly missedAttempts?: number
  readonly workspace?: NexumSubagentWorkspace
  readonly lastEventAt?: string
  readonly activityState?: NexumSubagentActivityState
  readonly closedAt?: string
  /** 父 Session 的自动结算通知；旧目录项缺失时按 pending 兼容。 */
  readonly settlement?: {
    readonly notificationID: string
    readonly status: NexumSubagentSettlementStatus
    readonly deliveredAt?: string
    readonly continuationID?: string
    readonly continuationStatus?: "pending" | "started" | "completed" | "blocked"
  }
  /** 已结算的最终结果快照；与 child 实时事件流分离，重复读取不会重新执行 child。 */
  readonly result?: NexumSubagentResult
}

/** 子代理最终结果的稳定、有限摘要。不会携带 child 的完整事件流或 reasoning。 */
export interface NexumSubagentResult {
  readonly resultID: string
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly executionID: string
  readonly taskID?: string
  readonly dispatchID?: string
  readonly status: Extract<NexumSubagentStatus, "completed" | "failed" | "cancelled" | "inactive">
  readonly summary?: string
  readonly evidence?: readonly NexumSubagentEvidence[]
  readonly acceptance?: NexumSubagentAcceptance
  readonly failureCode?: string
  readonly executionEpoch?: number
  readonly completedAt: string
  readonly version: 1
}

/** 子代理结果引用的可复核事实。 */
export interface NexumSubagentEvidence {
  readonly evidenceID: string
  readonly kind: "summary" | "event" | "test" | "commit" | "workspace"
  readonly reference: string
  readonly accepted: boolean
}

/** 子代理结果的验收判定。 */
export interface NexumSubagentAcceptance {
  readonly accepted: boolean
  readonly criteria: readonly string[]
  readonly verifier: "runtime" | "application" | "operator"
}

/** 子代理完成门禁的判定结果。拒绝时必须保留可恢复的失败原因。 */
export interface NexumSubagentCompletionGateResult {
  readonly accepted: boolean
  readonly failureCode?: string
}

/** 子代理结算前的交付证据校验端口。 */
export type NexumSubagentCompletionGate = (input: {
  readonly entry: NexumSubagentEntry
  readonly result: NexumSubagentResult
}) => NexumSubagentCompletionGateResult | Promise<NexumSubagentCompletionGateResult>

/** 父 Session 可见的 child 权限请求；不暴露 child 的完整事件或输入上下文。 */
export interface NexumSubagentPermissionRequest extends NexumPermissionRequest {
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly status: "pending"
}

/** 返回给 Agent Tool 或 Protocol 的 activation 回执。 */
export interface NexumSubagentActivationReceipt {
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly name: string
  readonly mode: NexumSubagentMode
  readonly status: "started"
  readonly executionID: string
  readonly idempotent: boolean
}

/** 父 Session 可安全展示的子代理结算摘要。 */
export interface NexumSubagentSummary {
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly name: string
  readonly mode: NexumSubagentMode
  readonly status: Extract<NexumSubagentStatus, "completed" | "failed" | "cancelled" | "inactive">
  readonly executionID?: string
  readonly runID?: string
  readonly elapsedMs?: number
  readonly failureCode?: string
  readonly resultID?: string
  readonly requestId?: string
  readonly traceId?: string
  readonly workflowId?: string
  readonly executionEpoch?: number
  readonly attempt?: number
  readonly missedAttempts?: number
  readonly lastEventAt?: string
  readonly activityState?: NexumSubagentActivityState
  readonly closedAt?: string
}

/** 子代理运行阶段的安全活动状态，不改变 child 的终态生命周期。 */
export const NEXUM_SUBAGENT_ACTIVITY_STATES = ["queued", "active", "waiting_permission", "waiting_response", "fallback", "closed"] as const

/** 子代理运行阶段的安全活动状态。 */
export type NexumSubagentActivityState = (typeof NEXUM_SUBAGENT_ACTIVITY_STATES)[number]

/** 子代理持久化查询与更新端口。 */
export interface NexumSubagentStore {
  readonly list: (parentSessionID: string) => Promise<readonly NexumSubagentEntry[]>
  /** 返回所有被子代理目录标记为 child 的 Session ID，用于顶级列表分层。 */
  readonly listChildSessionIDs: () => Promise<readonly string[]>
  readonly get: (childSessionID: string) => Promise<NexumSubagentEntry | undefined>
  readonly getByIdempotency: (parentSessionID: string, idempotencyKey: string) => Promise<NexumSubagentEntry | undefined>
  readonly save: (entry: NexumSubagentEntry) => Promise<void>
  readonly update: (childSessionID: string, entry: NexumSubagentEntry) => Promise<void>
  readonly delete: (childSessionID: string) => Promise<void>
}

/** 子代理实际执行所需的最小 Runner 端口。 */
export interface NexumSubagentRunner {
  readonly run: (input: {
    readonly sessionID: string
    readonly text: string
    readonly executionID: string
  } & NexumExecutionContext) => Promise<SessionRecord>
  readonly cancel: (sessionID: string) => Promise<SessionRecord>
  /** 释放运行实例；缺省时 Coordinator 复用 cancel 端口。 */
  readonly close?: (sessionID: string) => Promise<SessionRecord>
  readonly canContinue?: (sessionID: string) => Promise<boolean>
  readonly continue?: (sessionID: string, context?: NexumExecutionContext) => Promise<SessionRecord>
  readonly sessions: NexumSessionService
}

/** 启动一个直接子代理所需的业务输入。 */
export interface NexumSubagentStartInput extends NexumExecutionContext {
  readonly parentSessionID: string
  readonly text: string
  readonly name: string
  /** 父 Coding Loop 取消时终止尚未入队执行的激活请求。 */
  readonly signal?: AbortSignal
  readonly label?: string
  readonly taskID?: string
  readonly dispatchID?: string
  readonly executionEpoch?: number
  readonly acceptanceCriteria?: readonly string[]
  readonly mode?: NexumSubagentMode
  readonly idempotencyKey?: string
}

/** Core 子代理协调器，对上层暴露异步激活和只读目录查询。 */
export interface NexumSubagentCoordinator {
  readonly spawn: (input: NexumSubagentStartInput) => Promise<NexumSubagentActivationReceipt>
  readonly fork: (input: NexumSubagentStartInput) => Promise<NexumSubagentActivationReceipt>
  readonly prompt: (input: NexumSubagentStartInput & { readonly childSessionID: string }) => Promise<NexumSubagentActivationReceipt>
  /** 开始新的父 Agent run；使取消前排队的激活请求失效。 */
  readonly beginRun?: (parentSessionID: string) => void
  readonly list: (parentSessionID: string) => Promise<readonly NexumSubagentEntry[]>
  /** 父 Agent 已进入子代理编排态；父总超时在该阶段由上层暂缓。 */
  readonly isOrchestrating: (parentSessionID: string, ignoredContinuationID?: string) => Promise<boolean>
  /** 等待直接子代理全部进入终态；父 Session 不能在委派尚未收敛时提前完成。 */
  readonly waitForChildren?: (parentSessionID: string) => Promise<void>
  readonly get: (childSessionID: string) => Promise<NexumSubagentEntry | undefined>
  readonly cancel: (childSessionID: string) => Promise<NexumSubagentEntry>
  /** 父 Session 进入终态前取消并关闭仍在运行的直接子代理。 */
  readonly closeChildren: (parentSessionID: string, reason?: NexumSubagentParentTerminalReason) => Promise<void>
  /** 父 Session 到达安全边界后补投递 pending settlement；false 表示尚未接受父恢复。 */
  readonly flushSettlements: (parentSessionID: string, dispatchID?: string) => Promise<boolean>
  /** 父代理作用域内幂等关闭 child 运行实例，不删除持久化历史。 */
  readonly close?: (input: { readonly parentSessionID: string; readonly childSessionID: string }) => Promise<NexumSubagentCloseReceipt>
  readonly integrateWorkspace: (input: NexumSubagentWorkspaceControlInput) => Promise<NexumSubagentEntry>
  readonly cleanupWorkspace: (input: NexumSubagentWorkspaceControlInput) => Promise<NexumSubagentEntry>
  readonly collect: (input: {
    readonly parentSessionID: string
    readonly childSessionID: string
    // Tool 调用可等待 active child；HTTP 查询默认保持非阻塞。
    readonly wait?: boolean
    readonly signal?: AbortSignal
    /** child 有真实事件或权限等待时通知调用方续期其运行边界。 */
    readonly onActivity?: () => void
  }) => Promise<NexumSubagentResult>
  readonly listPermissions: (input: { readonly parentSessionID: string; readonly childSessionID: string }) => Promise<readonly NexumSubagentPermissionRequest[]>
  readonly replyPermission: (input: {
    readonly parentSessionID: string
    readonly childSessionID: string
    readonly requestID: string
    readonly decision: NexumPermissionDecision
  }) => Promise<NexumPermissionDecision>
  readonly recover: () => Promise<readonly NexumSubagentEntry[]>
}

/** 子代理 workspace 的显式集成或清理控制输入。 */
export interface NexumSubagentWorkspaceControlInput extends NexumExecutionContext {
  readonly parentSessionID: string
  readonly childSessionID: string
}

/** 子代理运行实例关闭回执。 */
export interface NexumSubagentCloseReceipt {
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly status: "closed"
  readonly closedAt: string
  readonly idempotent: boolean
}

/** 判断子代理是否已经离开可运行状态。 */
export function isNexumSubagentTerminalStatus(status: NexumSubagentStatus): boolean {
  return status === "completed" || status === "failed" || status === "cancelled" || status === "inactive"
}

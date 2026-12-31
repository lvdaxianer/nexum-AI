/**
 * Nexum Core 的最小端口契约与组合入口。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */

import { createHash } from "node:crypto"
import { basename, isAbsolute, normalize } from "node:path"
import type { NexumAttachmentResourceReadResult, NexumAttachmentResourceRef, NexumAttachmentResourceSearchResult } from "@nexum/protocol"
import { NexumModelError } from "./model.js"
import type { NexumAttachmentSummary, NexumModelUsage } from "./model.js"
import { toNexumErrorInfo } from "./errors.js"
import type { NexumErrorInfo } from "./errors.js"
import type {
  ContextCompactionPort,
  ContextCompactionResult,
  NexumQuestionItem,
  NexumQuestionPort,
  NexumQuestionRequest,
  ProjectContextPort,
} from "./context.js"
import { redactNexumSensitiveValue } from "./permission.js"
import type { NexumSessionSkillSourceInput } from "./skill-registry.js"
import { resolveNexumCompactionThreshold, resolveNexumContextTokenEstimator } from "./context-tokens.js"
import type { NexumContextTokenEstimate, NexumContextTokenEstimator } from "./context-tokens.js"
import { verifyNexumGoalTerminal } from "./goal-verification.js"
import type { NexumGoalTerminalDecision } from "./goal-verification.js"
import type { NexumGoalStore, NexumGoalVerifier } from "./goal.js"
import { createNexumGoalCriteria, replayNexumGoalRun } from "./goal-run.js"
import type { NexumGoalCriterion, NexumGoalRun, NexumGoalRunJournalEntry, NexumGoalVerificationObservation } from "./goal-run.js"
import { decideNexumGoalSupervisor } from "./goal-supervisor.js"
export {
  createNexumAgentPerformanceStore,
  createNexumAgentSelector,
  parseNexumAgentRouteProposal,
  NexumAgentSelectionError,
} from "./agent-selector.ts"
export type {
  NexumAgentPerformanceQuery,
  NexumAgentPerformanceStore,
  NexumAgentSelectionErrorCode,
  NexumAgentSelectionInput,
  NexumAgentSelector,
  NexumAgentSelectorOptions,
} from "./agent-selector.ts"
export {
  createNexumAgentInboxStore,
  NexumAgentInboxError,
} from "./agent-inbox.ts"
export type {
  NexumAgentInboxEnqueueInput,
  NexumAgentInboxErrorCode,
  NexumAgentInboxStore,
  NexumAgentInboxStoreOptions,
} from "./agent-inbox.ts"
export {
  createNexumAgentTaskGraph,
  NexumAgentTaskGraphError,
} from "./agent-task-graph.ts"
export type {
  NexumAgentTaskGraph,
  NexumAgentTaskGraphErrorCode,
} from "./agent-task-graph.ts"
export {
  createNexumAgentCoordinator,
  NexumAgentCoordinatorError,
} from "./agent-coordinator.ts"
export {
  createNexumAgentBindingStore,
  createNexumAgentRecoveryCoordinator,
  NexumAgentRecoveryError,
} from "./agent-recovery.ts"
export { createNexumAgentExecutor } from "./agent-executor.ts"
export type {
  NexumAgentExecutableAdapter,
  NexumAgentExecutor,
  NexumAgentExecutorOptions,
  NexumAgentRunInput,
  NexumAgentRunResult,
} from "./agent-executor.ts"
export {
  createNexumAgentTriggerIntake,
  NexumAgentTriggerError,
} from "./agent-trigger.ts"
export {
  createNexumAgentReviewFeedbackStore,
  NexumAgentReviewFeedbackError,
} from "./agent-review-feedback.ts"
export { remapNexumAgentReviewFeedback } from "./agent-review-remap.ts"
export type { NexumAgentReviewRemapInput } from "./agent-review-remap.ts"
export {
  evaluateNexumAgentFleetGate,
  formatNexumAgentFleetGateResult,
  runNexumAgentFleetGate,
  runNexumAgentFleetWorkload,
} from "./agent-fleet-performance.ts"
export type {
  NexumAgentFleetPerformanceGateResult,
  NexumAgentFleetPerformanceMetrics,
  NexumAgentFleetPerformanceThresholds,
  NexumAgentFleetWorkloadOptions,
} from "./agent-fleet-performance.ts"
export type {
  NexumAgentReviewFeedbackCreateResult,
  NexumAgentReviewFeedbackDeliveryResult,
  NexumAgentReviewFeedbackErrorCode,
  NexumAgentReviewFeedbackRemapResult,
  NexumAgentReviewFeedbackRemapInput,
  NexumAgentReviewFeedbackPromptAdmission,
  NexumAgentReviewFeedbackStore,
  NexumAgentReviewFeedbackStoreOptions,
} from "./agent-review-feedback.ts"
export type {
  NexumAgentTriggerErrorCode,
  NexumAgentTriggerIntake,
  NexumAgentTriggerIntakeOptions,
  NexumAgentTriggerResult,
} from "./agent-trigger.ts"
export type {
  NexumAgentBindingStore,
  NexumAgentBindingStoreOptions,
  NexumAgentRecoveryCoordinator,
  NexumAgentRecoveryCoordinatorOptions,
  NexumAgentRecoveryErrorCode,
  NexumAgentRecoveryPlanInput,
} from "./agent-recovery.ts"
export type {
  NexumAgentCoordinator,
  NexumAgentCoordinatorErrorCode,
  NexumAgentCoordinatorOptions,
  NexumAgentDispatchSettlement,
  NexumAgentSettlementResult,
} from "./agent-coordinator.ts"
export {
  type NexumSkillPackage,
  type NexumSkillCandidate,
  type NexumSkillRegistration,
  type NexumSkillRegistrationStore,
  type NexumSkillRegistry,
  type NexumSkillSource,
  type NexumSkillSourceKind,
  type NexumSkillSourceType,
  type NexumSkillStatus,
  type NexumSkillSummary,
  type NexumSkillToolDeclaration,
  type NexumSkillNamespace,
  type NexumSkillOwner,
  type NexumSkillSourceInput,
  type NexumBuiltinSkillInput,
  type NexumSessionSkillSourceInput,
  type NexumSkillMetadata,
  type NexumSkillMetadataQuery,
  type NexumSkillMetadataStore,
  type NexumManagedSkillSource,
  type NexumSessionToolBinding,
  type NexumSessionToolBindingStatus,
  type NexumSessionToolBindingStore,
  type NexumSessionSkillBinding,
  type NexumSessionSkillBindingStatus,
  type NexumSessionSkillBindingStore,
} from "./skill-registry.js"
export { NEXUM_SESSION_SKILL_BINDING_STATUSES } from "./skill-registry.js"
export { NexumSkillRegistryError } from "./skill-registry.js"
export type { NexumSkillRegistryErrorCode } from "./skill-registry.js"
export {
  validateNexumPluginManifest,
  type NexumPluginExport,
  type NexumPluginExportKind,
  type NexumPluginHookProtocol,
  type NexumPluginHookScope,
  type NexumPluginManifest,
  type NexumPluginManifestIssue,
  type NexumPluginManifestIssueCode,
  type NexumPluginRegistry,
  type NexumPluginRouting,
  type NexumPluginStatus,
  type NexumPluginSummary,
} from "./plugin-registry.js"
export {
  NEXUM_PLUGIN_HOOK_PROTOCOL,
  type NexumPluginHookEvent,
  type NexumPluginHookEventInput,
  type NexumPluginHookEventType,
} from "./plugin-hook.js"
import type { MessageStore } from "./message-store.js"
import { normalizeNexumToolRequest } from "./tools.js"
import { NexumSkillInvocationError } from "./skill-invocation.js"
import type { NexumSkillActivationTools, NexumSkillInvocationPort, NexumSkillReference } from "./skill-invocation.js"
import type { NexumPluginInvocationPort } from "./plugin-invocation.js"
import type { NexumLoopHookInput, NexumLoopHookPort, NexumLoopHookResult } from "./loop-hook.js"
export type {
  NexumLoopHookInput,
  NexumLoopHookOrchestrationContext,
  NexumLoopHookPhase,
  NexumLoopHookPort,
  NexumLoopHookResult,
} from "./loop-hook.js"
export {
  NEXUM_ORCHESTRATION_PLAN_SCHEMA_VERSION,
  type NexumOrchestrationDelegation,
  type NexumOrchestrationDelegationState,
  type NexumOrchestrationParentExecution,
  type NexumOrchestrationPlan,
  type NexumOrchestrationPlanSchemaVersion,
  type NexumOrchestrationPlanState,
  type NexumOrchestrationStrategy,
  type NexumOrchestrationTask,
  type NexumOrchestrationWorktreePolicy,
  type NexumOrchestrationDelegationStatus,
  type NexumOrchestrationDispatchIdentity,
  type NexumOrchestrationDispatchState,
  type NexumOrchestrationEvidence,
  type NexumOrchestrationExecution,
  type NexumOrchestrationExecutionState,
  type NexumOrchestrationOutboxMessage,
  type NexumOrchestrationWorkerDone,
  type NexumOrchestrationWorkerOutcome,
  validateNexumOrchestrationPlan,
  validateNexumWorkerDone,
} from "./orchestration-plan.js"
export { NexumOrchestrationStoreConflictError } from "./orchestration-store.js"
export type { NexumOrchestrationExecutionRecord, NexumOrchestrationStore } from "./orchestration-store.js"
import { NEXUM_PRODUCT_CONTEXT, NEXUM_PRODUCT_CONTEXT_SOURCE_ID } from "./product-context.js"
import { limitNexumToolResults, type NexumToolResultBudget } from "./tool-result-budget.js"
export {
  createNexumToolResolverChain,
  NexumToolResolverError,
} from "./tool-resolver.ts"
export type {
  NexumToolAttachmentContext,
  NexumToolResolveContext,
  NexumToolResolver,
  NexumToolResolverChain,
  NexumToolResolverFailure,
  NexumToolResolverResolution,
  NexumToolResolverScalar,
} from "./tool-resolver.ts"
import { NEXUM_PROMPT_RESOURCE_FALLBACK, loadNexumPromptResource, renderNexumPromptTemplate } from "./prompt-resources.js"
import { loadNexumDefaultRolePrompt } from "./role-prompt.js"
export {
  NEXUM_DEFAULT_ROLE_PROMPT,
  NEXUM_DEFAULT_ROLE_PROMPT_FALLBACK,
  NexumRolePromptError,
  loadNexumDefaultRolePrompt,
  type NexumRolePrompt,
  type NexumRolePromptSource,
  type NexumRolePromptStore,
} from "./role-prompt.js"
export {
  loadNexumProductContext,
  NEXUM_PRODUCT_CONTEXT,
  NEXUM_PRODUCT_CONTEXT_SOURCE_ID,
} from "./product-context.js"
export {
  NEXUM_PROMPT_RESOURCE_FALLBACK,
  loadNexumPromptResource,
  renderNexumPromptTemplate,
} from "./prompt-resources.js"
export type {
  NexumLocalFunction,
  NexumLocalFunctionContext,
  NexumLocalFunctionMetadata,
  NexumLocalFunctionProvider,
} from "./local-function.js"
import type { NexumRolePromptStore } from "./role-prompt.js"
export {
  type NexumIdempotencyClaimInput,
  type NexumIdempotencyClaimResult,
  type NexumIdempotencyOperation,
  type NexumIdempotencyRecord,
  type NexumIdempotencySettleInput,
  type NexumIdempotencyStatus,
  type NexumIdempotencyStore,
} from "./idempotency-store.js"
import { createNexumPromptProfile } from "./language.js"
import type { NexumLocaleStore, NexumPromptProfile } from "./language.js"
import type { NexumHostRisk } from "./host.js"
import { createNexumAttachmentInterpreter, type NexumAttachmentInterpreter } from "./attachment-interpreter.js"
import { NexumAttachmentInterpretationError } from "./attachment-interpreter.js"
import { NexumModelResolutionError } from "./model-resolver.js"
import type { NexumModelSnapshot, NexumModelSnapshotPort } from "./model-snapshot.js"
export type { NexumModelSnapshot, NexumModelSnapshotPort } from "./model-snapshot.js"
import type { NexumModelRuntimePort } from "./model-runtime.js"
export type { NexumModelRuntimePort, NexumModelRuntimeRequest, NexumModelRuntimeRole } from "./model-runtime.js"
export type {
  NexumInteractionRecoveryPort,
  NexumInteractionRecoveryRecord,
  NexumInteractionRecoveryStatus,
} from "./interaction-recovery.js"

const NEXUM_LANGUAGE_PROFILE_SOURCE_ID = "runtime:language-profile"
const MAX_SESSION_PROMPT_LENGTH = 32_000

export {
  NEXUM_DEFAULT_LOCALE,
  NEXUM_SUPPORTED_LOCALES,
  NexumLocaleError,
  createNexumPromptProfile,
  createNexumLocaleStore,
  loadNexumLanguagePrompt,
  requireNexumLocale,
  type NexumLocale,
  type NexumLocaleErrorCode,
  type NexumLocaleStore,
  type NexumPromptProfile,
} from "./language.js"

/** Agent 请求模型生成时携带的最小输入。 */
export interface ModelToolDefinition {
  readonly name: string
  readonly description: string
  readonly parameters: Record<string, unknown>
}

/** 单次 workflow 可注入的 Tool catalog 快照。 */
export interface NexumToolCatalog {
  readonly version: string
  readonly mode: "default" | "explicit" | "dix-only"
  readonly definitions: readonly ModelToolDefinition[]
  readonly workflowId?: string
  readonly traceId?: string
}

/** 模型输入中的通用附件；由 Provider 适配器转换为目标协议。 */
export interface ModelAttachment {
  readonly name: string
  readonly mime: string
  readonly base64: string
}

/** Provider 可直接 lowering 的图片附件；具体能力由 isModelImageAttachment 判断。 */
export interface ModelImageAttachment extends ModelAttachment {}

/** 需要 Provider 显式声明能力后才能消费的非图片附件。 */
export type ModelFileAttachment = ModelAttachment & {
  readonly kind?: "file"
}

/** 模型输入中的附件联合类型。 */
export type ModelInputAttachment = ModelImageAttachment | ModelFileAttachment

/** 判断附件是否属于当前内置图片 lowering 支持的类型。 */
export function isModelImageAttachment(attachment: ModelAttachment): attachment is ModelImageAttachment {
  return attachment.mime === "image/png" || attachment.mime === "image/jpeg" || attachment.mime === "image/gif" || attachment.mime === "image/webp"
}

/** 模型响应中的工具调用。 */
export interface ModelToolCall {
  readonly id: string
  readonly name: string
  readonly input: Record<string, unknown>
}

/**
 * 协议实现用于恢复后续请求的安全、不透明元数据。
 */
export type ModelReplayState = Readonly<Record<string, unknown>>

/**
 * 协议中立的模型消息内部表示。
 */
export type ModelMessage =
  | { readonly role: "system"; readonly content: string; readonly sourceID?: string }
  | {
      readonly role: "user"
      readonly content: string
      /** Runtime 生成消息的稳定来源；普通用户消息不设置。 */
      readonly source?: "runtime"
      readonly sourceID?: string
      readonly skills?: readonly NexumSkillReference[]
      /**
       * 兼容直接调用 ModelPort 的旧输入；Coding Loop 不会写入此字段。
       */
      readonly attachments?: readonly ModelInputAttachment[]
      readonly attachmentSummaries?: readonly NexumAttachmentSummary[]
      readonly attachmentResources?: readonly NexumAttachmentResourceRef[]
    }
  | {
      readonly role: "assistant"
      readonly content?: string
      readonly reasoningContent?: string
      readonly toolCalls?: readonly ModelToolCall[]
      readonly replayState?: ModelReplayState
    }
  | { readonly role: "tool"; readonly toolCallID: string; readonly content: string }

/** Agent 请求模型生成时携带的最小输入。 */
export interface ModelPrompt {
  readonly sessionID: string
  readonly text: string
  /** 固定在 Session 上的模型配置身份；适配器不得静默切换到新默认模型。 */
  readonly modelSnapshot?: NexumModelSnapshot
  readonly attachments?: readonly ModelInputAttachment[]
  readonly toolResults?: readonly ToolResult[]
  readonly messages?: readonly ModelMessage[]
  readonly tools?: readonly ModelToolDefinition[]
  readonly toolChoice?: "auto" | "none"
  readonly signal?: AbortSignal
}

/** 模型生成过程中向 Coding Loop 输出的最小增量。 */
export interface ModelChunk {
  readonly type: "reasoning" | "text" | "tool-call" | "question" | "completed"
  readonly content?: string
  readonly reasoningContent?: string
  readonly toolCallID?: string
  readonly toolName?: string
  readonly toolInput?: Record<string, unknown>
  readonly toolCalls?: readonly ModelToolCall[]
  readonly questionID?: string
  readonly questions?: readonly NexumQuestionItem[]
  readonly finishReason?: string
  readonly usage?: NexumModelUsage
  readonly replayState?: ModelReplayState
}

/** 模型端口负责产生 Agent 下一步所需的增量结果。 */
export interface ModelPort {
  readonly prompt: (input: ModelPrompt) => AsyncIterable<ModelChunk>
  readonly estimateContextTokens?: NexumContextTokenEstimator
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
}

/**
 * 为 Session 首条 Prompt 生成一次展示名称的模型端口。
 */
export interface NexumSessionTitleGenerator {
  readonly generate: (input: { readonly sessionID: string; readonly text: string }) => Promise<string | undefined>
}

/** 工具调用请求。 */
export interface ToolRequest {
  readonly sessionID: string
  readonly toolName: string
  readonly action: string
  readonly resource: string
  readonly risk?: NexumHostRisk
  readonly space?: NexumResourceSpace
  readonly requiresExplicitConsent?: boolean
  readonly input: Record<string, unknown>
  readonly signal?: AbortSignal
  /** 工具产生可观测进展时调用，用于续期空闲超时。 */
  readonly onActivity?: () => void
}

/** 工具资源所属的受控空间。 */
export type NexumResourceSpace = "workspace" | "file-space" | "external"

/** Core 使用的资源空间分类结果。 */
export interface NexumResourceSpaceDecision {
  readonly space: NexumResourceSpace
  readonly requiresExplicitConsent: boolean
}

/** Application 注入的资源空间分类端口。 */
export interface NexumResourceSpacePort {
  readonly classify: (request: ToolRequest) => Promise<NexumResourceSpaceDecision>
}

/** 工具调用结果。 */
export interface ToolResult {
  readonly ok: boolean
  readonly output: string
  readonly toolCallID?: string
  readonly errorCode?: "timeout" | "cancelled" | "tool_failed" | "invalid_input" | "plan_mode_restricted" | "browser_unsupported_capability"
  readonly status?: "timeout" | "cancelled" | "failed"
  readonly error?: NexumErrorInfo
}

/** 工具端口负责执行已经通过权限判断的工具调用。 */
export interface ToolPort {
  readonly execute: (request: ToolRequest) => Promise<ToolResult>
}

/** Session 附件资源的受控检索端口；实现不得暴露原始文件路径或无界正文。 */
export interface NexumAttachmentResourcePort {
  readonly search: (input: {
    readonly sessionID: string
    readonly attachmentID: string
    readonly query: string
    readonly limit?: number
    readonly maxChars?: number
  }) => Promise<readonly NexumAttachmentResourceSearchResult[]>
  readonly read: (input: {
    readonly sessionID: string
    readonly attachmentID: string
    readonly path: string
    readonly startLine?: number
    readonly endLine?: number
    readonly maxChars?: number
  }) => Promise<NexumAttachmentResourceReadResult>
}

/** 每次模型请求前解析当前 Session 可见 Tool catalog 的端口。 */
export interface NexumToolCatalogResolver {
  readonly resolve: (input: {
    readonly sessionID: string
    readonly runID?: string
    readonly globalDefinitions: readonly ModelToolDefinition[]
    readonly activations?: readonly NexumSkillActivationTools[]
    readonly catalog?: NexumToolCatalog
    readonly requestId?: string
    readonly traceId?: string
    readonly workflowId?: string
    readonly attachmentResources?: readonly NexumAttachmentResourceRef[]
  }) => Promise<readonly ModelToolDefinition[]>
}

/** Provider 返回的 Session Tool 执行绑定。 */
export interface NexumToolBinding {
  readonly definition: ModelToolDefinition
  readonly execute: (request: ToolRequest) => Promise<ToolResult>
}

/** Skill Tool Provider 的通用懒加载端口。 */
export interface NexumSkillToolProvider {
  readonly providerID: string
  readonly load: (input: {
    readonly sessionID: string
    readonly skillID: string
    readonly names: readonly string[]
  }) => Promise<readonly NexumToolBinding[]>
}

/** 权限评估结果。 */
export type PermissionEffect = "allow" | "deny" | "ask"

/** 交给观察者的待审批权限请求快照。 */
export interface PermissionRequestSnapshot {
  readonly id: string
  readonly sessionID: string
  readonly action: string
  readonly resource: string
  readonly space?: NexumResourceSpace
  readonly requiresExplicitConsent?: boolean
  readonly reason?: string
}

/** 权限端口负责判断工具调用是否可以继续。 */
export interface PermissionPort {
  readonly evaluate: (request: ToolRequest) => Promise<PermissionEffect>
  readonly cancel?: (sessionID: string, requestID?: string) => Promise<void>
  /**
   * 可选能力：注册 pending 请求观察者，返回取消订阅函数。
   *
   * 端口在阻塞等待决策之前调用观察者，Coding Loop 依赖它在 permission.requested
   * 事件中携带真实的 requestID，而不是轮询 pending 列表猜测对应请求。
   */
  readonly observe?: (listener: (request: PermissionRequestSnapshot) => Promise<void> | void) => () => void
}

/** Session 的最小持久化记录。 */
export type NexumAgentMode = "plan" | "build"
/**
 * Session 名称的来源，用于保护显式或手工名称。
 */
export type NexumSessionNameSource = "default" | "manual" | "generated"

/** 产品可透传给 Plugin 的 Session 级 JSON 对象；Nexum 不解释其业务字段。 */
export type NexumSessionExtensionContext = Record<string, unknown>

export interface SessionRecord {
  readonly sessionID: string
  readonly name: string
  /**
   * 旧 Store 记录可能缺失；缺失时按名称与目录名兼容推断。
   */
  readonly nameSource?: NexumSessionNameSource
  readonly directory: string
  readonly status: "idle" | "running" | "completed" | "failed" | "cancelled"
  /**
   * 旧 Store 记录可能缺失该字段，Session Service 返回的新记录始终补齐。
   */
  readonly mode?: NexumAgentMode
  /** 旧 Store 记录可能缺失该字段，Session Service 返回的新记录始终补齐。 */
  readonly goalMode?: boolean
  /** 旧 Store 记录可能缺失该字段，Session Service 返回的新记录始终补齐。 */
  readonly promptProfile?: NexumPromptProfile
  /** 可选的 Session 级用户提示词；空值表示未设置。 */
  readonly sessionPrompt?: string
  /** 创建时捕获的模型配置快照，不包含凭据。 */
  readonly modelSnapshot?: NexumModelSnapshot
  /** 当前 Session 选择的双模型绑定；旧记录可能只有 modelSnapshot。 */
  readonly modelBindings?: NexumSessionModelBindings
  readonly extensionContext?: NexumSessionExtensionContext
  readonly createdAt: string
  readonly updatedAt: string
}

/** Session 持久化的必选 LLM 与可选多模态模型绑定。 */
export interface NexumSessionModelBindings {
  readonly llm: NexumModelSnapshot
  readonly multimodal?: NexumModelSnapshot
}

/** Session 模型绑定的局部更新输入；multimodal 为 null 时清除辅助模型。 */
export interface NexumSessionModelUpdateInput {
  readonly llm?: NexumModelSnapshot
  readonly multimodal?: NexumModelSnapshot | null
}

/** 一次 Run admission 时冻结的双模型快照。 */
export type NexumRunModelSnapshot = NexumSessionModelBindings

/** Session 存储端口。 */
export interface SessionStore {
  readonly list: () => Promise<readonly SessionRecord[]>
  readonly get: (sessionID: string) => Promise<SessionRecord | undefined>
  readonly save: (session: SessionRecord) => Promise<void>
  readonly delete: (sessionID: string) => Promise<void>
}

/** Coding Loop 一次执行的持久化声明。 */
export interface NexumExecutionRecord {
  readonly executionID: string
  readonly sessionID: string
  readonly mode: "prompt" | "continue" | "recovery"
  readonly status:
    | "running"
    | "completed"
    | "failed"
    | "cancelled"
    | "recovery_waiting"
    | "recovery_exhausted"
  readonly attempt: number
  readonly maxAttempts: number
  readonly recoverable: boolean
  readonly createdAt: string
  readonly updatedAt: string
  /** 服务端受理该 execution 的时间；旧记录可能缺失。 */
  readonly taskStartedAt?: string
  /** 该 execution 首次进入终态的时间；旧记录或运行中记录可能缺失。 */
  readonly taskCompletedAt?: string
  /** 从 taskStartedAt 到 taskCompletedAt 的非负毫秒数；旧记录可能缺失。 */
  readonly taskElapsedMs?: number
  /** Run admission 时冻结的模型绑定；旧 Execution 记录可能缺失。 */
  readonly modelBindings?: NexumRunModelSnapshot
  readonly errorCode?: "not_continuable" | "attempt_limit" | "session_not_found" | "timeout"
}

/** 执行声明持久化端口。 */
export interface NexumExecutionStore {
  readonly list: () => Promise<readonly NexumExecutionRecord[]>
  readonly get: (executionID: string) => Promise<NexumExecutionRecord | undefined>
  readonly claim: (input: {
    readonly executionID: string
    readonly sessionID: string
    readonly mode: NexumExecutionRecord["mode"]
    readonly maxAttempts: number
    /** 仅由 Core admission 提供；恢复 claim 会沿用已持久化的旧值。 */
    readonly taskStartedAt?: string
    /** 首次 admission 写入；Recovery claim 沿用已有 Execution 快照。 */
    readonly modelBindings?: NexumRunModelSnapshot
  }) => Promise<NexumExecutionRecord>
  readonly settle: (
    executionID: string,
    status: Extract<NexumExecutionRecord["status"], "completed" | "failed" | "cancelled" | "recovery_waiting" | "recovery_exhausted">,
    errorCode?: NexumExecutionRecord["errorCode"],
  ) => Promise<NexumExecutionRecord>
  readonly deleteSession: (sessionID: string) => Promise<void>
}

/** Durable execution journal 中不可由其他事实推导出的事件类型。 */
export type NexumExecutionJournalFactType =
  | "execution.claimed"
  | "execution.started"
  | "execution.step.started"
  | "execution.step.completed"
  | "execution.tool.completed"
  | "execution.permission.resolved"
  | "execution.compaction.started"
  | "execution.compaction.completed"
  | "execution.compaction.failed"
  | "execution.completed"
  | "execution.failed"
  | "execution.cancelled"
  | "orchestration.plan.accepted"
  | "orchestration.delegation.started"
  | "orchestration.worker_done"
  | "orchestration.delegation.completed"
  | "orchestration.delegation.failed"
  | "orchestration.delegation.cancelled"
  | "orchestration.workspace.integrated"
  | "orchestration.workspace.cleaned"
  | "orchestration.plan.completed"
  | "orchestration.plan.failed"
  | "orchestration.plan.cancelled"
  | "goal.started"
  | "goal.criteria.frozen"
  | "goal.evidence.recorded"
  | "goal.decision"

export interface NexumExecutionJournalEntry {
  readonly journalID: string
  readonly sessionID: string
  readonly executionID: string
  readonly sequence: number
  readonly type: NexumExecutionJournalFactType
  readonly occurredAt: string
  readonly data?: Record<string, unknown>
}

export type NexumExecutionJournalAppendInput = Omit<NexumExecutionJournalEntry, "journalID" | "sequence" | "occurredAt"> & {
  readonly journalID?: string
  readonly occurredAt?: string
}

/** Durable execution facts 的追加与回放端口。 */
export interface NexumExecutionJournalStore {
  readonly append: (input: NexumExecutionJournalAppendInput) => Promise<NexumExecutionJournalEntry>
  readonly list: (input?: { readonly sessionID?: string; readonly executionID?: string }) => Promise<readonly NexumExecutionJournalEntry[]>
  readonly deleteSession: (sessionID: string) => Promise<void>
}

/** Prompt queue 中保存的用户输入快照；原始附件只在 admission 边界短暂存在。 */
export interface NexumPromptQueueItem {
  readonly promptID: string
  readonly executionID: string
  readonly sessionID: string
  readonly text: string
  readonly status: "queued" | "steered" | "delivering" | "delivered" | "cancelled" | "completed" | "failed"
  readonly createdAt: string
  readonly updatedAt: string
  readonly requestId?: string
  readonly traceId?: string
  readonly workflowId?: string
  readonly skills?: readonly NexumSkillReference[]
  readonly attachments?: readonly ModelImageAttachment[]
  readonly toolCatalog?: NexumToolCatalog
  readonly errorCode?: string
}

/** Prompt queue 的写入输入。 */
export type NexumPromptQueueEnqueueInput = Omit<NexumPromptQueueItem, "promptID" | "status" | "createdAt" | "updatedAt"> & {
  readonly promptID?: string
  readonly status?: Extract<NexumPromptQueueItem["status"], "queued" | "steered">
}

/** Durable Prompt admission 的最小存储端口。 */
export interface NexumPromptQueueStore {
  readonly list: (sessionID: string) => Promise<readonly NexumPromptQueueItem[]>
  readonly get: (promptID: string) => Promise<NexumPromptQueueItem | undefined>
  readonly enqueue: (input: NexumPromptQueueEnqueueInput) => Promise<NexumPromptQueueItem>
  /** 原子领取下一个待交付 Prompt；queued/steered 才能被领取。 */
  readonly claimNext: (sessionID: string) => Promise<NexumPromptQueueItem | undefined>
  readonly update: (promptID: string, input: {
    readonly status: NexumPromptQueueItem["status"]
    readonly errorCode?: string
  }) => Promise<NexumPromptQueueItem>
  readonly deleteSession: (sessionID: string) => Promise<void>
}

/** Nexum Session 的状态类型。 */
export type NexumSessionStatus = SessionRecord["status"]

/**
 * 判断 Session 当前是否允许取消正在运行的任务。
 *
 * @param status - Session 当前生命周期状态
 * @returns 当前状态是否允许取消运行
 * @author lvdaxianer@yeah.net
 * @date 2026-11-26
 */
export function canCancelSessionStatus(status: NexumSessionStatus): boolean {
  return status === "running"
}

/** 可由 Nexum Session Service 返回的领域错误类型。 */
export type NexumSessionErrorCode =
  | "invalid_directory"
  | "invalid_name"
  | "session_not_found"
  | "invalid_transition"
  | "session_busy"
  | "session_not_cancellable"
  | "invalid_mode"
  | "invalid_prompt"
  | "invalid_update"

/** Nexum Session 创建请求。 */
export interface NexumSessionCreateInput {
  /** 仅供已完成幂等预留的 Runtime 内部创建使用。 */
  readonly sessionID?: string
  readonly directory: string
  readonly name?: string
  readonly mode?: NexumAgentMode
  readonly goalMode?: boolean
  readonly promptProfile?: NexumPromptProfile
  readonly sessionPrompt?: string | null
  readonly modelSnapshot?: NexumModelSnapshot
  readonly modelBindings?: NexumSessionModelBindings
  readonly extensionContext?: NexumSessionExtensionContext
  readonly sessionSkills?: readonly NexumSessionSkillSourceInput[]
}

/** Nexum Session 的可变展示元数据。 */
export interface NexumSessionUpdateInput {
  readonly name?: string
  readonly sessionPrompt?: string | null
}

/** Nexum Session Service 的可替换目录校验端口。 */
export interface NexumDirectoryValidator {
  readonly validate: (directory: string) => Promise<void>
}

/** 可观察和推进 Session 生命周期的最小服务接口。 */
export interface NexumSessionService {
  readonly create: (input: NexumSessionCreateInput) => Promise<SessionRecord>
  readonly list: () => Promise<readonly SessionRecord[]>
  readonly get: (sessionID: string) => Promise<SessionRecord | undefined>
  readonly update: (sessionID: string, input: NexumSessionUpdateInput) => Promise<SessionRecord>
  readonly updateGeneratedName?: (sessionID: string, name: string) => Promise<SessionRecord | undefined>
  readonly updateModelBindings?: (sessionID: string, input: NexumSessionModelUpdateInput) => Promise<SessionRecord>
  readonly setModelSnapshot?: (sessionID: string, modelSnapshot: NexumModelSnapshot) => Promise<SessionRecord>
  readonly setMode: (sessionID: string, mode: NexumAgentMode) => Promise<SessionRecord>
  readonly setGoalMode: (sessionID: string, enabled: boolean) => Promise<SessionRecord>
  readonly setStatus: (sessionID: string, status: NexumSessionStatus) => Promise<SessionRecord>
  readonly delete: (sessionID: string, beforeDelete?: () => Promise<void>) => Promise<void>
}

/** Nexum Session Service 的依赖配置。 */
export interface NexumSessionServiceOptions {
  readonly store: SessionStore
  readonly executionStore?: NexumExecutionStore
  readonly directoryValidator?: NexumDirectoryValidator
  readonly atomicDelete?: (sessionID: string) => Promise<void>
  readonly defaultAgentMode?: NexumAgentMode
  readonly defaultPromptProfile?: NexumPromptProfile
  readonly localeStore?: NexumLocaleStore
}

/** Session 领域错误，包含稳定的机器可读错误码。 */
export class NexumSessionError extends Error {
  constructor(
    readonly code: NexumSessionErrorCode,
    message: string,
    readonly sessionID?: string,
  ) {
    super(message)
    this.name = "NexumSessionError"
  }
}

/** Coding Loop 运行边界错误。 */
export type NexumRunErrorCode = "timeout" | "cancelled" | "session_disconnected" | "transport" | "not_continuable"

/** Coding Loop 终态通知原因；用于在发布父 Session 终态前收敛子代理。 */
export type NexumCodingLoopTerminalReason = "completed" | "cancelled" | "timeout" | "failed"

/** Coding Loop 运行边界错误，供 Protocol 映射稳定公共错误。 */
export class NexumRunError extends Error {
  constructor(
    readonly code: NexumRunErrorCode,
    message: string,
    readonly sessionID?: string,
  ) {
    super(message)
    this.name = "NexumRunError"
  }
}

/**
 * 校验 Nexum Session 的工作目录。
 *
 * @param directory - 待校验的绝对工作目录
 * @throws 当目录不是绝对路径、不存在、不是目录或不可读写时抛出领域错误
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
export async function validateNexumDirectory(directory: string): Promise<void> {
  const trimmed = directory.trim()
  if (!trimmed) {
    throw new NexumSessionError("invalid_directory", "工作目录不能为空")
  }
  const normalized = normalize(trimmed)
  if (!isAbsolute(normalized)) {
    throw new NexumSessionError("invalid_directory", "工作目录必须是绝对路径")
  }
}

/**
 * 创建独立 Nexum Session Service。
 *
 * @param options - SessionStore 与目录校验器
 * @returns 负责创建和管理 Session 状态的服务
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
export function createNexumSessionService(options: NexumSessionServiceOptions): NexumSessionService {
  const store = options.store
  const directoryValidator = options.directoryValidator ?? { validate: validateNexumDirectory }
  const defaultAgentMode = requireAgentMode(options.defaultAgentMode ?? "build")
  const defaultPromptProfile = options.defaultPromptProfile ?? createNexumPromptProfile()
  const legacyPromptProfile = createNexumPromptProfile()
  const sessionQueues = new Map<string, Promise<void>>()

  const enqueueSessionOperation = <T>(sessionID: string, operation: () => Promise<T>): Promise<T> => {
    const previous = sessionQueues.get(sessionID) ?? Promise.resolve()
    const current = previous.then(operation, operation)
    const settled = current.then(
      () => undefined,
      () => undefined,
    )
    sessionQueues.set(sessionID, settled)
    void settled.then(() => {
      if (sessionQueues.get(sessionID) === settled) sessionQueues.delete(sessionID)
    })
    return current
  }

  const updateModelBindings = (sessionID: string, input: NexumSessionModelUpdateInput): Promise<SessionRecord> => enqueueSessionOperation(sessionID, async () => {
    const current = await store.get(sessionID)
    if (!current) throw new NexumSessionError("session_not_found", "Session 不存在", sessionID)
    if (current.status === "running") throw new NexumSessionError("session_busy", "Session 当前正在运行，不能切换模型", sessionID)
    const normalized = normalizeSessionModelBindings(current)
    const llm = input.llm ?? normalized.modelBindings?.llm
    if (!llm) throw new NexumSessionError("invalid_update", "Session 必须选择 LLM 模型", sessionID)
    const multimodal = "multimodal" in input ? input.multimodal ?? undefined : normalized.modelBindings?.multimodal
    const modelBindings = {
      llm: cloneNexumModelSnapshot(llm),
      ...(multimodal ? { multimodal: cloneNexumModelSnapshot(multimodal) } : {}),
    }
    const next = {
      ...current,
      modelBindings,
      modelSnapshot: cloneNexumModelSnapshot(modelBindings.llm),
      updatedAt: nextSessionTimestamp(current.updatedAt),
    }
    await store.save(next)
    return next
  })

  return {
    async create(input) {
      const trimmedDirectory = input.directory.trim()
      if (!trimmedDirectory) throw new NexumSessionError("invalid_directory", "工作目录不能为空")
      const directory = normalize(trimmedDirectory)
      await directoryValidator.validate(directory)
      const name = normalizeSessionName(input.name, directory)
      const nameSource: NexumSessionNameSource = input.name?.trim() ? "manual" : "default"
      const mode = requireAgentMode(input.mode ?? defaultAgentMode)
      const sessionPrompt = normalizeSessionPrompt(input.sessionPrompt)
      const profile = input.promptProfile
        ?? (options.localeStore ? createNexumPromptProfile(await options.localeStore.get()) : defaultPromptProfile)
      const promptProfile: NexumPromptProfile = { ...profile }
      const modelBindings = input.modelBindings
        ? cloneNexumSessionModelBindings(input.modelBindings)
        : input.modelSnapshot
          ? { llm: cloneNexumModelSnapshot(input.modelSnapshot) }
          : undefined
      const timestamp = new Date().toISOString()
      const session: SessionRecord = {
        sessionID: input.sessionID ?? crypto.randomUUID(),
        name,
        nameSource,
        directory,
        status: "idle",
        mode,
        goalMode: input.goalMode === true,
        promptProfile,
        ...(sessionPrompt ? { sessionPrompt } : {}),
        ...(modelBindings
          ? {
              modelBindings,
              modelSnapshot: cloneNexumModelSnapshot(modelBindings.llm),
            }
          : {}),
        ...(input.extensionContext ? { extensionContext: input.extensionContext } : {}),
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      await store.save(session)
      return session
    },
    list() {
      return store.list().then((sessions) => sessions.map((session) => withDefaultSessionFields(session, legacyPromptProfile)))
    },
    get(sessionID) {
      return store.get(sessionID).then((session) => session ? withDefaultSessionFields(session, legacyPromptProfile) : undefined)
    },
    update(sessionID, input) {
      return enqueueSessionOperation(sessionID, async () => {
        const current = await store.get(sessionID)
        if (!current) {
          throw new NexumSessionError("session_not_found", "Session 不存在", sessionID)
        }
        if (input.name === undefined && input.sessionPrompt === undefined) {
          throw new NexumSessionError("invalid_update", "至少需要更新名称或 Session 提示词", sessionID)
        }
        const name = input.name === undefined ? current.name : requireSessionName(input.name)
        const sessionPrompt =
          input.sessionPrompt === undefined ? current.sessionPrompt : normalizeSessionPrompt(input.sessionPrompt)
        const mode: NexumAgentMode = current.mode === "plan" ? "plan" : "build"
        const next = withSessionPrompt(
          {
            ...current,
            name,
            ...(input.name === undefined ? {} : { nameSource: "manual" as const }),
            mode,
            updatedAt: nextSessionTimestamp(current.updatedAt),
          },
          sessionPrompt,
        )
        await store.save(next)
        return next
      })
    },
    updateGeneratedName(sessionID, nameInput) {
      return enqueueSessionOperation(sessionID, async () => {
        const current = await store.get(sessionID)
        if (!current) {
          throw new NexumSessionError("session_not_found", "Session 不存在", sessionID)
        }
        if (sessionNameSource(current) !== "default") return undefined
        const name = requireSessionName(nameInput)
        const mode: NexumAgentMode = current.mode === "plan" ? "plan" : "build"
        const next = { ...current, name, nameSource: "generated" as const, mode, updatedAt: nextSessionTimestamp(current.updatedAt) }
        await store.save(next)
        return next
      })
    },
    updateModelBindings,
    setModelSnapshot(sessionID, modelSnapshot) {
      return updateModelBindings(sessionID, { llm: modelSnapshot })
    },
    setMode(sessionID, mode) {
      return enqueueSessionOperation(sessionID, async () => {
        const current = await store.get(sessionID)
        if (!current) throw new NexumSessionError("session_not_found", "Session 不存在", sessionID)
        const nextMode = requireAgentMode(mode)
        const currentMode = current.mode === "plan" ? "plan" : "build"
        if (current.status === "running" && currentMode !== nextMode) {
          throw new NexumSessionError("session_busy", "Session 当前正在运行，不能切换 Agent 模式", sessionID)
        }
        if (currentMode === nextMode && current.mode === nextMode) return current
        const next = { ...current, mode: nextMode, updatedAt: nextSessionTimestamp(current.updatedAt) }
        await store.save(next)
        return next
      })
    },
    setGoalMode(sessionID, enabled) {
      return enqueueSessionOperation(sessionID, async () => {
        const current = await store.get(sessionID)
        if (!current) throw new NexumSessionError("session_not_found", "Session 不存在", sessionID)
        const currentGoalMode = current.goalMode === true
        if (currentGoalMode === enabled && current.goalMode !== undefined) return current
        const next = { ...current, goalMode: enabled, updatedAt: nextSessionTimestamp(current.updatedAt) }
        await store.save(next)
        return next
      })
    },
    setStatus(sessionID, status) {
      return enqueueSessionOperation(sessionID, async () => {
        const current = await store.get(sessionID)
        if (!current) {
          throw new NexumSessionError("session_not_found", "Session 不存在", sessionID)
        }
        if (current.status === status) return current
        if (!isAllowedTransition(current.status, status)) {
          throw new NexumSessionError(
            "invalid_transition",
            `Session 状态不能从 ${current.status} 变更为 ${status}`,
            sessionID,
          )
        }
        const mode: NexumAgentMode = current.mode === "plan" ? "plan" : "build"
        const next = { ...current, mode, status, updatedAt: nextSessionTimestamp(current.updatedAt) }
        await store.save(next)
        return next
      })
    },
    delete(sessionID, beforeDelete) {
      if (sessionQueues.has(sessionID)) {
        return Promise.reject(new NexumSessionError("session_busy", "Session 当前存在待处理操作", sessionID))
      }
      return enqueueSessionOperation(sessionID, async () => {
        await assertSessionCanBeDeleted(sessionID, store, options.executionStore)
        if (options.atomicDelete) {
          await options.atomicDelete(sessionID)
          await options.executionStore?.deleteSession(sessionID)
          return
        }
        await beforeDelete?.()
        await options.executionStore?.deleteSession(sessionID)
        await store.delete(sessionID)
      })
    },
  }
}

/**
 * 检查 Session 是否存在仍处于运行状态的执行声明。
 *
 * @param executionStore - 执行声明存储端口
 * @param sessionID - 待检查的 Session 标识
 * @returns 存在活动执行声明时返回 true，否则返回 false
 * @author lvdaxianer@yeah.net
 * @date 2026-12-07
 */
async function hasRunningExecution(
  executionStore: NexumExecutionStore | undefined,
  store: SessionStore,
  sessionID: string,
): Promise<boolean> {
  // 未配置执行存储时没有可检查的持久化执行声明。
  if (!executionStore) return false
  const executions = await executionStore.list()
  const running = executions.filter((execution) => execution.status === "running" && execution.sessionID === sessionID)
  const active = await Promise.all(running.map(async (execution) => {
    const session = await store.get(execution.sessionID)
    if (session?.status === "completed" || session?.status === "failed" || session?.status === "cancelled") {
      await executionStore.settle(execution.executionID, "cancelled")
      return false
    }
    return true
  }))
  return active.some(Boolean)
}

async function assertSessionCanBeDeleted(
  sessionID: string,
  store: SessionStore,
  executionStore: NexumExecutionStore | undefined,
): Promise<void> {
  const current = await store.get(sessionID)
  if (!current) {
    throw new NexumSessionError("session_not_found", "Session 不存在", sessionID)
  }
  if (current.status === "running") {
    throw new NexumSessionError("session_busy", "Session 当前正在运行", sessionID)
  }
  // 活动执行声明存在时拒绝删除，避免数据库清理与后台写入竞争。
  if (await hasRunningExecution(executionStore, store, sessionID)) {
    throw new NexumSessionError("session_busy", "Session 当前存在活动执行", sessionID)
  }
}

function normalizeSessionName(name: string | undefined, directory: string): string {
  const candidate = name?.trim() || basename(directory)
  if (!candidate) {
    throw new NexumSessionError("invalid_name", "Session 名称不能为空")
  }
  return candidate
}

function sessionNameSource(session: SessionRecord): NexumSessionNameSource {
  if (session.nameSource) return session.nameSource
  return session.name === basename(session.directory) ? "default" : "manual"
}

function requireSessionName(name: string): string {
  const candidate = name.trim()
  if (!candidate) {
    throw new NexumSessionError("invalid_name", "Session 名称不能为空")
  }
  return candidate
}

/**
 * 规范化 Session 提示词，并在领域边界拒绝非法输入。
 *
 * @param prompt - 待保存的提示词值
 * @returns 非空且未超限的提示词，或未设置
 * @author lvdaxianer@yeah.net
 * @date 2026-12-04
 */
function normalizeSessionPrompt(prompt: unknown): string | undefined {
  if (prompt === null || prompt === undefined) return undefined
  if (typeof prompt !== "string") throw new NexumSessionError("invalid_prompt", "Session 提示词必须是字符串")
  if (!prompt.trim()) return undefined
  if (prompt.length > MAX_SESSION_PROMPT_LENGTH) {
    throw new NexumSessionError("invalid_prompt", `Session 提示词不能超过 ${MAX_SESSION_PROMPT_LENGTH} 个字符`)
  }
  return prompt
}

/**
 * 在 Session 快照中设置或移除会话提示词。
 *
 * @param session - 当前 Session 快照
 * @param sessionPrompt - 规范化后的会话提示词
 * @returns 更新后的 Session 快照
 * @author lvdaxianer@yeah.net
 * @date 2026-12-04
 */
function withSessionPrompt(session: SessionRecord, sessionPrompt: string | undefined): SessionRecord {
  if (sessionPrompt !== undefined) return { ...session, sessionPrompt }
  const { sessionPrompt: _sessionPrompt, ...withoutPrompt } = session
  return withoutPrompt
}

function normalizeSessionModelBindings(session: SessionRecord): SessionRecord {
  const modelBindings = session.modelBindings ?? (session.modelSnapshot ? { llm: session.modelSnapshot } : undefined)
  if (!modelBindings) return session
  return {
    ...session,
    modelBindings: cloneNexumSessionModelBindings(modelBindings),
    modelSnapshot: cloneNexumModelSnapshot(modelBindings.llm),
  }
}

function cloneNexumSessionModelBindings(bindings: NexumSessionModelBindings): NexumSessionModelBindings {
  return {
    llm: cloneNexumModelSnapshot(bindings.llm),
    ...(bindings.multimodal ? { multimodal: cloneNexumModelSnapshot(bindings.multimodal) } : {}),
  }
}

function cloneNexumModelSnapshot(snapshot: NexumModelSnapshot): NexumModelSnapshot {
  return {
    ...snapshot,
    capabilities: [...snapshot.capabilities],
    ...(snapshot.inputModalities ? { inputModalities: [...snapshot.inputModalities] } : {}),
    ...(snapshot.outputModalities ? { outputModalities: [...snapshot.outputModalities] } : {}),
  }
}

function requireAgentMode(mode: string): NexumAgentMode {
  if (mode !== "plan" && mode !== "build") {
    throw new NexumSessionError("invalid_mode", "Agent 模式必须是 plan 或 build")
  }
  return mode
}

function withDefaultSessionFields(session: SessionRecord, legacyPromptProfile: NexumPromptProfile): SessionRecord {
  const normalized = normalizeSessionModelBindings(session)
  const mode = normalized.mode === "plan" ? "plan" : "build"
  const goalMode = normalized.goalMode === true
  const promptProfile = normalized.promptProfile ?? { ...legacyPromptProfile }
  if (normalized.mode === mode && normalized.goalMode === goalMode && normalized.promptProfile === promptProfile) return normalized
  return { ...normalized, mode, goalMode, promptProfile }
}

function nextSessionTimestamp(previous: string): string {
  const current = Date.now()
  const previousTime = Date.parse(previous)
  return new Date(Math.max(current, Number.isNaN(previousTime) ? current : previousTime + 1)).toISOString()
}

/** 贯穿一次 Agent run 的可选关联上下文。 */
export interface NexumExecutionContext {
  readonly requestId?: string
  readonly traceId?: string
  readonly workflowId?: string
  readonly executionID?: string
  /** Runtime 内部控制是否为当前用户目标创建/执行 GoalRun；子代理由自己的 completion gate 收敛。 */
  readonly goalSupervisor?: boolean
  /** Continuation-only runtime state that is injected into the next model call without persistence. */
  readonly continuationHint?: string
  readonly promptID?: string
}

/** Coding Loop 的一次 Prompt 输入。 */
export interface NexumCodingLoopInput extends NexumExecutionContext {
  readonly sessionID: string
  readonly text: string
  /** HTTP admission 预分配的稳定执行身份；缺省时由 Coding Loop 生成。 */
  readonly executionID?: string
  readonly skills?: readonly NexumSkillReference[]
  readonly attachments?: readonly ModelInputAttachment[]
  readonly attachmentResources?: readonly NexumAttachmentResourceRef[]
  readonly toolCatalog?: NexumToolCatalog
}

/** Admission 阶段完成后的规范化 Prompt 输入。 */
export interface NexumPreparedPrompt extends NexumExecutionContext {
  readonly text: string
  readonly skills?: readonly NexumSkillReference[]
  readonly attachments?: readonly ModelInputAttachment[]
  readonly attachmentSummaries?: readonly NexumAttachmentSummary[]
  readonly attachmentResources?: readonly NexumAttachmentResourceRef[]
  readonly toolCatalog?: NexumToolCatalog
}

/** 在 Session 状态变更前准备用户 Prompt 的端口。 */
export interface NexumPromptPreparer {
  readonly prepare: (input: NexumCodingLoopInput) => Promise<NexumPreparedPrompt>
}

/** Coding Loop 的可替换运行依赖。 */
export interface NexumCodingLoopOptions {
  readonly model: ModelPort
  /** Session 存在安全模型快照时，按角色解析本次 Run 的具体模型。 */
  readonly modelRuntime?: NexumModelRuntimePort
  readonly tool: ToolPort
  readonly permission: PermissionPort
  /** 可选的工作空间/文件存储空间分类器；正式 Application 默认注入。 */
  readonly resourceSpace?: NexumResourceSpacePort
  readonly sessions: NexumSessionService
  readonly events: EventSink
  readonly messageStore: MessageStore
  readonly promptPreparer?: NexumPromptPreparer
  /** 可选的 Loop 生命周期扩展端口；扩展结果只影响当前运行时上下文。 */
  readonly loopHooks?: NexumLoopHookPort
  readonly attachmentInterpreter?: NexumAttachmentInterpreter
  readonly executionStore?: NexumExecutionStore
  readonly executionJournal?: NexumExecutionJournalStore
  readonly promptQueue?: NexumPromptQueueStore
  readonly tools?: readonly ModelToolDefinition[]
  readonly toolCatalog?: NexumToolCatalogResolver
  readonly contextCompaction?: ContextCompactionPort
  readonly projectContext?: ProjectContextPort
  readonly question?: NexumQuestionPort
  readonly goalStore?: NexumGoalStore
  readonly goalVerifier?: NexumGoalVerifier
  readonly skills?: NexumSkillInvocationPort
  readonly plugins?: NexumPluginInvocationPort
  /** 每次模型调用前临时注入的默认角色提示词，不写入 Session 历史。 */
  readonly rolePrompt?: NexumRolePromptStore
  /** 可选的模型快照可用性校验；快照不可用时禁止 fallback。 */
  readonly modelSnapshotPort?: NexumModelSnapshotPort
  /** 发送给上游的输入 token 安全上限；未配置时使用模型容量或 Core fallback。 */
  readonly requestContextBudget?: number
  /** 模型可见的全部工具结果 token 上限。 */
  readonly toolResultTokenBudget?: number
  /** 模型可见的单个工具结果 token 上限。 */
  readonly singleToolResultTokenLimit?: number
  readonly compactionThreshold?: number
  readonly compactionKeepRecent?: number
  readonly maxSteps?: number
  readonly maxModelRetries?: number
  readonly retryDelayMs?: number
  readonly maxRetryDelayMs?: number
  /** 单次模型增量等待的最大毫秒数；0 或省略表示不启用该边界。 */
  readonly modelTimeoutMs?: number
  /** 首个有效模型增量等待的最大毫秒数；0 或省略复用 modelTimeoutMs。 */
  readonly firstTokenTimeoutMs?: number
  /** 取消等待活动运行本地结算的最大毫秒数；0 表示使用默认值。 */
  readonly cancelSettleTimeoutMs?: number
  /** 单次工具执行等待的最大毫秒数；省略使用安全默认值，0 表示关闭该边界。 */
  readonly toolTimeoutMs?: number
  /** 一次 Coding Loop 运行的总最大毫秒数；0 或省略表示不启用该边界。 */
  readonly runTimeoutMs?: number
  /** 父 Agent 进入子代理编排态后暂缓总超时，由子代理协调器负责收敛 child。 */
  readonly shouldDeferRunTimeout?: (sessionID: string) => boolean | Promise<boolean>
  /** 当前回合产出完成但持久化编排仍未收敛时，暂缓 Session 终态。 */
  readonly shouldDeferTerminal?: (sessionID: string, executionID?: string) => boolean | Promise<boolean>
  /** 由工具自身生命周期负责收敛的长任务工具，不使用通用工具超时。 */
  readonly isLongRunningTool?: (request: ToolRequest) => boolean
  /** 模型无增量输出时仍向交互层发送思考心跳；设为 0 可关闭。 */
  readonly thinkingHeartbeatMs?: number
  readonly maxOutputContinuations?: number
  readonly maxRecoveryAttempts?: number
  /** 恢复持久化执行前确认其所属 Session 树仍允许继续。 */
  readonly isRecoveryAllowed?: (sessionID: string) => Promise<boolean>
  /** 发布父 Session 终态事件前等待其直接子代理收敛。 */
  readonly beforeTerminal?: (input: { readonly sessionID: string; readonly reason: NexumCodingLoopTerminalReason }) => Promise<void>
}

/** 单 Agent Nexum Coding Loop。 */
export interface NexumCodingLoop {
  readonly run: (input: NexumCodingLoopInput) => Promise<SessionRecord>
  readonly start?: (input: NexumCodingLoopInput) => NexumCodingLoopStart
  readonly canContinue?: (sessionID: string) => Promise<boolean>
  readonly continueStart?: (sessionID: string, context?: NexumExecutionContext) => Promise<NexumCodingLoopContinueStart>
  readonly continue?: (sessionID: string) => Promise<SessionRecord>
  readonly cancel: (sessionID: string) => Promise<SessionRecord>
  readonly listPrompts?: (sessionID: string) => Promise<readonly NexumPromptQueueItem[]>
  readonly steer?: (input: NexumPromptQueueEnqueueInput) => Promise<NexumPromptQueueItem>
  readonly cancelPrompt?: (promptID: string) => Promise<NexumPromptQueueItem>
  readonly recover?: () => Promise<readonly NexumExecutionRecord[]>
}

type NexumCodingLoopExecutionInput =
  | (NexumPreparedPrompt & { readonly sessionID: string; readonly executionID?: string; readonly modelBindings?: NexumRunModelSnapshot })
  | (NexumExecutionContext & Pick<NexumCodingLoopInput, "toolCatalog" | "attachmentResources"> & { readonly sessionID: string; readonly mode: "continue" | "recovery"; readonly executionID: string; readonly modelBindings?: NexumRunModelSnapshot })

type NexumCodingLoopStartInput =
  | (NexumCodingLoopInput & { readonly executionID?: string })
  | { readonly sessionID: string; readonly mode: "continue" | "recovery"; readonly executionID: string; readonly modelBindings?: NexumRunModelSnapshot }

/** 用于在 HTTP admission 与异步执行之间保持同一 Session 的运行占用。 */
export type NexumCodingLoopStart =
  | {
      readonly accepted: true
      readonly admission: Promise<SessionRecord>
      readonly promise: Promise<SessionRecord>
      readonly queued?: boolean
      readonly promptID?: string
    }
  | { readonly accepted: false }

/**
 * Continue admission 的稳定失败原因。
 */
export type NexumCodingLoopContinueStart =
  | { readonly accepted: true; readonly admission: Promise<SessionRecord>; readonly promise: Promise<SessionRecord> }
  | { readonly accepted: false; readonly reason: "session_busy" | "not_continuable" }

/**
 * 创建最小单 Agent Coding Loop。
 *
 * 每次工具调用都会先经过 PermissionPort；被允许后执行工具，
 * 再把工具结果作为下一次 ModelPort 输入继续运行。
 *
 * @param options - 模型、工具、权限、Session 和事件端口
 * @returns 可执行一次 Prompt 的 Coding Loop
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
export function createNexumCodingLoop(options: NexumCodingLoopOptions): NexumCodingLoop {
  const maxSteps = options.maxSteps
  const maxOutputContinuations = Math.max(1, options.maxOutputContinuations ?? 8)
  const maxRecoveryAttempts = Math.max(1, Math.floor(options.maxRecoveryAttempts ?? 3))
  const toolTimeoutMs =
    options.toolTimeoutMs === 0 ? undefined : (normalizeTimeout(options.toolTimeoutMs) ?? DEFAULT_TOOL_TIMEOUT_MS)
  const messageStore = options.messageStore
  const activeRuns = new Map<string, ActiveRun>()
  const queuedWaiters = new Map<string, { readonly resolve: (session: SessionRecord) => void; readonly reject: (error: unknown) => void }>()
  const queueDrainPromises = new Map<string, Promise<void>>()
  const sessionAdmissionEpochs = new Map<string, number>()
  const continuationAdmissions = new Set<string>()
  const goalRecoveryTimers = new Map<string, ReturnType<typeof setTimeout>>()
  const goalRecoveryStates = new Map<string, GoalRecoveryState>()
  const sessionSequences = new Map<string, number>()
  const sessionSequenceSeeds = new Map<string, Promise<void>>()
  let recoveryPromise: Promise<readonly NexumExecutionRecord[]> | undefined
  const goalContinuationHint = "目标已获得执行授权，立即按计划继续，不要等待再次确认。"

  const scheduleGoalRecovery = (
    sessionID: string,
    executionID?: string,
    continuationHint?: string,
    context?: Pick<NexumExecutionContext, "requestId" | "traceId" | "workflowId">,
  ): void => {
    if (goalRecoveryTimers.has(sessionID)) return
    const timer = setTimeout(() => {
      goalRecoveryTimers.delete(sessionID)
      void (async () => {
        const session = await options.sessions.get(sessionID)
        if (!session || session.goalMode !== true || session.status !== "idle") return
        const canContinueGoal = await canContinue(sessionID)
          || Boolean(options.executionJournal && (await readLatestNexumGoalRun(options.executionJournal, sessionID))?.state === "active")
        if (!canContinueGoal) return
        if (executionID && options.executionStore) {
          const execution = await options.executionStore.get(executionID)
          if (execution && execution.attempt >= Math.min(execution.maxAttempts, maxRecoveryAttempts)) {
            await options.executionStore.settle(executionID, "recovery_exhausted", "attempt_limit")
            await options.sessions.setStatus(sessionID, "failed")
            return
          }
        }
        const started = start({
          sessionID,
          mode: executionID ? "recovery" : "continue",
          executionID: executionID ?? crypto.randomUUID(),
          ...(continuationHint ? { continuationHint } : {}),
          ...(context?.requestId ? { requestId: context.requestId } : {}),
          ...(context?.traceId ? { traceId: context.traceId } : {}),
          ...(context?.workflowId ? { workflowId: context.workflowId } : {}),
        })
        if (started.accepted) {
          void started.promise.catch(() => undefined)
          return
        }
        scheduleGoalRecovery(sessionID, executionID, continuationHint, context)
      })().catch(() => scheduleGoalRecovery(sessionID, executionID, continuationHint, context))
    }, 50)
    goalRecoveryTimers.set(sessionID, timer)
  }

  /**
   * 首次为 Session 发布事件前读取 EventSink 已有的最后序号，跨服务重启延续编号。
   *
   * 同一 Session 只读取一次，并发调用共享同一 Promise 并保持同步递增的原子性。
   *
   * @param sessionID - 目标 Session
   * @returns 读取完成的 Promise
   * @author lvdaxianer@yeah.net
   * @date 2026-11-22
   */
  const seedSessionSequence = (sessionID: string): Promise<void> => {
    const seeded = sessionSequenceSeeds.get(sessionID)
    if (seeded) return seeded
    const seed = Promise.resolve(options.events.lastSequence?.(sessionID)).then((lastSequence) => {
      if (typeof lastSequence !== "number" || !Number.isFinite(lastSequence)) return
      if (lastSequence > (sessionSequences.get(sessionID) ?? 0)) sessionSequences.set(sessionID, lastSequence)
    })
    sessionSequenceSeeds.set(sessionID, seed)
    return seed
  }

  const execute = async (input: NexumCodingLoopExecutionInput, runState: ActiveRun) => {
    const executionID = runState.executionID
    const startedAt = Date.now()
    let runModel = options.model
    let runModelBindings: NexumRunModelSnapshot | undefined
    let eventCount = 0
    const runID = executionID
    const appendJournal = async (type: NexumExecutionJournalFactType, data?: Record<string, unknown>): Promise<void> => {
      await options.executionJournal?.append({
        sessionID: input.sessionID,
        executionID,
        type,
        ...(data ? { data } : {}),
      }).catch(() => undefined)
    }
    let settled = false
    /** 本轮模型用量累计：随 run.usage 在结算时上报。 */
    let runPromptTokens = 0
    let runCompletionTokens = 0
    let runModelCalls = 0
    let runEstimatedPromptTokens = 0
    let latestContextEstimate: NexumContextTokenEstimate | undefined
    let modelMessages: ModelMessage[] = []
    let loopRuntimeMessages: ModelMessage[] = []
    let goalContinuation: { readonly summary: string; readonly schedule: boolean; readonly terminal: "idle" | "failed" } | undefined
    let goalVerifiedCompletion = false
    let preserveGoalRecoveryState = false
    let prompt: ModelPrompt = { sessionID: input.sessionID, text: "", messages: [] }
    const context = {
      ...(input.requestId ? { requestId: input.requestId } : {}),
      ...(input.traceId ? { traceId: input.traceId } : {}),
      ...(input.workflowId ? { workflowId: input.workflowId } : {}),
      ...(input.promptID ? { promptID: input.promptID } : {}),
    }
    const contextualLifecycle = Object.keys(context).length > 0
    /**
     * 将原始异常转换为携带本次运行链路身份的安全错误信息。
     */
    const createLifecycleError = (
      error: unknown,
      code?: "NEXUM_MODEL_UNAVAILABLE" | "NEXUM_RUN_CANCELLED" | "NEXUM_RUN_TIMEOUT",
      phase?: "cancel" | "execute",
    ): NexumErrorInfo => toNexumErrorInfo(error, {
      ...(code || error instanceof NexumModelResolutionError ? { code: code ?? "NEXUM_MODEL_UNAVAILABLE" } : {}),
      ...(phase ? { phase } : {}),
      ...(input.requestId ? { requestId: input.requestId } : {}),
      ...(input.traceId ? { traceId: input.traceId } : {}),
      runID,
      executionID,
    })
    const publish = async (type: string, data?: Record<string, unknown>) => {
      eventCount += 1
      const event = {
        eventID: crypto.randomUUID(),
        runID,
        executionID,
        sessionID: input.sessionID,
        type,
        occurredAt: new Date().toISOString(),
        ...context,
        data,
      }
      if (options.events.append) {
        await options.events.append(event)
        return
      }
      if (options.events.nextSequence) {
        await options.events.publish({
          ...event,
          sequence: await options.events.nextSequence(input.sessionID),
        })
        return
      }
      await seedSessionSequence(input.sessionID)
      const sequence = (sessionSequences.get(input.sessionID) ?? 0) + 1
      sessionSequences.set(input.sessionID, sequence)
      await options.events.publish({
        ...event,
        sequence,
      })
    }
    let currentPhase: NexumRunPhase | undefined
    let currentPhaseStep: number | undefined
    const publishPhase = async (phase: NexumRunPhase, step?: number): Promise<void> => {
      if (currentPhase === phase && currentPhaseStep === step) return
      currentPhase = phase
      currentPhaseStep = step
      await publish("run.phase", {
        executionID,
        phase,
        ...(step !== undefined ? { step } : {}),
      }).catch(() => undefined)
    }
    const runLoopHook = async (hookInput: NexumLoopHookInput): Promise<NexumLoopHookResult | undefined> => {
      try {
        return await options.loopHooks?.run(hookInput)
      } catch {
        await publish("loop-hook.failed", { phase: hookInput.phase })
        return undefined
      }
    }
    const applyLoopHookResult = (result: NexumLoopHookResult | undefined): void => {
      if (!result?.runtimeMessages || result.runtimeMessages.length === 0) return
      loopRuntimeMessages = [...loopRuntimeMessages, ...result.runtimeMessages]
    }
    const beforeTerminal = async (reason: NexumCodingLoopTerminalReason): Promise<boolean> => {
      const result = await runLoopHook({
        phase: "before.terminal",
        sessionID: input.sessionID,
        runID,
        executionID,
        messages: modelMessages,
        signal: runState.controller.signal,
      })
      applyLoopHookResult(result)
      await options.beforeTerminal?.({ sessionID: input.sessionID, reason })
      if (reason !== "completed") return false
      const currentSession = await options.sessions.get(input.sessionID)
      const goalRun = runState.goalRunID && options.executionJournal
        ? await readLatestNexumGoalRun(options.executionJournal, input.sessionID)
        : undefined
      if (goalRun && currentSession?.goalMode === true && input.goalSupervisor !== false) {
        const pendingOrchestration = Boolean(await options.shouldDeferTerminal?.(input.sessionID, executionID))
        let verification: NexumGoalVerificationObservation = {
          status: "incomplete",
          summary: pendingOrchestration ? "编排子任务仍在执行" : "尚未收集到目标验收结果",
          evidence: [],
        }
        let goalDecision: NexumGoalTerminalDecision = "none"
        const goalBefore = options.goalStore
          ? (await options.goalStore.list(input.sessionID)).find((item) => item.status === "created" || item.status === "active")
          : undefined
        // Goal mode alone is an execution policy. Without a persistent Goal,
        // frozen criteria, or pending orchestration there is no acceptance
        // boundary to supervise, so a plain answer may complete normally.
        if (!goalBefore && goalRun.criteria.length === 0 && !pendingOrchestration) return false
        try {
          goalDecision = await verifyNexumGoalTerminal({
            goalStore: options.goalStore,
            verifier: options.goalVerifier,
            sessionID: input.sessionID,
            executionID,
            messages: modelMessages,
            signal: runState.controller.signal,
          })
          const goalAfter = goalBefore && options.goalStore ? await options.goalStore.get(goalBefore.goalID) : undefined
          verification = goalDecision === "passed"
            ? { status: "passed", summary: goalAfter?.verification?.summary ?? "目标验收通过", evidence: goalAfter?.verification?.evidence ?? [] }
            : goalDecision === "none"
              ? verification
              : { status: "incomplete", summary: goalDecision.summary, evidence: goalAfter?.verification?.evidence ?? [], recoverable: true }
        } catch (error) {
          verification = {
            status: "failed",
            summary: error instanceof Error ? error.message : "目标验收失败",
            evidence: [],
            recoverable: false,
          }
        }
        const criteria = goalRun.criteria.map((criterion) => ({
          ...criterion,
          status: verification.status === "passed" ? "passed" as const : verification.status === "failed" ? "failed" as const : "pending" as const,
        }))
        const observation = {
          fingerprint: createGoalObservationFingerprint({ pendingOrchestration, verification, criteria }),
          cancelled: false,
          pendingOrchestration,
          activeChildren: pendingOrchestration ? 1 : 0,
          verification,
        }
        const decision = decideNexumGoalSupervisor({
          goalRunID: goalRun.goalRunID,
          criteria,
          observation,
          previousFingerprint: goalRun.lastFingerprint ?? "",
          noProgressCount: goalRun.noProgressCount,
        })
        if (verification.evidence.length > 0) {
          await appendJournal("goal.evidence.recorded", {
            goalRunID: goalRun.goalRunID,
            evidence: verification.evidence,
          })
        }
        await appendJournal("goal.decision", {
          goalRunID: goalRun.goalRunID,
          decision: decision.type,
          fingerprint: observation.fingerprint,
          noProgressCount: "noProgressCount" in decision ? decision.noProgressCount : 0,
        })
        if (decision.type === "completed") {
          goalVerifiedCompletion = true
          return false
        }
        goalContinuation = {
          summary: verification.summary,
          schedule: decision.type === "continue" || decision.type === "recover",
          terminal: decision.type === "blocked" ? "failed" : "idle",
        }
        return true
      }
      const goalDecision = await verifyNexumGoalTerminal({
        goalStore: options.goalStore,
        verifier: options.goalVerifier,
        sessionID: input.sessionID,
        executionID,
        messages: modelMessages,
        signal: runState.controller.signal,
      })
      if (goalDecision !== "none" && goalDecision !== "passed") {
        goalContinuation = { summary: goalDecision.summary, schedule: true, terminal: "idle" }
        return true
      }
      return Boolean(await options.shouldDeferTerminal?.(input.sessionID, executionID))
    }
    const publishSettled = async (
      result: "completed" | "failed" | "cancelled" | "timeout" | "recovery_waiting",
      data?: Record<string, unknown>,
    ) => {
      if (settled) return
      settled = true
      await publishPhase("settling", currentPhaseStep)
      await publishRunUsage().catch(() => undefined)
      await publish("run.settled", {
        result,
        ...(runModelBindings ? { modelBindings: runModelBindings } : {}),
        ...(data?.failureCode ? { failureCode: data.failureCode } : {}),
        ...(data?.failureFingerprint ? { failureFingerprint: data.failureFingerprint } : {}),
        ...(data?.error ? { error: data.error } : {}),
        ...(data?.primaryError ? { primaryError: data.primaryError } : {}),
        ...(data?.recoveryError ? { recoveryError: data.recoveryError } : {}),
        ...(typeof data?.recoveryAttempt === "number" ? { recoveryAttempt: data.recoveryAttempt } : {}),
        ...(typeof data?.recoveryExhausted === "boolean" ? { recoveryExhausted: data.recoveryExhausted } : {}),
        ...(contextualLifecycle && typeof data?.continuationAvailable === "boolean" ? { continuationAvailable: data.continuationAvailable } : {}),
      })
    }
    /** 结算前回报本轮模型用量与上下文估算体量；遥测失败不影响结算。 */
    const publishRunUsage = async () => {
      const contextEstimate = latestContextEstimate ?? resolveNexumContextTokenEstimator(runModel.estimateContextTokens)(prompt)
      await publish("run.usage", {
        modelCalls: runModelCalls,
        ...(runModelBindings ? { modelBindings: runModelBindings } : {}),
        ...(runPromptTokens > 0 ? { promptTokens: runPromptTokens } : {}),
        ...(runCompletionTokens > 0 ? { completionTokens: runCompletionTokens } : {}),
        ...(contextEstimate
          ? {
              contextTokens: contextEstimate.inputTokens,
              contextTokenSource: contextEstimate.source,
              contextTokenConfidence: contextEstimate.confidence,
              contextTokenBreakdown: contextEstimate.breakdown,
            }
          : {}),
        ...(runEstimatedPromptTokens > 0 ? { estimatedPromptTokens: runEstimatedPromptTokens } : {}),
        ...(runPromptTokens > 0 && runEstimatedPromptTokens > 0 ? { promptTokenDelta: runPromptTokens - runEstimatedPromptTokens } : {}),
      })
    }
    const publishTerminalEvents = async (
      type: string,
      data: Record<string, unknown> | undefined,
      result: "completed" | "failed" | "cancelled" | "timeout",
    ) => {
      await publishPhase("settling", currentPhaseStep)
      await appendJournal(result === "completed" ? "execution.completed" : result === "cancelled" ? "execution.cancelled" : "execution.failed", result === "timeout" ? { errorCode: "timeout" } : undefined)
      if (contextualLifecycle) {
        const timeoutMs = normalizeTimeout(options.runTimeoutMs)
        const summaryData = {
          ...data,
          ...(timeoutMs !== undefined ? { timeoutMs } : {}),
          elapsedMs: Date.now() - startedAt,
          eventCount,
          terminalState: result,
        }
        const terminalType = result === "timeout" ? "run.timeout" : `run.${result}`
        await publish(terminalType, summaryData)
        if (type !== "session.completed") await publish(type, summaryData)
        await publishSettled(result, summaryData)
        if (type === "session.completed") return publish("session.completed")
        return
      }
      const sessionEvent = await publish(type, data).then(
        () => ({ ok: true as const }),
        (error) => ({ ok: false as const, error }),
      )
      const settledEvent = await publishSettled(result, data).then(
        () => ({ ok: true as const }),
        (error) => ({ ok: false as const, error }),
      )
      if (!sessionEvent.ok) return sessionEvent
      return settledEvent
    }

    const deferCompletedTerminal = async (): Promise<SessionRecord> => {
      const continuationAvailable = await canContinue(input.sessionID)
      const data = goalContinuation
        ? { recovery: "goal_supervisor", reason: goalContinuation.terminal === "failed" ? "unrecoverable_failure" : goalContinuation.schedule ? "verification_incomplete" : "no_progress", summary: goalContinuation.summary, continuationAvailable }
        : { recovery: "orchestration_waiting", reason: "required_children_active", continuationAvailable }
      if (goalContinuation?.terminal === "failed") {
        goalContinuation = undefined
        await publishTerminalEvents("session.failed", data, "failed")
        await settleExecution(executionID, "failed")
        return options.sessions.setStatus(input.sessionID, "failed")
      }
      await publish("session.recovery.pending", data)
      await publishSettled("recovery_waiting", data)
      await settleExecution(executionID, "recovery_waiting")
      if (goalContinuation?.schedule) {
        goalContinuation = undefined
        scheduleGoalRecovery(input.sessionID, executionID, goalContinuationHint, {
          ...(input.requestId ? { requestId: input.requestId } : {}),
          ...(input.traceId ? { traceId: input.traceId } : {}),
          ...(input.workflowId ? { workflowId: input.workflowId } : {}),
        })
      }
      goalContinuation = undefined
      return options.sessions.setStatus(input.sessionID, "idle")
    }

    try {
      const session = await options.sessions.get(input.sessionID).catch((error) => {
        if (activeRuns.get(input.sessionID) === runState) activeRuns.delete(input.sessionID)
        throw error
      })
      if (!session) {
        if (activeRuns.get(input.sessionID) === runState) activeRuns.delete(input.sessionID)
        throw new NexumSessionError("session_not_found", "Session 不存在", input.sessionID)
      }
      const normalizedSession = normalizeSessionModelBindings(session)
      runModelBindings = ("modelBindings" in input ? input.modelBindings : undefined) ?? normalizedSession.modelBindings
      const runModelSnapshot = runModelBindings?.llm
      if (contextualLifecycle) {
        await publish("session.started")
        await publish("run.started", runModelBindings ? { modelBindings: runModelBindings } : undefined)
      }
      await publishPhase("preparing", 1)
      if (runModelSnapshot && options.modelSnapshotPort) {
        const resolved = await options.modelSnapshotPort.resolve(runModelSnapshot)
        if (!resolved.available) {
          throw new NexumModelResolutionError("model_unavailable", "Session 固定的模型配置当前不可用")
        }
      }
      if (runModelSnapshot && options.modelRuntime) {
        runModel = await options.modelRuntime.resolve({ role: "llm", snapshot: runModelSnapshot })
      }
      await appendJournal("execution.started")
      const agentMode = session.mode === "plan" ? "plan" : "build"
      let toolDefinitions: readonly ModelToolDefinition[] | undefined

      const history = (await messageStore.load(input.sessionID)).map(sanitizeCanonicalMessage)
      const continuation = "mode" in input && (input.mode === "continue" || input.mode === "recovery")
      const lastMessage = history.at(-1)
      if (continuation && (!lastMessage || (lastMessage.role !== "user" && lastMessage.role !== "tool")) && !input.continuationHint?.trim()) {
        throw new NexumRunError("not_continuable", "Session 没有可继续的上下文", input.sessionID)
      }
      const promptText = "mode" in input ? (input.continuationHint ?? lastMessage?.content ?? "") : input.text
      const promptSkills = "mode" in input ? (lastMessage?.role === "user" ? lastMessage.skills ?? [] : []) : input.skills ?? []
      const promptAttachmentSummaries =
        "mode" in input
          ? (lastMessage?.role === "user" ? lastMessage.attachmentSummaries ?? [] : [])
          : input.attachmentSummaries ?? summarizeRuntimeAttachments(input.attachments)
      const promptAttachmentResources =
        "mode" in input
          ? (lastMessage?.role === "user" ? lastMessage.attachmentResources ?? [] : [])
          : input.attachmentResources ?? []
      const promptAttachments = "mode" in input ? undefined : input.attachments
      if (continuation && !promptText.trim()) {
        throw new NexumRunError("not_continuable", "Session 没有可继续的上下文", input.sessionID)
      }
    // canonicalHistory 只保存需要跨 Prompt 恢复的消息；modelMessages 在其基础上临时注入 skill 与项目上下文。
    let canonicalHistory: ModelMessage[] = continuation
      ? [...history]
      : [
          ...history,
          {
            role: "user",
            content: promptText,
            ...(promptSkills.length > 0 ? { skills: promptSkills } : {}),
            ...(promptAttachments && promptAttachments.length > 0 ? { attachments: promptAttachments } : {}),
            ...(promptAttachmentSummaries.length > 0 ? { attachmentSummaries: promptAttachmentSummaries } : {}),
            ...(promptAttachmentResources.length > 0 ? { attachmentResources: promptAttachmentResources } : {}),
          },
        ]
    modelMessages = [...canonicalHistory]
    let skillSystemMessages: readonly ModelMessage[] = []
    const temporarySourceIDs = new Set<string>()
    prompt = {
      sessionID: input.sessionID,
      text: promptText,
      messages: modelMessages,
    }
    let persistedCanonicalHistory: readonly ModelMessage[] = [...history]
    const persist = async () => {
      const append = messageStore.append
      const canAppend = append &&
        persistedCanonicalHistory.length <= canonicalHistory.length &&
        persistedCanonicalHistory.every((message, index) => JSON.stringify(message) === JSON.stringify(canonicalHistory[index]))
      if (canAppend) {
        for (const message of canonicalHistory.slice(persistedCanonicalHistory.length)) {
          await append(input.sessionID, message)
        }
        persistedCanonicalHistory = [...canonicalHistory]
        return
      }
      await messageStore.save(input.sessionID, canonicalHistory)
      persistedCanonicalHistory = [...canonicalHistory]
    }
    const appendCanonical = (added: readonly ModelMessage[]) => {
      canonicalHistory = [...canonicalHistory, ...added]
      modelMessages = [...modelMessages, ...added]
    }
    /** 只用于本轮模型请求：临时注入 skill 与项目上下文，不影响落盘历史。 */
    const injectTemporaryContext = async (history: readonly ModelMessage[]): Promise<ModelMessage[]> => {
      const continuationHistory = continuation && input.continuationHint?.trim()
        ? [
            ...history,
            {
              role: "user" as const,
              source: "runtime" as const,
              sourceID: "runtime:continuation-hint",
              content: input.continuationHint,
            },
          ]
        : history
      if (continuationHistory !== history) temporarySourceIDs.add("runtime:continuation-hint")
      const productSystemMessages = [{
        role: "system" as const,
        content: NEXUM_PRODUCT_CONTEXT,
        sourceID: NEXUM_PRODUCT_CONTEXT_SOURCE_ID,
      }]
      const rolePrompt = options.rolePrompt ? await options.rolePrompt.get() : undefined
      const defaultRolePrompt = rolePrompt?.source === "custom" ? await loadNexumDefaultRolePrompt() : rolePrompt?.prompt
      const roleSystemMessages = defaultRolePrompt
        ? [
            { role: "system" as const, content: defaultRolePrompt, sourceID: "runtime:default-role" },
            ...(rolePrompt?.source === "custom" ? [{ role: "system" as const, content: rolePrompt.prompt, sourceID: "runtime:custom-role" }] : []),
          ]
        : []
      const sessionSystemMessages = session.sessionPrompt?.trim()
        ? [{ role: "system" as const, content: session.sessionPrompt, sourceID: "session:prompt" }]
        : []
      const languageProfile = session.promptProfile ?? createNexumPromptProfile()
      const languageSystemMessages = [{
        role: "system" as const,
        content: languageProfile.systemPrompt,
        sourceID: NEXUM_LANGUAGE_PROFILE_SOURCE_ID,
      }]
      const agentModePrompt = agentMode === "plan"
        ? renderNexumPromptTemplate(
            await loadNexumPromptResource(
              new URL("./prompts/agent-mode-plan.txt", import.meta.url),
              NEXUM_PROMPT_RESOURCE_FALLBACK,
            ),
            { sessionID: input.sessionID },
          )
        : undefined
      const agentModeMessages = agentModePrompt
        ? [{
            role: "system" as const,
            content: agentModePrompt,
            sourceID: "runtime:agent-mode",
          }]
        : []
      const goalModePrompt = session.goalMode
        ? await loadNexumPromptResource(
            new URL("./prompts/goal-mode.txt", import.meta.url),
            "目标模式：持续推进原始目标；阶段性计划、部分完成、等待中的工作或模型自称完成都不是终点。只有目标成功或不可恢复失败时才结束。",
          )
        : undefined
      const goalModeMessages = goalModePrompt
        ? [{
            role: "system" as const,
            content: goalModePrompt,
            sourceID: "runtime:goal-mode",
          }]
        : []
      for (const message of productSystemMessages) {
        if (message.sourceID) temporarySourceIDs.add(message.sourceID)
      }
      for (const message of roleSystemMessages) {
        if (message.sourceID) temporarySourceIDs.add(message.sourceID)
      }
      for (const message of sessionSystemMessages) {
        if (message.sourceID) temporarySourceIDs.add(message.sourceID)
      }
      for (const message of languageSystemMessages) {
        if (message.sourceID) temporarySourceIDs.add(message.sourceID)
      }
      for (const message of agentModeMessages) {
        if (message.sourceID) temporarySourceIDs.add(message.sourceID)
      }
      for (const message of goalModeMessages) {
        if (message.sourceID) temporarySourceIDs.add(message.sourceID)
      }
      for (const message of skillSystemMessages) {
        if (message.role === "system" && message.sourceID) temporarySourceIDs.add(message.sourceID)
      }
      for (const message of loopRuntimeMessages) {
        if (message.role === "system" && message.sourceID) temporarySourceIDs.add(message.sourceID)
      }
      const withTemporarySystemMessages = insertSystemMessages(
        [...productSystemMessages, ...roleSystemMessages, ...sessionSystemMessages, ...languageSystemMessages, ...agentModeMessages, ...goalModeMessages, ...skillSystemMessages, ...loopRuntimeMessages],
        continuationHistory,
      )
      return restoreProjectContext(
        input.sessionID,
        withTemporarySystemMessages,
        options.projectContext,
        publish,
        temporarySourceIDs,
      )
    }
    const injectRuntimeContext = injectTemporaryContext
    const refreshLoopHookRuntime = async (result: NexumLoopHookResult | undefined): Promise<void> => {
      applyLoopHookResult(result)
      if (result?.runtimeMessages?.length) modelMessages = await injectRuntimeContext(canonicalHistory)
    }

      // 用户输入先进入 canonical 历史并立即落盘，避免后续临时注入污染历史。
      if (!continuation) await persist()
      if (!continuation) await options.plugins?.resolve({
        sessionID: input.sessionID,
        text: promptText,
        ...(session.extensionContext ? { extensionContext: session.extensionContext } : {}),
      })
      const skillPrompt = options.skills
        ? await options.skills.resolve({ sessionID: input.sessionID, text: promptText, skills: promptSkills })
        : { skills: [], systemMessages: [], toolDeclarations: [] }
      for (const skill of skillPrompt.skills) {
        await publish("skill.activated", {
          skillID: skill.id,
          name: skill.name,
          mention: skill.mention,
        })
      }
      skillSystemMessages = skillPrompt.systemMessages
      const received = await runLoopHook({
        phase: "prompt.received",
        sessionID: input.sessionID,
        runID,
        executionID,
        continuation,
        text: promptText,
        messages: canonicalHistory,
        signal: runState.controller.signal,
      })
      applyLoopHookResult(received)
      if (session.goalMode === true && options.executionJournal && !runState.goalRunID && received?.orchestrationPlan) {
        const plannedCriteria = createNexumGoalCriteria({ orchestration: received.orchestrationPlan })
        if (plannedCriteria.length > 0) {
          const admitted = await createNexumGoalRun({
            session,
            executionJournal: options.executionJournal,
            executionID,
            promptID: "promptID" in input ? input.promptID : undefined,
            text: promptText,
          })
          runState.goalRunID = admitted.goalRun.goalRunID
          runState.goalCriteria = plannedCriteria
          runState.goalCriteriaFrozen = false
        }
      }
      if (runState.goalRunID && !runState.goalCriteriaFrozen) {
        const criteria = createNexumGoalCriteria({
          explicit: runState.goalCriteria?.filter((criterion) => criterion.source === "explicit").map((criterion) => criterion.text),
          ...(received?.orchestrationPlan ? { orchestration: received.orchestrationPlan } : {}),
        })
        await appendJournal("goal.criteria.frozen", {
          goalRunID: runState.goalRunID,
          criteria,
        })
        runState.goalCriteriaFrozen = true
      }
      modelMessages = await injectRuntimeContext(canonicalHistory)
      const prepared = await runLoopHook({
        phase: "prompt.prepared",
        sessionID: input.sessionID,
        runID,
        executionID,
        text: promptText,
        messages: modelMessages,
        signal: runState.controller.signal,
      })
      applyLoopHookResult(prepared)
      if (prepared?.runtimeMessages?.length) modelMessages = await injectRuntimeContext(canonicalHistory)
      const resolveToolDefinitions = async (): Promise<void> => {
        const requestedCatalog = input.toolCatalog
        const definitions = options.toolCatalog
          ? await options.toolCatalog.resolve({
              sessionID: input.sessionID,
              globalDefinitions: requestedCatalog?.mode !== "default" && requestedCatalog
                ? requestedCatalog.definitions
                : options.tools ?? [],
              ...(skillPrompt.toolDeclarations ? { activations: skillPrompt.toolDeclarations } : {}),
              ...(requestedCatalog ? { catalog: requestedCatalog } : {}),
              ...(input.requestId ? { requestId: input.requestId } : {}),
              ...(input.traceId ? { traceId: input.traceId } : {}),
              ...(input.workflowId ? { workflowId: input.workflowId } : {}),
              ...(input.attachmentResources ? { attachmentResources: input.attachmentResources } : {}),
            })
          : options.tools
        toolDefinitions = selectAgentTools(agentMode, definitions)
      }
      prompt = {
        sessionID: input.sessionID,
        text: promptText,
        messages: modelMessages,
        ...("attachments" in input && input.attachments ? { attachments: input.attachments } : {}),
        ...(runModelSnapshot ? { modelSnapshot: runModelSnapshot } : {}),
        ...(toolDefinitions ? { tools: toolDefinitions } : {}),
      }
      let step = 0
      let outputContinuations = 0
      while (true) {
        throwIfCancelled(runState)
        const finalizing = maxSteps !== undefined && step >= maxSteps
        if (finalizing) await publish("coding-loop.limit.reached", { maxSteps })
        await resolveToolDefinitions()
        const maxStepsPrompt = finalizing
          ? await loadNexumPromptResource(
              new URL("./prompts/max-steps.txt", import.meta.url),
              NEXUM_PROMPT_RESOURCE_FALLBACK,
            )
          : undefined
        const createStepPrompt = () => ({
          ...prompt,
          text: finalizing ? maxStepsPrompt! : promptText,
          messages: finalizing ? [...modelMessages, { role: "user" as const, content: maxStepsPrompt! }] : modelMessages,
          ...(finalizing
            ? { tools: [], toolChoice: "none" as const }
            : toolDefinitions
              ? { tools: toolDefinitions, toolChoice: "auto" as const }
              : {}),
        })
        prompt = createStepPrompt()
        await appendJournal("execution.step.started", { step: step + 1 })
        await publishPhase("preparing", step + 1)
        const beforeCompaction = await runLoopHook({
          phase: "before.compaction",
          sessionID: input.sessionID,
          runID,
          executionID,
          reason: "before-context-compaction",
          messages: modelMessages,
          modelPrompt: prompt,
          signal: runState.controller.signal,
        })
        await refreshLoopHookRuntime(beforeCompaction)
        if (beforeCompaction?.runtimeMessages?.length) prompt = createStepPrompt()
        const compaction = await compactMessagesIfNeeded(prompt, options, publish, false, runModel, appendJournal, publishPhase)
        if (compaction.compacted) {
          // 压缩产生的 summary 属于需要保留的 canonical system 消息，临时注入的 skill/项目上下文不落盘。
          canonicalHistory = canonicalizeCompactedHistory(compaction.messages, temporarySourceIDs)
          await persist()
          modelMessages = await injectRuntimeContext(canonicalHistory)
          await resolveToolDefinitions()
          prompt = createStepPrompt()
        }
        const beforeModel = await runLoopHook({
          phase: "before.model",
          sessionID: input.sessionID,
          runID,
          executionID,
          text: prompt.text,
          messages: modelMessages,
          modelPrompt: prompt,
          signal: runState.controller.signal,
        })
        applyLoopHookResult(beforeModel)
        if (beforeModel?.runtimeMessages?.length) {
          modelMessages = await injectTemporaryContext(canonicalHistory)
          prompt = { ...prompt, messages: modelMessages }
        }
        if (beforeModel?.modelPrompt) prompt = beforeModel.modelPrompt
        let continued = false
        let assistantText = ""
        let assistantReasoning: string | undefined
        let overflowCompacted = false
        let retryCompacted = false
        let modelFinished = false
        let requestPrompt = createModelRequestPrompt(prompt, options)
        while (!modelFinished) {
          latestContextEstimate = resolveNexumContextTokenEstimator(runModel.estimateContextTokens)(requestPrompt)
          runEstimatedPromptTokens += latestContextEstimate.inputTokens
          const stopThinkingHeartbeat = await startThinkingHeartbeat(publish, options.thinkingHeartbeatMs)
          try {
            for await (const chunk of promptWithRetry(
              runModel,
              () => requestPrompt,
              runState,
              options,
              publish,
              async (phase) => publishPhase(phase, step + 1),
              async (error) => {
                const firstTokenTimeout = isFirstTokenTimeout(error)
                if (retryCompacted || (!firstTokenTimeout && !shouldCompactBeforeRetry(error, prompt, options.compactionKeepRecent))) return
                const recovered = await compactMessagesIfNeeded(prompt, options, publish, true, runModel, appendJournal, publishPhase)
                if (!recovered.compacted) return
                retryCompacted = true
                canonicalHistory = canonicalizeCompactedHistory(recovered.messages, temporarySourceIDs)
                await persist()
                modelMessages = await injectRuntimeContext(canonicalHistory)
                prompt = {
                  ...prompt,
                  messages: finalizing ? [...modelMessages, { role: "user", content: maxStepsPrompt! }] : modelMessages,
                }
                requestPrompt = createModelRequestPrompt(prompt, options)
              },
            )) {
              throwIfCancelled(runState)
              if (chunk.type === "reasoning") {
                const content = chunk.reasoningContent ?? ""
                assistantReasoning = `${assistantReasoning ?? ""}${content}`
                if (content) {
                  await publishPhase("streaming_reasoning", step + 1)
                  await publish("assistant.reasoning", { content })
                }
                continue
              }
              if (chunk.reasoningContent !== undefined) assistantReasoning = chunk.reasoningContent
              if (chunk.type === "text") {
                assistantText += chunk.content ?? ""
                await publishPhase("streaming_text", step + 1)
                await publish("assistant.text", { content: chunk.content ?? "" })
                continue
              }
              if (chunk.type === "completed") {
                runModelCalls += 1
                if (chunk.usage) {
                  runPromptTokens += chunk.usage.promptTokens ?? 0
                  runCompletionTokens += chunk.usage.completionTokens ?? 0
                }
                const afterModel = await runLoopHook({
                  phase: "after.model",
                  sessionID: input.sessionID,
                  runID,
                  executionID,
                  messages: modelMessages,
                  modelPrompt: prompt,
                  modelChunk: chunk,
                  signal: runState.controller.signal,
                })
                applyLoopHookResult(afterModel)
                if (chunk.finishReason === "length" && !finalizing && outputContinuations < maxOutputContinuations) {
                  outputContinuations += 1
                  const outputContinuationPrompt = await loadNexumPromptResource(
                    new URL("./prompts/output-continuation.txt", import.meta.url),
                    NEXUM_PROMPT_RESOURCE_FALLBACK,
                  )
                  appendCanonical(appendAssistantMessage([], assistantText, assistantReasoning))
                  appendCanonical([{ role: "user", content: outputContinuationPrompt }])
                  await persist()
                  prompt = {
                    sessionID: input.sessionID,
                    text: outputContinuationPrompt,
                    messages: modelMessages,
                    ...(toolDefinitions ? { tools: toolDefinitions, toolChoice: "auto" as const } : {}),
                  }
                  const beforeContinue = await runLoopHook({
                    phase: "before.continue",
                    sessionID: input.sessionID,
                    runID,
                    executionID,
                    reason: "output-continuation",
                    messages: modelMessages,
                    modelPrompt: prompt,
                    signal: runState.controller.signal,
                  })
                  await refreshLoopHookRuntime(beforeContinue)
                  continued = true
                  break
                }
                appendCanonical(appendAssistantMessage([], assistantText, assistantReasoning))
                await persist()
                step += 1
                await appendJournal("execution.step.completed", { step, finishReason: "completed" })
                if (await beforeTerminal("completed")) return deferCompletedTerminal()
                await stopThinkingHeartbeat()
                await publishTerminalEvents("session.completed", goalVerifiedCompletion ? { goalVerified: true } : undefined, "completed")
                const completed = await options.sessions.setStatus(input.sessionID, "completed")
                await settleExecution(executionID, "completed")
                return completed
              }

              if (finalizing) {
                appendCanonical(appendAssistantMessage([], assistantText, assistantReasoning))
                await persist()
                step += 1
                await appendJournal("execution.step.completed", { step, finishReason: "completed" })
                if (await beforeTerminal("completed")) return deferCompletedTerminal()
                await stopThinkingHeartbeat()
                await publishTerminalEvents("session.completed", goalVerifiedCompletion ? { goalVerified: true } : undefined, "completed")
                const completed = await options.sessions.setStatus(input.sessionID, "completed")
                await settleExecution(executionID, "completed")
                return completed
              }

              const questionChunk = toQuestionChunk(chunk)
              if (questionChunk) {
                const request = createQuestionRequest(input.sessionID, questionChunk)
                await publishPhase("waiting_question", step + 1)
                await publish("question.request", {
                  requestID: request.id,
                  toolCallID: request.toolCallID,
                  questions: request.questions,
                })
                if (!options.question) throw new Error("Question 端口未配置")
                const result = await options.question.ask(request)
                if (!result.ok) {
                  await publish("question.cancelled", { requestID: request.id, toolCallID: request.toolCallID })
                  throw new Error(result.output)
                }
                await publish("question.result", { requestID: request.id, toolCallID: request.toolCallID })
                await publishPhase("preparing", step + 1)
                appendCanonical(appendQuestionResult([], request, result, assistantText, assistantReasoning))
                await persist()
                prompt = {
                  sessionID: input.sessionID,
                  text: promptText,
                  toolResults: [result],
                  messages: modelMessages,
                  ...(toolDefinitions ? { tools: toolDefinitions, toolChoice: "auto" as const } : {}),
                }
                const beforeContinue = await runLoopHook({
                  phase: "before.continue",
                  sessionID: input.sessionID,
                  runID,
                  executionID,
                  reason: "question-result",
                  messages: modelMessages,
                  modelPrompt: prompt,
                  signal: runState.controller.signal,
                })
                  await refreshLoopHookRuntime(beforeContinue)
                continued = true
                break
              }

              const toolCalls = chunk.toolCalls ?? [legacyToolCall(chunk)]
              appendCanonical([
                {
                  role: "assistant",
                  ...(assistantText ? { content: assistantText } : {}),
                  ...(assistantReasoning !== undefined ? { reasoningContent: assistantReasoning } : {}),
                  toolCalls,
                },
              ])
              // Persist the assistant tool-call envelope before any child can settle. A child
              // settlement may wake a goal Session while this batch is still executing; the
              // resumed model must never observe an assistant tool call without its durable
              // result envelope.
              await persist()
              const toolResults: ToolResult[] = []
              for (const [toolIndex, toolCall] of toolCalls.entries()) {
                const originalRequest = makeToolRequest(input.sessionID, toolCall, runState.controller.signal)
                const beforeTool = await runLoopHook({
                  phase: "before.tool",
                  sessionID: input.sessionID,
                  runID,
                  executionID,
                  messages: modelMessages,
                  toolRequest: originalRequest,
                  signal: runState.controller.signal,
                })
                applyLoopHookResult(beforeTool)
                const request = await classifyToolRequest(options.resourceSpace, beforeTool?.toolRequest ?? originalRequest)
                const toolCallID = toolCall.id
                await publishPhase("waiting_tool", step + 1)
                await publish("tool.request", {
                  toolCallID,
                  action: request.action,
                  resource: redactNexumSensitiveValue(request.resource) as string,
                  toolName: request.toolName,
                  input: redactNexumSensitiveValue(request.input) as Record<string, unknown>,
                })
                if (contextualLifecycle) {
                  await publishPhase("running_tool", step + 1)
                  await publish("tool.started", { toolCallID, toolName: request.toolName })
                }
                const planRestriction = agentMode === "plan" ? restrictPlanToolRequest(request) : undefined
                if (planRestriction) {
                  const result = {
                    ok: false as const,
                    output: planRestriction,
                    errorCode: "plan_mode_restricted" as const,
                    status: "failed" as const,
                  }
                  const toolResult = { ...result, toolCallID }
                  toolResults.push(toolResult)
                  await publish("tool.result", {
                    toolCallID,
                    ok: false,
                    errorCode: result.errorCode,
                    status: result.status,
                    output: result.output,
                  })
                  await publish("tool.completed", { toolCallID, ok: false, errorCode: result.errorCode, status: result.status })
                  await appendJournal("execution.tool.completed", {
                    toolCallID,
                    ok: false,
                    errorCode: result.errorCode,
                    status: result.status,
                  })
                  appendCanonical([{ role: "tool", toolCallID, content: result.output }])
                  continue
                }
                // pending 请求由权限端口主动通知，保证 permission.requested 先于阻塞等待发布。
                const stopObserving = options.permission.observe?.(async (pending) => {
                  // 工具执行期间可能触发嵌套权限，例如 Session Skill 的 skill_registry
                  // 调用会在外层 skill.manage 之后检查 skill.use；不能按外层 action 过滤掉它。
                  if (pending.sessionID !== request.sessionID) return
                  await publishPhase("waiting_permission", step + 1)
                  await publish("permission.requested", {
                    requestID: pending.id,
                    action: pending.action,
                    resource: pending.resource,
                    ...(pending.space ? { space: pending.space } : {}),
                    ...(pending.requiresExplicitConsent ? { requiresExplicitConsent: true } : {}),
                    reason: pending.reason,
                  })
                })
                let effect: PermissionEffect
                try {
                  effect = await options.permission.evaluate(request)
                } catch (error) {
                  stopObserving?.()
                  await appendJournal("execution.permission.resolved", { toolCallID, outcome: "error" })
                  throw error
                }
                await appendJournal("execution.permission.resolved", { toolCallID, outcome: effect })
                if (effect !== "allow") {
                  stopObserving?.()
                  if (contextualLifecycle) await publish("tool.completed", { toolCallID, ok: false, errorCode: "permission_denied", status: "failed" })
                  throw new Error(effect === "deny" ? "工具请求被拒绝" : "工具请求需要权限审批")
                }
                await publishPhase("running_tool", step + 1)
                const toolController = new AbortController()
                const abortTool = () => toolController.abort()
                runState.controller.signal.addEventListener("abort", abortTool, { once: true })
                let result: ToolResult
                try {
                  const executionRequest = await classifyToolRequest(options.resourceSpace, request)
                  if (executionRequest.requiresExplicitConsent && !request.requiresExplicitConsent) {
                    const executionEffect = await options.permission.evaluate(executionRequest)
                    if (executionEffect !== "allow") {
                      stopObserving?.()
                      if (contextualLifecycle) await publish("tool.completed", { toolCallID, ok: false, errorCode: "permission_denied", status: "failed" })
                      throw new Error(executionEffect === "deny" ? "工具请求被拒绝" : "工具请求需要权限审批")
                    }
                  }
                  let resetToolTimeout = () => {}
                  const requestToolTimeoutMs = options.isLongRunningTool?.(executionRequest) ? undefined : toolTimeoutMs
                  const toolPromise = options.tool.execute({
                    ...executionRequest,
                    signal: toolController.signal,
                    onActivity: () => {
                      resetToolTimeout()
                      runState.refreshTimeout?.()
                    },
                  })
                  result = await waitForAbortable(
                    toolPromise,
                    runState.controller.signal,
                    requestToolTimeoutMs,
                    new NexumRunError("timeout", "工具执行超时", input.sessionID),
                    abortTool,
                    (reset) => { resetToolTimeout = reset },
                  )
                } catch (error) {
                  const timedOut = runState.timedOut || (error instanceof NexumRunError && error.code === "timeout")
                  const cancelled =
                    !timedOut &&
                    (error instanceof NexumCancellationError ||
                      runState.cancelled ||
                      runState.controller.signal.aborted)
                  if (timedOut) {
                    result = {
                      ok: false,
                      output: "工具执行超时，执行结果未知；请决定是否继续",
                      errorCode: "timeout",
                      status: "timeout",
                    }
                  } else {
                    const failureOutput = cancelled ? "工具执行已取消" : safeErrorMessage(error)
                    await publish("tool.result", {
                      toolCallID,
                      ok: false,
                      errorCode: cancelled ? "cancelled" : "tool_failed",
                      status: cancelled ? "cancelled" : "failed",
                      output: failureOutput,
                    })
                    if (contextualLifecycle) {
                      await publish("tool.completed", {
                        toolCallID,
                        ok: false,
                        errorCode: cancelled ? "cancelled" : "tool_failed",
                        status: cancelled ? "cancelled" : "failed",
                      })
                    }
                    await appendJournal("execution.tool.completed", {
                      toolCallID,
                      ok: false,
                      errorCode: cancelled ? "cancelled" : "tool_failed",
                      status: cancelled ? "cancelled" : "failed",
                    })
                    appendCanonical([{ role: "tool", toolCallID, content: failureOutput }])
                    appendCanonical(toolCalls.slice(toolIndex + 1).map((remaining) => ({
                      role: "tool" as const,
                      toolCallID: remaining.id,
                      content: "工具执行因同一批次前序失败而未执行",
                    })))
                    await persist()
                    throw error
                  }
                } finally {
                  // 工具执行期间可能触发嵌套权限，直到执行结束都必须保持事件订阅。
                  stopObserving?.()
                  runState.controller.signal.removeEventListener("abort", abortTool)
                }
                const toolResult = { ...result, toolCallID }
                toolResults.push(toolResult)
                const afterTool = await runLoopHook({
                  phase: "after.tool",
                  sessionID: input.sessionID,
                  runID,
                  executionID,
                  messages: modelMessages,
                  toolRequest: request,
                  toolResult,
                  signal: runState.controller.signal,
                })
                applyLoopHookResult(afterTool)
                await publish("tool.result", {
                  toolCallID,
                  ok: result.ok,
                  output: redactNexumSensitiveValue(result.output) as string,
                  ...(result.errorCode ? { errorCode: result.errorCode } : {}),
                  ...(result.status ? { status: result.status } : {}),
                })
                if (contextualLifecycle) {
                  await publish("tool.completed", {
                    toolCallID,
                    ok: result.ok,
                    ...(result.errorCode ? { errorCode: result.errorCode } : {}),
                    ...(result.status ? { status: result.status } : {}),
                  })
                }
                await appendJournal("execution.tool.completed", {
                  toolCallID,
                  ok: result.ok,
                  ...(result.errorCode ? { errorCode: result.errorCode } : {}),
                  ...(result.status ? { status: result.status } : {}),
                })
                appendCanonical([{ role: "tool", toolCallID, content: result.output }])
                await persist()
                if (result.status === "cancelled") throw new NexumCancellationError()
              }
              await persist()
              prompt = {
                sessionID: input.sessionID,
                text: promptText,
                toolResults,
                messages: modelMessages,
                  ...(toolDefinitions ? { tools: toolDefinitions, toolChoice: "auto" as const } : {}),
              }
              const beforeContinue = await runLoopHook({
                phase: "before.continue",
                sessionID: input.sessionID,
                runID,
                executionID,
                reason: "tool-results",
                messages: modelMessages,
                modelPrompt: prompt,
                signal: runState.controller.signal,
              })
              await refreshLoopHookRuntime(beforeContinue)
              continued = true
              break
            }
            modelFinished = true
          } catch (error) {
            if (!isContextOverflowError(error) || overflowCompacted || !options.contextCompaction) throw error
            overflowCompacted = true
            const recovered = await compactMessagesIfNeeded(prompt, options, publish, true, runModel, appendJournal, publishPhase)
            if (!recovered.compacted) throw error
            canonicalHistory = canonicalizeCompactedHistory(recovered.messages, temporarySourceIDs)
            await persist()
            modelMessages = await injectRuntimeContext(canonicalHistory)
            prompt = {
              ...prompt,
              messages: finalizing ? [...modelMessages, { role: "user", content: maxStepsPrompt! }] : modelMessages,
            }
            requestPrompt = createModelRequestPrompt(prompt, options)
            assistantText = ""
            assistantReasoning = undefined
          } finally {
            await stopThinkingHeartbeat()
          }
        }

        step += 1
        await appendJournal("execution.step.completed", { step, finishReason: modelFinished ? "completed" : "continued" })
        if (continued) continue
        appendCanonical(appendAssistantMessage([], assistantText, assistantReasoning))
        await persist()
        if (await beforeTerminal("completed")) return deferCompletedTerminal()
        await publishTerminalEvents("session.completed", goalVerifiedCompletion ? { goalVerified: true } : undefined, "completed")
        const completed = await options.sessions.setStatus(input.sessionID, "completed")
        await settleExecution(executionID, "completed")
        return completed
      }
    } catch (error) {
      if (error instanceof NexumSkillInvocationError) {
        await publish("skill.failed", { skillID: error.skillID, code: error.code })
      }
      if (
        !runState.timedOut &&
        (runState.cancelled || runState.controller.signal.aborted || error instanceof NexumCancellationError)
      ) {
        const current = await options.sessions.get(input.sessionID)
        const cancellationError = createLifecycleError(error, "NEXUM_RUN_CANCELLED", "cancel")
        const failureData = {
          error: cancellationError,
          failureCode: cancellationError.code,
          failureFingerprint: createFailureFingerprint(cancellationError.code, "cancelled"),
        }
        await beforeTerminal("cancelled")
        await publishTerminalEvents("session.cancelled", failureData, "cancelled")
        const cancelled =
          current?.status === "cancelled" ? current : await options.sessions.setStatus(input.sessionID, "cancelled")
        await settleExecution(executionID, "cancelled")
        return cancelled
      }
      const currentSession = await options.sessions.get(input.sessionID)
      const timedOut = runState.timedOut || (error instanceof NexumRunError && error.code === "timeout")
      const modelTimedOut = error instanceof NexumModelError && error.code === "timeout"
      const pluginModelTimedOut = error instanceof Error && error.message === "Plugin 模型调用超时"
      const hasPendingGoalChildren = currentSession?.goalMode === true && Boolean(await options.shouldDeferRunTimeout?.(input.sessionID))
      const isRecoveryRun = "mode" in input && input.mode === "recovery"
      const execution = await options.executionStore?.get(executionID)
      const maxRecoveryAttemptsForRun = Math.min(execution?.maxAttempts ?? maxRecoveryAttempts, maxRecoveryAttempts)
      const recoveryAttempt = Math.max(0, (execution?.attempt ?? 1) - 1)
      const recoveryExhausted = Boolean(execution && execution.attempt >= maxRecoveryAttemptsForRun)
      const currentError = createLifecycleError(
        error,
        timedOut || modelTimedOut || pluginModelTimedOut ? "NEXUM_RUN_TIMEOUT" : undefined,
        timedOut || modelTimedOut || pluginModelTimedOut ? "execute" : undefined,
      )
      const previousRecovery = goalRecoveryStates.get(executionID)
      const recoveryState = currentSession?.goalMode === true || previousRecovery || isRecoveryRun
        ? previousRecovery
          ? {
              ...previousRecovery,
              ...(isRecoveryRun ? { recoveryError: currentError } : {}),
              recoveryAttempt,
              recoveryExhausted,
            }
          : { primaryError: currentError, recoveryAttempt, recoveryExhausted }
        : undefined
      if (recoveryState) goalRecoveryStates.set(executionID, recoveryState)
      const goalRecovery = currentSession?.goalMode === true && (
        timedOut ||
        modelTimedOut ||
        pluginModelTimedOut ||
        hasPendingGoalChildren ||
        isGoalRecoverableError(error)
      )
      if (goalRecovery && !(isRecoveryRun && recoveryExhausted)) {
        const recoveryResult = timedOut || modelTimedOut || pluginModelTimedOut ? "timeout" as const : "failed" as const
        const failureData = {
          message: safeErrorMessage(error),
          error: currentError,
          failureCode: currentError.code,
          failureFingerprint: createFailureFingerprint(currentError.code, "recovery_pending"),
          recovery: "goal_mode",
          ...(recoveryState ? {
            primaryError: recoveryState.primaryError,
            ...(recoveryState.recoveryError ? { recoveryError: recoveryState.recoveryError } : {}),
            recoveryAttempt: recoveryState.recoveryAttempt,
            recoveryExhausted: recoveryState.recoveryExhausted,
          } : {}),
        }
        preserveGoalRecoveryState = true
        await beforeTerminal(recoveryResult)
        await publishTerminalEvents("session.recovery.pending", failureData, recoveryResult)
        await options.sessions.setStatus(input.sessionID, "idle")
        await settleExecution(executionID, "recovery_waiting", recoveryResult === "timeout" ? "timeout" : undefined)
        if (!hasPendingGoalChildren) {
          scheduleGoalRecovery(input.sessionID, executionID, undefined, {
            ...(input.requestId ? { requestId: input.requestId } : {}),
            ...(input.traceId ? { traceId: input.traceId } : {}),
            ...(input.workflowId ? { workflowId: input.workflowId } : {}),
          })
        }
        throw error
      }
      if (timedOut) {
        const continuationAvailable = await canContinue(input.sessionID, input)
        const failureData = contextualLifecycle
          ? {
              message: safeErrorMessage(error),
              error: currentError,
              failureCode: currentError.code,
              failureFingerprint: createFailureFingerprint(currentError.code, "timeout"),
              continuationAvailable,
            }
          : { message: safeErrorMessage(error), error: currentError, failureCode: currentError.code, failureFingerprint: createFailureFingerprint(currentError.code, "timeout"), continuationAvailable }
        await beforeTerminal("timeout")
        await publishTerminalEvents("session.failed", failureData, "timeout")
        await options.sessions.setStatus(input.sessionID, "failed")
        await settleExecution(executionID, "failed", "timeout")
        throw error
      }
      const continuationAvailable = await canContinue(input.sessionID, input)
      const failureData = contextualLifecycle
        ? {
            message: safeErrorMessage(error),
            error: currentError,
            failureCode: currentError.code,
            failureFingerprint: createFailureFingerprint(currentError.code, "failed"),
            continuationAvailable,
            ...(error instanceof NexumModelError && modelErrorDiagnostics(error)
              ? { modelDiagnostics: modelErrorDiagnostics(error) }
              : {}),
            ...(recoveryState ? {
              primaryError: recoveryState.primaryError,
              ...(recoveryState.recoveryError ? { recoveryError: recoveryState.recoveryError } : {}),
              recoveryAttempt: recoveryState.recoveryAttempt,
              recoveryExhausted: recoveryState.recoveryExhausted,
            } : {}),
          }
        : {
            message: safeErrorMessage(error),
            error: currentError,
            failureCode: currentError.code,
            failureFingerprint: createFailureFingerprint(currentError.code, "failed"),
            continuationAvailable,
            ...(error instanceof NexumModelError && modelErrorDiagnostics(error)
              ? { modelDiagnostics: modelErrorDiagnostics(error) }
              : {}),
            ...(recoveryState ? {
              primaryError: recoveryState.primaryError,
              ...(recoveryState.recoveryError ? { recoveryError: recoveryState.recoveryError } : {}),
              recoveryAttempt: recoveryState.recoveryAttempt,
              recoveryExhausted: recoveryState.recoveryExhausted,
            } : {}),
          }
      await options.beforeTerminal?.({ sessionID: input.sessionID, reason: "failed" })
      await beforeTerminal("failed")
      await publishTerminalEvents("session.failed", failureData, "failed")
      await options.sessions.setStatus(input.sessionID, "failed")
      await settleExecution(executionID, "failed")
      throw error
    } finally {
      if (runState.timeoutTimer) clearTimeout(runState.timeoutTimer)
      if (!preserveGoalRecoveryState) goalRecoveryStates.delete(executionID)
      if (activeRuns.get(input.sessionID) === runState) {
        activeRuns.delete(input.sessionID)
        void drainPromptQueue(input.sessionID).catch(() => undefined)
      }
    }
  }
  const settleExecution = async (
    executionID: string,
    status: Extract<NexumExecutionRecord["status"], "completed" | "failed" | "cancelled" | "recovery_waiting">,
    errorCode?: NexumExecutionRecord["errorCode"],
  ) => {
    if (!options.executionStore) return
    await options.executionStore.settle(executionID, status, errorCode)
  }
  const canContinue = async (sessionID: string, context?: NexumExecutionContext) => {
    const history = await messageStore.load(sessionID)
    const lastMessage = history.at(-1)
    return Boolean(
      context?.continuationHint?.trim() || (lastMessage && (lastMessage.role === "user" || lastMessage.role === "tool") && lastMessage.content.trim()),
    )
  }
  const settleQueuedPrompt = (promptID: string, session?: SessionRecord, error?: unknown): void => {
    const waiter = queuedWaiters.get(promptID)
    if (!waiter) return
    queuedWaiters.delete(promptID)
    if (error !== undefined) {
      waiter.reject(error)
      return
    }
    if (session) waiter.resolve(session)
  }
  const drainPromptQueue = async (sessionID: string): Promise<void> => {
    if (!options.promptQueue || activeRuns.has(sessionID) || queueDrainPromises.has(sessionID)) return
    const drain = (async () => {
      if (activeRuns.has(sessionID)) return
      const admissionEpoch = sessionAdmissionEpochs.get(sessionID) ?? 0
      const session = await options.sessions.get(sessionID)
      if (!session || session.status === "cancelled") return
      const item = await options.promptQueue!.claimNext(sessionID)
      if (!item) return
      const current = await options.promptQueue!.get(item.promptID)
      const latestSession = await options.sessions.get(sessionID)
      if (
        !current ||
        current.status === "cancelled" ||
        (sessionAdmissionEpochs.get(sessionID) ?? 0) !== admissionEpoch ||
        !latestSession ||
        latestSession.status === "cancelled"
      ) {
        await options.promptQueue!.update(item.promptID, { status: "cancelled" })
        settleQueuedPrompt(item.promptID, undefined, new NexumRunError("cancelled", "Prompt 已取消", sessionID))
        return
      }
      if (activeRuns.has(sessionID)) {
        await options.promptQueue!.update(item.promptID, { status: item.status === "steered" ? "steered" : "queued" })
        return
      }
      const started = start({
        sessionID,
        promptID: item.promptID,
        text: item.text,
        executionID: item.executionID,
        ...(item.skills ? { skills: item.skills } : {}),
        ...(item.attachments ? { attachments: item.attachments } : {}),
        ...(item.requestId ? { requestId: item.requestId } : {}),
        ...(item.traceId ? { traceId: item.traceId } : {}),
        ...(item.workflowId ? { workflowId: item.workflowId } : {}),
        ...(item.toolCatalog ? { toolCatalog: item.toolCatalog } : {}),
      })
      if (!started.accepted || started.queued === true) {
        await options.promptQueue!.update(item.promptID, { status: item.status === "steered" ? "steered" : "queued" })
        return
      }
      await options.promptQueue!.update(item.promptID, { status: "delivered" })
      void started.promise.then(
        async (session) => {
          await options.promptQueue!.update(item.promptID, {
            status: session.status === "failed" ? "failed" : session.status === "cancelled" ? "cancelled" : "completed",
          })
          settleQueuedPrompt(item.promptID, session)
        },
        async (error) => {
          await options.promptQueue!.update(item.promptID, { status: "failed", errorCode: error instanceof Error ? error.name : "NEXUM_PROMPT_FAILED" })
          settleQueuedPrompt(item.promptID, undefined, error)
        },
      )
    })()
    queueDrainPromises.set(sessionID, drain)
    await drain.finally(() => {
      if (queueDrainPromises.get(sessionID) === drain) queueDrainPromises.delete(sessionID)
    })
  }
  const start = (input: NexumCodingLoopStartInput): NexumCodingLoopStart => {
    if (activeRuns.has(input.sessionID)) {
      if (!options.promptQueue || "mode" in input) return { accepted: false }
      const promptID = input.promptID ?? crypto.randomUUID()
      const executionID = input.executionID ?? crypto.randomUUID()
      const queuedPromise = new Promise<SessionRecord>((resolve, reject) => queuedWaiters.set(promptID, { resolve, reject }))
      const enqueue = options.promptQueue.enqueue({
        promptID,
        executionID,
        sessionID: input.sessionID,
        text: input.text,
        ...(input.skills ? { skills: input.skills } : {}),
        ...(input.attachments ? { attachments: input.attachments } : {}),
        ...(input.toolCatalog ? { toolCatalog: input.toolCatalog } : {}),
        ...(input.requestId ? { requestId: input.requestId } : {}),
        ...(input.traceId ? { traceId: input.traceId } : {}),
        ...(input.workflowId ? { workflowId: input.workflowId } : {}),
      })
      const admission = enqueue.then(async () => {
        const session = await options.sessions.get(input.sessionID)
        if (!session) throw new NexumSessionError("session_not_found", "Session 不存在", input.sessionID)
        return session
      })
      void admission.catch((error) => settleQueuedPrompt(promptID, undefined, error))
      return { accepted: true, queued: true, promptID, admission, promise: queuedPromise }
    }
    const executionID = input.executionID ?? crypto.randomUUID()
    const promptID = "mode" in input ? undefined : input.promptID ?? crypto.randomUUID()
    const runState: ActiveRun = {
      controller: new AbortController(),
      cancelled: false,
      timedOut: false,
      executionID,
    }
    activeRuns.set(input.sessionID, runState)
    const timeoutMs = normalizeTimeout(options.runTimeoutMs)
    if (timeoutMs !== undefined) {
      const scheduleTimeout = () => {
        if (runState.timedOut || runState.cancelled || activeRuns.get(input.sessionID) !== runState) return
        if (runState.timeoutTimer) clearTimeout(runState.timeoutTimer)
        runState.timeoutTimer = setTimeout(() => {
          void (async () => {
            if (runState.timedOut || runState.cancelled || activeRuns.get(input.sessionID) !== runState) return
            if (await options.shouldDeferRunTimeout?.(input.sessionID)) {
              scheduleTimeout()
              return
            }
            runState.timedOut = true
            runState.controller.abort()
          })().catch(() => {
            if (runState.timedOut || runState.cancelled || activeRuns.get(input.sessionID) !== runState) return
            runState.timedOut = true
            runState.controller.abort()
          })
        }, timeoutMs)
      }
      runState.refreshTimeout = scheduleTimeout
      scheduleTimeout()
    }
    const sessionAdmission = options.sessions.setStatus(input.sessionID, "running")
    const admissionResult = (async () => {
      try {
        const promptInput = "mode" in input ? undefined : { ...input, promptID, executionID }
        const preparedInput = promptInput
          ? await prepareCodingLoopInput(promptInput, options, runState.controller.signal)
          : undefined
        const executionInput: NexumCodingLoopExecutionInput = "mode" in input
          ? input
          : mergePreparedCodingLoopInput(input, preparedInput, executionID)
        const session = await sessionAdmission
        if (session.goalMode === true && options.executionJournal && !("goalSupervisor" in input && input.goalSupervisor === false)) {
          const admitted = promptInput
            ? await admitNexumGoalRun({
                input: promptInput,
                session,
                executionJournal: options.executionJournal,
                goalStore: options.goalStore,
              })
            : undefined
          const goalRun = admitted?.goalRun ?? await readLatestNexumGoalRun(options.executionJournal, input.sessionID)
          if (goalRun) {
            runState.goalRunID = goalRun.goalRunID
            runState.goalCriteria = admitted?.criteria ?? goalRun.criteria
            runState.goalCriteriaFrozen = goalRun.criteriaFrozen
          }
        }
        const taskStartedAt = "mode" in input && input.mode === "recovery" ? undefined : new Date().toISOString()
        const modelBindings = executionInput.modelBindings ?? normalizeSessionModelBindings(session).modelBindings
        await options.executionStore?.claim({
          executionID,
          sessionID: input.sessionID,
          mode: "mode" in input ? input.mode : "prompt",
          maxAttempts: maxRecoveryAttempts,
          ...(taskStartedAt ? { taskStartedAt } : {}),
          ...(modelBindings ? { modelBindings: cloneNexumSessionModelBindings(modelBindings) } : {}),
        })
        await options.executionJournal?.append({
          sessionID: input.sessionID,
          executionID,
          type: "execution.claimed",
          data: { mode: "mode" in input ? input.mode : "prompt" },
        }).catch(() => undefined)
        return { session, input: executionInput }
      } catch (error) {
        if (activeRuns.get(input.sessionID) === runState) activeRuns.delete(input.sessionID)
        await sessionAdmission.then(
          (session) => session.status === "running" ? options.sessions.setStatus(input.sessionID, "failed") : session,
          () => undefined,
        )
        throw error
      }
    })()
    const admission = admissionResult.then((result) => result.session)
    const promise = admissionResult.then((result) => execute(result.input, runState))
    runState.promise = promise
    const cleanup = () => {
      if (runState.timeoutTimer) clearTimeout(runState.timeoutTimer)
      if (activeRuns.get(input.sessionID) === runState) {
        activeRuns.delete(input.sessionID)
        void drainPromptQueue(input.sessionID).catch(() => undefined)
      }
    }
    void promise.then(cleanup, cleanup)
    return { accepted: true, admission, promise, ...(promptID ? { promptID } : {}) }
  }

  return {
    start(input) {
      return start(input)
    },
    run(input) {
      const started = start(input)
      if (!started.accepted) {
        return Promise.reject(new NexumSessionError("session_busy", "Session 当前正在运行", input.sessionID))
      }
      return started.promise
    },
    canContinue,
    async continueStart(sessionID, context) {
      if (activeRuns.has(sessionID) || continuationAdmissions.has(sessionID)) {
        return { accepted: false, reason: "session_busy" }
      }
      continuationAdmissions.add(sessionID)
      try {
        if (!(await canContinue(sessionID, context))) return { accepted: false, reason: "not_continuable" }
        const started = start({ sessionID, mode: "continue", executionID: context?.executionID ?? crypto.randomUUID(), ...context })
        if (!started.accepted) return { accepted: false, reason: "session_busy" }
        return started
      } finally {
        continuationAdmissions.delete(sessionID)
      }
    },
    continue(sessionID) {
      return this.continueStart!(sessionID).then((started) => {
        if (started.accepted) return started.promise
        if (started.reason === "not_continuable") {
          return Promise.reject(new NexumRunError("not_continuable", "Session 没有可继续的上下文", sessionID))
        }
        return Promise.reject(new NexumSessionError("session_busy", "Session 当前正在运行", sessionID))
      })
    },
    async cancel(sessionID) {
      const current = await options.sessions.get(sessionID)
      if (!current) {
        throw new NexumSessionError("session_not_found", "Session 不存在", sessionID)
      }
      // 只有运行中的 Session 存在可取消的活动任务，空闲和终态都不能伪造取消成功。
      if (!canCancelSessionStatus(current.status) && !activeRuns.has(sessionID) && !continuationAdmissions.has(sessionID)) {
        if (current.status === "completed" || current.status === "failed" || current.status === "cancelled") return current
        throw new NexumSessionError("session_not_cancellable", "Session 当前状态不允许取消", sessionID)
      }
      sessionAdmissionEpochs.set(sessionID, (sessionAdmissionEpochs.get(sessionID) ?? 0) + 1)
      const active = activeRuns.get(sessionID)
      if (active) {
        active.cancelled = true
        active.controller.abort()
        await options.permission.cancel?.(sessionID)
        if (active.promise) await waitForPromiseOrTimeout(active.promise, normalizeTimeout(options.cancelSettleTimeoutMs) ?? DEFAULT_CANCEL_SETTLE_TIMEOUT_MS)
      }
      const queuedPrompts = await options.promptQueue?.list(sessionID) ?? []
      await Promise.all(
        queuedPrompts
          .filter((prompt) => prompt.status === "queued" || prompt.status === "steered" || prompt.status === "delivering")
          .map(async (prompt) => {
            await options.promptQueue!.update(prompt.promptID, { status: "cancelled" })
            settleQueuedPrompt(prompt.promptID, undefined, new NexumRunError("cancelled", "Session 已取消", sessionID))
          }),
      )
      const latest = await options.sessions.get(sessionID)
      if (!latest) {
        throw new NexumSessionError("session_not_found", "Session 不存在", sessionID)
      }
      if (canCancelSessionStatus(latest.status)) {
        return options.sessions.setStatus(sessionID, "cancelled")
      }
      return latest
    },
    listPrompts(sessionID) {
      if (!options.promptQueue) return Promise.resolve([])
      return options.promptQueue.list(sessionID)
    },
    async steer(input) {
      if (!options.promptQueue) throw new NexumSessionError("invalid_update", "Prompt queue 尚未配置", input.sessionID)
      const item = await options.promptQueue.enqueue({
        ...input,
        status: "steered",
        executionID: input.executionID ?? crypto.randomUUID(),
      })
      if (!activeRuns.has(input.sessionID)) void drainPromptQueue(input.sessionID).catch(() => undefined)
      return item
    },
    async cancelPrompt(promptID) {
      if (!options.promptQueue) throw new NexumSessionError("invalid_update", "Prompt queue 尚未配置")
      const item = await options.promptQueue.update(promptID, { status: "cancelled" })
      settleQueuedPrompt(promptID, undefined, new NexumRunError("cancelled", "Prompt 已取消", item.sessionID))
      return item
    },
    recover() {
      if (recoveryPromise) return recoveryPromise
      const pending = recoverPendingExecutions().finally(() => {
        recoveryPromise = undefined
      })
      recoveryPromise = pending
      return pending
    },
  }

  async function recoverPendingExecutions(): Promise<readonly NexumExecutionRecord[]> {
    if (!options.executionStore) return []
    const records = await options.executionStore.list()
    const stale = records.filter((record) => record.status === "running" || record.status === "recovery_waiting")
    const recovered = await Promise.all(stale.map(async (record) => recoverExecution(record)))
    return recovered
  }

  async function recoverExecution(record: NexumExecutionRecord): Promise<NexumExecutionRecord> {
    try {
      const session = await options.sessions.get(record.sessionID)
      if (!session) return options.executionStore!.settle(record.executionID, "recovery_waiting", "session_not_found")
      if (session.status === "cancelled" || session.status === "failed") {
        return options.executionStore!.settle(record.executionID, "cancelled")
      }
      if (options.isRecoveryAllowed && !(await options.isRecoveryAllowed(record.sessionID))) {
        return options.executionStore!.settle(record.executionID, "cancelled")
      }
      if (record.attempt >= Math.min(record.maxAttempts, maxRecoveryAttempts)) {
        return options.executionStore!.settle(record.executionID, "recovery_exhausted", "attempt_limit")
      }
      if (!(await canContinue(record.sessionID))) {
        return options.executionStore!.settle(record.executionID, "recovery_waiting", "not_continuable")
      }
      const started = start({
        sessionID: record.sessionID,
        mode: "recovery",
        executionID: record.executionID,
        ...(record.modelBindings ? { modelBindings: record.modelBindings } : {}),
      })
      if (!started.accepted) return record
      void started.promise.catch(() => undefined)
      return (await options.executionStore!.get(record.executionID)) ?? record
    } catch {
      return (await options.executionStore?.get(record.executionID)) ?? record
    }
  }
}

function mergePreparedCodingLoopInput(
  input: NexumCodingLoopStartInput,
  preparedInput: NexumPreparedPrompt | undefined,
  executionID: string,
): NexumCodingLoopExecutionInput {
  if ("mode" in input) return input
  if (!preparedInput) throw new Error("Prompt 准备结果缺失")
  const { attachments: _attachments, ...withoutAttachments } = input
  return { ...withoutAttachments, ...preparedInput, executionID }
}

interface ActiveRun {
  readonly executionID: string
  readonly controller: AbortController
  goalRunID?: string
  goalCriteria?: readonly NexumGoalCriterion[]
  goalCriteriaFrozen?: boolean
  promise?: Promise<SessionRecord>
  cancelled: boolean
  timedOut: boolean
  timeoutTimer?: ReturnType<typeof setTimeout>
  refreshTimeout?: () => void
}

/**
 * 目标模式恢复期间保留的原始错误与当前恢复状态。
 */
interface GoalRecoveryState {
  readonly primaryError: NexumErrorInfo
  readonly recoveryError?: NexumErrorInfo
  readonly recoveryAttempt: number
  readonly recoveryExhausted: boolean
}

async function admitNexumGoalRun(input: {
  readonly input: NexumCodingLoopInput
  readonly session: SessionRecord
  readonly executionJournal?: NexumExecutionJournalStore
  readonly goalStore?: NexumGoalStore
}): Promise<{ readonly goalRun: NexumGoalRun; readonly criteria: readonly NexumGoalCriterion[] } | undefined> {
  if (!input.executionJournal) return undefined
  const entries = (await input.executionJournal.list({ sessionID: input.session.sessionID }))
    .filter((entry) => entry.type.startsWith("goal."))
  const latestStart = entries.findLastIndex((entry) => entry.type === "goal.started")
  if (latestStart >= 0) {
    const current = replayNexumGoalRun(entries.slice(latestStart).map(toGoalRunJournalEntry))
    if (current.state === "active" || current.state === "needs_attention") {
      return { goalRun: current, criteria: current.criteria }
    }
  }
  const explicitGoal = input.goalStore
    ? (await input.goalStore.list(input.session.sessionID)).find((goal) => ["created", "active", "paused"].includes(goal.status))
    : undefined
  if (!explicitGoal) return undefined
  const criteria = createNexumGoalCriteria({ explicit: explicitGoal.successCriteria })
  return createNexumGoalRun({
    session: input.session,
    executionJournal: input.executionJournal,
    executionID: input.input.executionID ?? crypto.randomUUID(),
    promptID: input.input.promptID,
    text: input.input.text,
    criteria,
  })
}

async function createNexumGoalRun(input: {
  readonly session: SessionRecord
  readonly executionJournal: NexumExecutionJournalStore
  readonly executionID: string
  readonly promptID?: string
  readonly text: string
  readonly criteria?: readonly NexumGoalCriterion[]
}): Promise<{ readonly goalRun: NexumGoalRun; readonly criteria: readonly NexumGoalCriterion[] }> {
  const criteria = input.criteria ?? []
  const goalRunID = crypto.randomUUID()
  const promptID = input.promptID ?? crypto.randomUUID()
  const started = await input.executionJournal.append({
    sessionID: input.session.sessionID,
    executionID: input.executionID,
    journalID: `goal:${goalRunID}:started`,
    type: "goal.started",
    data: {
      goalRunID,
      sessionID: input.session.sessionID,
      promptID,
      objective: input.text,
    },
  })
  const goalRun = replayNexumGoalRun([toGoalRunJournalEntry(started)])
  return { goalRun, criteria }
}

function toGoalRunJournalEntry(entry: NexumExecutionJournalEntry): NexumGoalRunJournalEntry {
  return { type: entry.type as NexumGoalRunJournalEntry["type"], data: entry.data ?? {} }
}

async function readLatestNexumGoalRun(journal: NexumExecutionJournalStore, sessionID: string): Promise<NexumGoalRun | undefined> {
  const entries = (await journal.list({ sessionID })).filter((entry) => entry.type.startsWith("goal."))
  const latestStart = entries.findLastIndex((entry) => entry.type === "goal.started")
  return latestStart < 0 ? undefined : replayNexumGoalRun(entries.slice(latestStart).map(toGoalRunJournalEntry))
}

function createGoalObservationFingerprint(input: {
  readonly pendingOrchestration: boolean
  readonly verification: NexumGoalVerificationObservation
  readonly criteria: readonly NexumGoalCriterion[]
}): string {
  return createHash("sha256").update(JSON.stringify({
    pendingOrchestration: input.pendingOrchestration,
    verification: input.verification,
    criteria: input.criteria.map((criterion) => ({ id: criterion.id, status: criterion.status })),
  })).digest("hex")
}

/**
 * 在 Session admission 中完成用户输入规范化。
 *
 * @param input - 原始用户输入
 * @param options - Coding Loop 运行端口
 * @returns 不含原始附件的执行输入
 * @author lvdaxianer@yeah.net
 * @date 2026-11-30
 */
async function prepareCodingLoopInput(
  input: NexumCodingLoopInput,
  options: NexumCodingLoopOptions,
  signal?: AbortSignal,
): Promise<NexumPreparedPrompt> {
  try {
    ensureSupportedAttachmentMimes(input.attachments)
    // promptPreparer 负责完整输入时，Core 只信任它返回的规范化结构。
    if (options.promptPreparer) return await options.promptPreparer.prepare(input)
    const preparation = await resolveAttachmentPreparation(input, options)
    return await prepareWithAttachmentInterpreter(input, preparation.interpreter, signal, preparation.allowDirectAttachments)
  } catch (error) {
    if (error instanceof NexumAttachmentInterpretationError || error instanceof NexumModelResolutionError) throw error
    throw new NexumAttachmentInterpretationError("attachment_interpretation_failed", "附件解析失败")
  }
}

function ensureSupportedAttachmentMimes(attachments: readonly ModelInputAttachment[] | undefined): void {
  if (attachments?.some((attachment) => !isSupportedImageMime(attachment.mime))) {
    throw new NexumModelResolutionError("file_unsupported", "当前模型不支持通用文件附件")
  }
}

function isSupportedImageMime(mime: string): boolean {
  return mime === "image/png" || mime === "image/jpeg" || mime === "image/gif" || mime === "image/webp"
}

async function resolveAttachmentPreparation(
  input: NexumCodingLoopInput,
  options: NexumCodingLoopOptions,
): Promise<{ readonly interpreter?: NexumAttachmentInterpreter; readonly allowDirectAttachments?: boolean }> {
  if (!input.attachments || input.attachments.length === 0) return { interpreter: options.attachmentInterpreter }
  const session = await options.sessions.get(input.sessionID)
  const bindings = session ? normalizeSessionModelBindings(session).modelBindings : undefined
  if (!bindings) return { interpreter: options.attachmentInterpreter }
  if (bindings.multimodal) {
    if (!options.modelRuntime) {
      if (options.attachmentInterpreter) return { interpreter: options.attachmentInterpreter }
      throw new NexumModelResolutionError("model_unavailable", "Session 选中的多模态模型当前不可解析")
    }
    const model = await options.modelRuntime.resolve({ role: "multimodal", snapshot: bindings.multimodal })
    return { interpreter: createNexumAttachmentInterpreter({ model }) }
  }
  const supportsImage = bindings.llm.inputModalities?.includes("image") || bindings.llm.capabilities.includes("vision")
  if (supportsImage) return { allowDirectAttachments: true }
  throw new NexumModelResolutionError("multimodal_unsupported", "当前选中的模型不支持图片附件")
}

/**
 * 使用附件解释器生成不含原始内容的 Prompt。
 *
 * @param input - 原始用户输入
 * @param interpreter - 可选附件解释端口
 * @returns 规范化 Prompt
 */
async function prepareWithAttachmentInterpreter(
  input: NexumCodingLoopInput,
  interpreter: NexumAttachmentInterpreter | undefined,
  signal?: AbortSignal,
  allowDirectAttachments = false,
): Promise<NexumPreparedPrompt> {
  // 没有附件时保留原有文本流程，不要求额外的解释端口。
  if (!input.attachments || input.attachments.length === 0) {
    return {
      text: input.text,
      ...(input.skills ? { skills: input.skills } : {}),
      ...(input.attachmentResources && input.attachmentResources.length > 0 ? { attachmentResources: input.attachmentResources } : {}),
    }
  }
  // 有原始附件但没有解释器时必须拒绝，不能把 Base64 传给主模型。
  if (!interpreter) {
    if (allowDirectAttachments) {
      return {
        text: input.text,
        attachments: input.attachments,
        ...(input.skills ? { skills: input.skills } : {}),
        ...(input.attachmentResources && input.attachmentResources.length > 0 ? { attachmentResources: input.attachmentResources } : {}),
      }
    }
    throw new NexumAttachmentInterpretationError("attachment_interpretation_failed", "未配置附件解释器")
  }
  const interpretation = await interpreter.interpret({
    sessionID: input.sessionID,
    text: input.text,
    attachments: input.attachments.filter(isModelImageAttachment),
    ...(signal ? { signal } : {}),
  })
  return {
    text: await normalizePreparedText(input.text, interpretation.text),
    ...(input.skills ? { skills: input.skills } : {}),
    ...(input.attachmentResources && input.attachmentResources.length > 0 ? { attachmentResources: input.attachmentResources } : {}),
    ...(interpretation.attachmentSummaries.length > 0
      ? { attachmentSummaries: interpretation.attachmentSummaries }
      : {}),
  }
}

/**
 * 合并用户问题和已解析附件文本。
 *
 * @param text - 用户问题
 * @param attachmentText - 附件解析文本
 * @returns 规范化任务文本
 */
async function normalizePreparedText(text: string, attachmentText: string): Promise<string> {
  const normalizedText = text.trim().replace(/\s+/g, " ")
  const normalizedAttachment = attachmentText.trim().replace(/\s+/g, " ")
  if (!normalizedAttachment) return normalizedText
  const attachmentTemplate = await loadNexumPromptResource(
    new URL("./prompts/attachment-derived-content.txt", import.meta.url),
    NEXUM_PROMPT_RESOURCE_FALLBACK,
  )
  const attachmentBlock = renderNexumPromptTemplate(attachmentTemplate, { attachmentText: normalizedAttachment })
  return [normalizedText, attachmentBlock].filter((part) => part.trim()).join("\n\n").trim()
}

/**
 * 为旧历史补充安全摘要，同时保留可恢复的原始附件。
 *
 * @param message - 已加载的 canonical 消息
 * @returns 带安全摘要和原始附件的消息
 * @author lvdaxianer@yeah.net
 * @date 2026-11-30
 */
function sanitizeCanonicalMessage(message: ModelMessage): ModelMessage {
  // 非用户消息或已经没有旧原始附件时无需重建。
  if (message.role !== "user" || !message.attachments || message.attachments.length === 0) return message
  return {
    ...message,
    attachmentSummaries: message.attachmentSummaries ?? message.attachments.map((attachment) => ({
      name: attachment.name,
      mime: attachment.mime,
      kind: "image" as const,
      status: "failed" as const,
    })),
  }
}

function summarizeRuntimeAttachments(attachments: readonly ModelInputAttachment[] | undefined): readonly NexumAttachmentSummary[] {
  return (attachments ?? []).map((attachment) => ({
    name: attachment.name,
    mime: attachment.mime,
    kind: isSupportedImageMime(attachment.mime) ? "image" as const : "document" as const,
    status: "parsed" as const,
  }))
}

/** Coding Loop 内部取消控制流错误。 */
class NexumCancellationError extends Error {
  constructor() {
    super("Coding Loop 已取消")
    this.name = "NexumCancellationError"
  }
}

/** 将有限的超时配置归一化为可安全传给定时器的毫秒数。 */
function normalizeTimeout(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return undefined
  return Math.max(1, Math.floor(value))
}

/** 在完成、取消或超时之间等待一个外部 Promise。 */
function waitForAbortable<T>(
  promise: Promise<T>,
  signal: AbortSignal,
  timeoutMs: number | undefined,
  timeoutError?: Error,
  onTimeout?: () => void,
  registerActivity?: (reset: () => void) => void,
): Promise<T> {
  if (signal.aborted) return Promise.reject(new NexumCancellationError())
  const timeout = normalizeTimeout(timeoutMs)
  return new Promise<T>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let settled = false
    const cleanup = () => {
      settled = true
      if (timer) clearTimeout(timer)
      signal.removeEventListener("abort", onAbort)
    }
    const onAbort = () => {
      cleanup()
      reject(new NexumCancellationError())
    }
    signal.addEventListener("abort", onAbort, { once: true })
    if (signal.aborted) {
      onAbort()
      return
    }
    const scheduleTimeout = () => {
      if (settled || timeout === undefined) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        onTimeout?.()
        cleanup()
        reject(timeoutError ?? new NexumRunError("timeout", "运行超时"))
      }, timeout)
    }
    registerActivity?.(scheduleTimeout)
    scheduleTimeout()
    void promise.then(
      (value) => {
        cleanup()
        resolve(value)
      },
      (error: unknown) => {
        cleanup()
        reject(error)
      },
    )
  })
}

function waitForPromiseOrTimeout(promise: Promise<unknown>, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs)
    void promise.then(
      () => {
        clearTimeout(timer)
        resolve()
      },
      () => {
        clearTimeout(timer)
        resolve()
      },
    )
  })
}

/** 为模型流的每次 next 增加可取消的空闲等待边界。 */
async function* readModelWithTimeout(options: {
  readonly source: AsyncIterable<ModelChunk>
  readonly runState: ActiveRun
  readonly modelTimeoutMs?: number
  readonly firstTokenTimeoutMs?: number
  readonly onTimeout?: () => void
  readonly onFirstTokenTimeout?: () => void
}): AsyncGenerator<ModelChunk, void> {
  const iterator = options.source[Symbol.asyncIterator]()
  let receivedEffectiveChunk = false
  let receivedVisibleChunk = false
  try {
    while (true) {
      const firstTokenTimeout = options.firstTokenTimeoutMs ?? options.modelTimeoutMs
      const baseTimeoutMs = receivedEffectiveChunk ? options.modelTimeoutMs : firstTokenTimeout
      const timeoutMs = baseTimeoutMs
      const timeoutError = receivedEffectiveChunk && !receivedVisibleChunk
        ? new NexumModelError("timeout", "模型持续思考超时", { phase: "reasoning" })
        : receivedEffectiveChunk || options.firstTokenTimeoutMs === undefined
          ? new NexumModelError("timeout", "模型响应超时")
          : new NexumModelError("timeout", "模型首个有效增量超时", { phase: "first-token" })
      const next = await waitForAbortable(
        iterator.next(),
        options.runState.controller.signal,
        timeoutMs,
        timeoutError,
        receivedEffectiveChunk ? options.onTimeout : options.onFirstTokenTimeout ?? options.onTimeout,
      )
      if (next.done) return
      if (isEffectiveModelChunk(next.value)) receivedEffectiveChunk = true
      if (isVisibleModelChunk(next.value)) receivedVisibleChunk = true
      yield next.value
    }
  } finally {
    const closing = iterator.return?.()
    if (closing) void closing.catch(() => {})
  }
}

const DEFAULT_MAX_RETRY_DELAY_MS = 4_000
const DEFAULT_TOOL_TIMEOUT_MS = 120_000
const DEFAULT_CANCEL_SETTLE_TIMEOUT_MS = 5_000
const RETRYABLE_MODEL_ERROR_CODES = new Set([
  "network_error",
  "timeout",
  "rate_limited",
  "upstream_error",
  "unavailable",
])

async function startThinkingHeartbeat(
  publish: (type: string, data?: Record<string, unknown>) => Promise<void>,
  intervalMs = 5000,
): Promise<() => Promise<void>> {
  const normalizedInterval = Math.max(0, intervalMs)
  if (normalizedInterval === 0) return async () => {}
  const startedAt = Date.now()
  await publish("assistant.thinking", {
    message: "模型正在思考",
    elapsedMs: 0,
  })
  let stopped = false
  let inFlight: Promise<void> | undefined
  const publishHeartbeat = () => {
    if (stopped || inFlight) return
    inFlight = (async () => {
      try {
        await publish("assistant.thinking", {
          message: "模型正在思考",
          elapsedMs: Date.now() - startedAt,
        })
      } catch {}
    })().finally(() => {
      inFlight = undefined
    })
  }
  const timer = setInterval(publishHeartbeat, normalizedInterval)
  return async () => {
    stopped = true
    clearInterval(timer)
    const current = inFlight
    if (current) await current
  }
}

/**
 * 在没有可见输出时重试短暂的模型传输失败。
 *
 * @param model - 模型端口
 * @param prompt - 本次模型请求
 * @param runState - 当前 Session 的取消状态
 * @param options - 重试策略配置
 * @param publish - 运行事件发布器
 * @returns 可继续消费的模型增量
 */
async function* promptWithRetry(
  model: ModelPort,
  getPrompt: () => ModelPrompt,
  runState: ActiveRun,
  options: NexumCodingLoopOptions,
  publish: (type: string, data?: Record<string, unknown>) => Promise<void>,
  onPhase?: (phase: NexumRunPhase) => Promise<void>,
  beforeRetry?: (error: NexumModelError) => Promise<void>,
): AsyncGenerator<ModelChunk, void> {
  const maxRetries = Math.max(0, options.maxModelRetries ?? 2)
  const baseDelay = Math.max(0, options.retryDelayMs ?? 250)
  const maxDelay = Math.max(0, options.maxRetryDelayMs ?? DEFAULT_MAX_RETRY_DELAY_MS)
  let retryCount = 0
  while (true) {
    let yielded = false
    let yieldedVisible = false
    const modelController = new AbortController()
    const onRunAbort = () => modelController.abort()
    runState.controller.signal.addEventListener("abort", onRunAbort, { once: true })
    try {
      throwIfCancelled(runState)
      await onPhase?.("waiting_model")
      await publish("model.attempt", { attempt: retryCount + 1, maxRetries })
      for await (const chunk of readModelWithTimeout(
        {
          source: model.prompt({ ...getPrompt(), signal: modelController.signal }),
          runState,
          modelTimeoutMs: options.modelTimeoutMs,
          firstTokenTimeoutMs: options.firstTokenTimeoutMs,
          onTimeout: () => modelController.abort(),
          onFirstTokenTimeout: () => modelController.abort(),
        },
      )) {
        yielded = true
        yieldedVisible ||= isVisibleModelChunk(chunk)
        yield chunk
      }
      return
    } catch (error) {
      throwIfCancelled(runState)
      if (isFirstTokenTimeout(error)) {
        await publish("model.first_token.timeout", { attempt: retryCount + 1 })
      }
      if (isReasoningTimeout(error)) await publish("model.reasoning.timeout", { attempt: retryCount + 1 })
      if (yieldedVisible || (yielded && !isReasoningTimeout(error)) || !isRetryableModelError(error) || retryCount >= maxRetries) throw error
      retryCount += 1
      await onPhase?.("retrying")
      if (error instanceof NexumModelError) await beforeRetry?.(error)
      throwIfCancelled(runState)
      const delayMs = calculateRetryDelay(baseDelay, retryCount, error, maxDelay)
      await publish("model.retry", {
        attempt: retryCount,
        maxRetries,
        delayMs,
        willRetry: true,
        ...(error instanceof NexumModelError
          ? {
              errorCode: error.code,
              ...(isFirstTokenTimeout(error) ? { reason: "first-token-timeout" } : {}),
              ...(modelErrorDiagnostics(error) ? { modelDiagnostics: modelErrorDiagnostics(error) } : {}),
            }
          : {}),
      })
      if (delayMs > 0) {
        await waitForAbortable(
          new Promise<void>((resolve) => setTimeout(resolve, delayMs)),
          runState.controller.signal,
          undefined,
        )
      }
      throwIfCancelled(runState)
    } finally {
      runState.controller.signal.removeEventListener("abort", onRunAbort)
      modelController.abort()
    }
  }
}

/**
 * 只对可恢复的模型服务不可用重试，认证和协议错误直接交给上层处理。
 *
 * @param error - 模型端口抛出的错误
 * @returns 是否允许自动重试
 */
function isRetryableModelError(error: unknown): boolean {
  if (!(error instanceof NexumModelError)) return false
  return RETRYABLE_MODEL_ERROR_CODES.has(error.code)
}

function isFirstTokenTimeout(error: unknown): error is NexumModelError {
  return error instanceof NexumModelError && error.code === "timeout" && error.details.phase === "first-token"
}

function isReasoningTimeout(error: unknown): error is NexumModelError {
  return error instanceof NexumModelError && error.code === "timeout" && error.details.phase === "reasoning"
}

function isEffectiveModelChunk(chunk: ModelChunk): boolean {
  if (chunk.type === "reasoning" || chunk.type === "text") return Boolean(chunk.content || chunk.reasoningContent)
  if (chunk.type === "tool-call") return Boolean(chunk.toolName || chunk.toolCalls?.length)
  if (chunk.type === "question") return Boolean(chunk.questionID || chunk.questions?.length)
  return false
}

function isVisibleModelChunk(chunk: ModelChunk): boolean {
  if (chunk.type === "text") return Boolean(chunk.content)
  if (chunk.type === "tool-call") return Boolean(chunk.toolName || chunk.toolCalls?.length)
  if (chunk.type === "question") return Boolean(chunk.questionID || chunk.questions?.length)
  return false
}

/**
 * 判断模型是否拒绝了当前消息上下文的大小。
 *
 * @param error - 模型端口抛出的错误
 * @returns 是否需要先压缩上下文
 */
function isContextOverflowError(error: unknown): boolean {
  return error instanceof NexumModelError && error.code === "context_overflow"
}

function shouldCompactBeforeRetry(error: NexumModelError, prompt: ModelPrompt, keepRecent = 4): boolean {
  if (!["network_error", "timeout", "upstream_error", "unavailable"].includes(error.code)) return false
  const compactableMessages = (prompt.messages ?? []).filter(
    (message) => message.role !== "system" || message.sourceID !== NEXUM_PRODUCT_CONTEXT_SOURCE_ID,
  )
  return compactableMessages.length > Math.max(0, keepRecent)
}

/**
 * 使用指数退避和抖动避免多个请求同时重试。
 *
 * @param baseDelay - 基础等待时间
 * @param attempt - 当前重试次数
 * @returns 本次等待时间
 */
function calculateRetryDelay(baseDelay: number, attempt: number, error: unknown, maxDelay: number): number {
  if (maxDelay === 0) return 0
  if (error instanceof NexumModelError && error.details.retryAfterMs !== undefined) {
    return Math.min(maxDelay, Math.max(0, error.details.retryAfterMs))
  }
  if (baseDelay === 0) return 0
  const exponential = Math.min(maxDelay, baseDelay * 2 ** (attempt - 1))
  return Math.min(maxDelay, Math.floor(exponential * (0.75 + Math.random() * 0.5)))
}

/** 在模型或工具边界检查取消信号。 */
function throwIfCancelled(run: ActiveRun): void {
  if (run.timedOut) throw new NexumRunError("timeout", "Coding Loop 运行超时")
  if (run.cancelled || run.controller.signal.aborted) throw new NexumCancellationError()
}

function selectAgentTools(
  mode: NexumAgentMode,
  tools: readonly ModelToolDefinition[] | undefined,
): readonly ModelToolDefinition[] | undefined {
  if (!tools || mode === "build") return tools
  return tools.filter((tool) => tool.name === "read" || tool.name === "write" || tool.name === "list" || tool.name === "search" || tool.name === "skill_registry")
}

function restrictPlanToolRequest(request: ToolRequest): string | undefined {
  if (request.toolName === "read") return
  if (request.toolName === "skill_registry" && request.action === "skill.read") return
  if ((request.toolName === "write" || request.toolName === "edit") && isPlanFileResource(request.resource)) return
  return "Plan 模式禁止此工具操作；只能读取项目或写入 .nexum/plans/ 计划文件"
}

function isPlanFileResource(resource: string): boolean {
  if (isAbsolute(resource) || /^[A-Za-z]:\//.test(resource)) return false
  const normalized = normalize(resource)
  return normalized !== ".nexum/plans" && normalized.startsWith(".nexum/plans/")
}

/** 从模型增量构造规范化工具请求。 */
function makeToolRequest(sessionID: string, toolCall: ModelToolCall, signal?: AbortSignal): ToolRequest {
  return normalizeNexumToolRequest(sessionID, toolCall.name, toolCall.input, signal)
}

async function classifyToolRequest(resourceSpace: NexumResourceSpacePort | undefined, request: ToolRequest): Promise<ToolRequest> {
  if (!resourceSpace) return request
  return { ...request, ...(await resourceSpace.classify(request)) }
}

/** 兼容旧的单工具增量格式。 */
function legacyToolCall(chunk: ModelChunk): ModelToolCall {
  if (!chunk.toolName) throw new Error("模型返回了缺少名称的工具请求")
  return {
    id: chunk.toolCallID ?? crypto.randomUUID(),
    name: chunk.toolName,
    input: chunk.toolInput ?? {},
  }
}

/** 把模型返回的 Question chunk 转成稳定的 pending 请求。 */
function createQuestionRequest(sessionID: string, chunk: ModelChunk): NexumQuestionRequest {
  if (!chunk.toolCallID || !chunk.questions || chunk.questions.length === 0) {
    throw new Error("模型返回了无效的问题请求")
  }
  return {
    id: chunk.questionID ?? crypto.randomUUID(),
    sessionID,
    toolCallID: chunk.toolCallID,
    questions: chunk.questions,
  }
}

/** 兼容 OpenAI Function Calling 返回的 question 工具调用。 */
function toQuestionChunk(chunk: ModelChunk): ModelChunk | undefined {
  if (chunk.type === "question") return chunk
  const toolCall = chunk.toolCalls?.find((item) => item.name === "question")
  if (toolCall)
    return {
      type: "question",
      questionID: toolCall.id,
      toolCallID: toolCall.id,
      questions: readQuestionItems(toolCall.input),
    }
  if (chunk.toolName === "question") {
    return {
      type: "question",
      questionID: chunk.toolCallID,
      toolCallID: chunk.toolCallID,
      questions: readQuestionItems(chunk.toolInput),
    }
  }
  return undefined
}

function readQuestionItems(input: Record<string, unknown> | undefined): readonly NexumQuestionItem[] | undefined {
  return Array.isArray(input?.questions) ? (input.questions as NexumQuestionItem[]) : undefined
}

/** 把 Question 调用和结果追加到统一消息历史。 */
function appendQuestionResult(
  messages: readonly ModelMessage[],
  request: NexumQuestionRequest,
  result: ToolResult,
  text?: string,
  reasoningContent?: string,
): ModelMessage[] {
  return [
    ...messages,
    {
      role: "assistant",
      ...(text ? { content: text } : {}),
      ...(reasoningContent !== undefined ? { reasoningContent } : {}),
      toolCalls: [{ id: request.toolCallID, name: "question", input: { questions: request.questions } }],
    },
    { role: "tool", toolCallID: request.toolCallID, content: result.output },
  ]
}

/** 把本轮 assistant 文本增量固化为一条 canonical assistant 消息。 */
function appendAssistantMessage(
  messages: readonly ModelMessage[],
  text: string,
  reasoningContent?: string,
): ModelMessage[] {
  if (!text && reasoningContent === undefined) return [...messages]
  return [
    ...messages,
    {
      role: "assistant",
      ...(text ? { content: text } : {}),
      ...(reasoningContent !== undefined ? { reasoningContent } : {}),
    },
  ]
}

/** 在模型步骤前按策略压缩消息，并把压缩结果转换为统一消息历史。 */
async function compactMessagesIfNeeded(
  prompt: ModelPrompt,
  options: NexumCodingLoopOptions,
  publish: (type: string, data?: Record<string, unknown>) => Promise<void>,
  force = false,
  model = options.model,
  appendJournal?: (type: NexumExecutionJournalFactType, data?: Record<string, unknown>) => Promise<void>,
  onPhase?: (phase: NexumRunPhase) => Promise<void>,
): Promise<{ messages: ModelMessage[]; compacted: boolean }> {
  const compaction = options.contextCompaction
  const threshold = normalizeCompactionThreshold(options, prompt.modelSnapshot, model)
  if (!compaction || (!force && threshold === undefined)) return { messages: [...(prompt.messages ?? [])], compacted: false }
  // 产品上下文是每次模型调用临时注入的公共上下文，不应改变压缩阈值或被摘要持久化。
  const messages = prompt.messages ?? []
  const compactableMessages = messages.filter(
    (message) => message.role !== "system" || message.sourceID !== NEXUM_PRODUCT_CONTEXT_SOURCE_ID,
  )
  const estimate = resolveNexumContextTokenEstimator(model.estimateContextTokens)(prompt)
  if (!force && threshold !== undefined && estimate.inputTokens < threshold) {
    return { messages: [...messages], compacted: false }
  }
  if (!force && threshold !== undefined && hasFreshCompactionSummary(compactableMessages, prompt, threshold, model.estimateContextTokens)) {
    return { messages: [...messages], compacted: false }
  }
  await onPhase?.("compacting")
  await publish("context.compaction.started", {
    estimatedTokens: estimate.inputTokens,
    source: estimate.source,
    confidence: estimate.confidence,
    breakdown: estimate.breakdown,
    ...(force ? { reason: "context_overflow" } : {}),
  })
  await appendJournal?.("execution.compaction.started", {
    estimatedTokens: estimate.inputTokens,
    ...(force ? { reason: "context_overflow" } : {}),
  })
  try {
    const compacted = await compactWithEvents(compaction, compactableMessages, options.compactionKeepRecent ?? 4, publish)
    await appendJournal?.("execution.compaction.completed", { messageCount: compacted.length })
    await onPhase?.("preparing")
    return { messages: compacted, compacted: true }
  } catch (error) {
    await appendJournal?.("execution.compaction.failed", {
      errorCode: error instanceof Error ? error.name : "compaction_failed",
    })
    throw error
  }
}

/**
 * 摘要后的少量新增内容不应立即再次触发压缩。
 */
function hasFreshCompactionSummary(
  messages: readonly ModelMessage[],
  prompt: ModelPrompt,
  threshold: number,
  estimator?: NexumContextTokenEstimator,
): boolean {
  const summaryIndex = messages.findLastIndex((message) => message.role === "system" && message.sourceID === "context:summary")
  if (summaryIndex < 0) return false
  const watermark = Math.max(1_024, Math.floor(threshold * 0.2))
  const appendedMessages = messages.slice(summaryIndex + 1)
  const appendedEstimate = resolveNexumContextTokenEstimator(estimator)({ ...prompt, messages: appendedMessages })
  return appendedEstimate.inputTokens < watermark
}

/**
 * 解析本次 Coding Loop 使用的压缩阈值。
 *
 * @param options - Coding Loop 选项和模型容量元数据
 * @returns 自动压缩阈值或关闭标记
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function normalizeCompactionThreshold(options: NexumCodingLoopOptions, modelSnapshot?: NexumModelSnapshot, model = options.model): number | undefined {
  if (options.compactionThreshold !== undefined) {
    return resolveNexumCompactionThreshold({ explicitThreshold: options.compactionThreshold })
  }
  const modelThreshold = resolveNexumCompactionThreshold({
    contextWindow: model.contextWindow ?? modelSnapshot?.contextWindow,
    maxOutputTokens: model.maxOutputTokens ?? modelSnapshot?.maxOutputTokens,
  })
  const requestBudget = normalizeRequestContextBudget(options.requestContextBudget)
  if (modelThreshold === undefined) return requestBudget
  if (requestBudget === undefined) return modelThreshold
  return Math.min(modelThreshold, requestBudget)
}

function normalizeRequestContextBudget(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value) || !Number.isInteger(value) || value <= 0) return undefined
  return value
}

function createModelRequestPrompt(prompt: ModelPrompt, options: NexumCodingLoopOptions): ModelPrompt {
  const budget: NexumToolResultBudget = {
    ...(options.toolResultTokenBudget !== undefined ? { totalTokens: options.toolResultTokenBudget } : {}),
    ...(options.singleToolResultTokenLimit !== undefined ? { perResultTokens: options.singleToolResultTokenLimit } : {}),
  }
  if (budget.totalTokens === undefined && budget.perResultTokens === undefined) return prompt
  return { ...prompt, messages: limitNexumToolResults(prompt.messages ?? [], budget) }
}

/** 执行摘要并把失败转换为可观察的压缩失败事件。 */
async function compactWithEvents(
  compaction: ContextCompactionPort,
  messages: readonly ModelMessage[],
  keepRecent: number,
  publish: (type: string, data?: Record<string, unknown>) => Promise<void>,
): Promise<ModelMessage[]> {
  try {
    const result = await compaction.compact({ messages, keepRecent })
    await publish("context.compaction.completed", {
      summaryLength: result.summary.length,
      keptMessages: result.recentMessages.length,
    })
    return compactedMessages(result)
  } catch (error) {
    await publish("context.compaction.failed", { message: safeErrorMessage(error) })
    throw error
  }
}

/** 把摘要、项目上下文和最近消息合并为下一次模型请求。 */
function compactedMessages(result: ContextCompactionResult): ModelMessage[] {
  return [
    { role: "system", content: `Context summary:\n${result.summary}`, sourceID: "context:summary" },
    ...result.context.map((entry) => ({
      role: "system" as const,
      content: `Project context from ${entry.path}\n${entry.content}`,
      sourceID: entry.sourceID,
    })),
    ...result.recentMessages,
  ]
}

/** 把本轮临时系统消息放到历史之前，并按 sourceID 去重。 */
function insertSystemMessages(
  systemMessages: readonly ModelMessage[],
  messages: readonly ModelMessage[],
): ModelMessage[] {
  if (systemMessages.length === 0) return [...messages]
  const existingSourceIDs = new Set(
    messages.flatMap((message) => (message.role === "system" && message.sourceID ? [message.sourceID] : [])),
  )
  const additions = systemMessages.filter(
    (message) => !(message.role === "system" && message.sourceID && existingSourceIDs.has(message.sourceID)),
  )
  if (additions.length === 0) return [...messages]
  return [...additions, ...messages]
}

/**
 * 从压缩结果中提取 canonical 历史。
 *
 * 临时注入的 Skill/项目上下文不落盘；同一 sourceID 的 canonical system 消息
 * 只保留第一次出现，避免每轮压缩重复新增 summary。
 */
function canonicalizeCompactedHistory(
  messages: readonly ModelMessage[],
  temporarySourceIDs: ReadonlySet<string>,
): ModelMessage[] {
  const seenSourceIDs = new Set<string>()
  const canonical: ModelMessage[] = []
  for (const message of messages) {
    if (message.role !== "system" || !message.sourceID) {
      canonical.push(message)
      continue
    }
    if (temporarySourceIDs.has(message.sourceID) || seenSourceIDs.has(message.sourceID)) continue
    seenSourceIDs.add(message.sourceID)
    canonical.push(message)
  }
  return canonical
}

/** 恢复当前项目来源，并按 sourceID 去重；injectedSourceIDs 记录本轮临时注入的来源。 */
async function restoreProjectContext(
  sessionID: string,
  messages: readonly ModelMessage[],
  projectContext?: ProjectContextPort,
  publish?: (type: string, data?: Record<string, unknown>) => Promise<void>,
  injectedSourceIDs?: Set<string>,
): Promise<ModelMessage[]> {
  if (!projectContext) return [...messages]
  const entries = await projectContext.load(sessionID)
  for (const entry of entries) injectedSourceIDs?.add(entry.sourceID)
  const existingSourceIDs = new Set(
    messages.flatMap((message) => (message.role === "system" && message.sourceID ? [message.sourceID] : [])),
  )
  const additions = entries
    .filter((entry) => !existingSourceIDs.has(entry.sourceID))
    .map((entry) => ({
      role: "system" as const,
      content: `Project context from ${entry.path}\n${entry.content}`,
      sourceID: entry.sourceID,
    }))
  if (additions.length > 0) {
    await publish?.("context.project.loaded", {
      sources: entries.map(({ sourceID, kind, path }) => ({ sourceID, kind, path })),
    })
  }
  const firstNonSystemIndex = messages.findIndex((message) => message.role !== "system")
  const insertAt = firstNonSystemIndex === -1 ? messages.length : firstNonSystemIndex
  return [...messages.slice(0, insertAt), ...additions, ...messages.slice(insertAt)]
}

/** 把未知错误转换为可安全发布到事件流的消息。 */
function safeErrorMessage(error: unknown): string {
  if (error instanceof NexumModelResolutionError && error.code === "multimodal_unsupported") {
    return "当前模型不支持图片输入，请在模型设置中配置并选择支持图片输入的多模态模型后再重试。"
  }
  if (error instanceof NexumModelResolutionError) return "Session 固定的模型配置当前不可用"
  if (error instanceof NexumModelError) {
    return {
      not_configured: "模型尚未配置",
      authentication_failed: "模型认证失败",
      network_error: "模型网络错误",
      timeout: "模型响应超时",
      rate_limited: "模型请求受限",
      upstream_error: "模型上游服务错误",
      invalid_request: "模型请求无效",
      unavailable: "模型暂不可用",
      context_overflow: "模型上下文超限",
      invalid_response: "模型响应无效",
      multimodal_unsupported: "模型不支持当前附件能力",
    }[error.code]
  }
  if (error instanceof NexumRunError) {
    if (error.code === "timeout") return "Coding Loop 运行超时"
    if (error.code === "cancelled") return "Coding Loop 已取消"
    if (error.code === "session_disconnected") return "Session 连接已断开"
    if (error.code === "transport") return "传输连接失败"
    return "Session 没有可继续的上下文"
  }
  if (error instanceof NexumSkillInvocationError) {
    return error.code === "skill_not_found"
      ? "Skill 不存在"
      : error.code === "skill_not_ready"
        ? "Skill 当前不可用"
        : "Skill 权限被拒绝"
  }
  return "Coding Loop 执行失败"
}

/** 把模型传输的有限元数据安全地带入事件，避免暴露凭据、Prompt 或原始异常文本。 */
function modelErrorDiagnostics(error: NexumModelError): Record<string, unknown> | undefined {
  const diagnostics = {
    ...(error.details.phase ? { phase: error.details.phase } : {}),
    ...(error.details.errorName ? { errorName: error.details.errorName } : {}),
    ...(error.details.status !== undefined ? { status: error.details.status } : {}),
    ...(error.details.providerCode ? { providerCode: error.details.providerCode } : {}),
    ...(error.details.retryAfterMs !== undefined ? { retryAfterMs: error.details.retryAfterMs } : {}),
    ...(error.details.requestBytes !== undefined ? { requestBytes: error.details.requestBytes } : {}),
    ...(error.details.providerRequestID ? { providerRequestID: error.details.providerRequestID } : {}),
  }
  return Object.keys(diagnostics).length > 0 ? diagnostics : undefined
}

function isGoalRecoverableError(error: unknown): boolean {
  if (error instanceof NexumModelError) {
    return ["network_error", "rate_limited", "upstream_error", "unavailable"].includes(error.code)
  }
  if (error instanceof NexumRunError) return error.code === "transport" || error.code === "session_disconnected"
  if (!(error instanceof Error)) return false
  const code = "code" in error && typeof error.code === "string" ? error.code : ""
  if (["connection_failed", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "query_timeout", "transaction_timeout"].includes(code)) return true
  return /connectionrefused|failedtoopensocket|socket hang up|network error|temporarily unavailable/i.test(`${error.name} ${error.message}`)
}

function createFailureFingerprint(failureCode: string, terminalState: string): string {
  return `sha256:${createHash("sha256").update(JSON.stringify({ failureCode, terminalState, operation: "coding-loop" })).digest("hex")}`
}

/** 判断 Session 是否允许进入目标状态。 */
function isAllowedTransition(from: NexumSessionStatus, to: NexumSessionStatus): boolean {
  if (from === "idle") return to === "running" || to === "cancelled"
  if (from === "running") return to === "idle" || to === "completed" || to === "failed" || to === "cancelled"
  if (from === "completed" || from === "cancelled") return to === "running"
  if (from === "failed") return to === "running" || to === "idle"
  return false
}

/** Nexum Runtime 对外发布的最小事件。 */
export interface RuntimeEvent {
  /** Optional for compatibility with injected test/adaptor publishers; Core always sets it. */
  readonly eventID?: string
  /** Optional for compatibility with injected test/adaptor publishers; Core always sets it. */
  readonly runID?: string
  /**
   * 为兼容注入式测试或适配器发布器而可选；Core 始终写入。
   */
  readonly executionID?: string
  readonly type: string
  readonly sessionID: string
  readonly sequence: number
  readonly requestId?: string
  readonly traceId?: string
  readonly workflowId?: string
  /** Optional for compatibility with injected test/adaptor publishers; Core always sets it. */
  readonly occurredAt?: string
  readonly data?: Record<string, unknown>
}

/** Coding Loop 对外暴露的可恢复运行阶段。 */
export const NEXUM_RUN_PHASES = [
  "preparing",
  "compacting",
  "waiting_model",
  "streaming_reasoning",
  "streaming_text",
  "waiting_tool",
  "running_tool",
  "waiting_permission",
  "waiting_question",
  "retrying",
  "settling",
] as const

export type NexumRunPhase = (typeof NEXUM_RUN_PHASES)[number]

/** 不包含序号的运行事件输入，由事件 Hub 在串行边界内补齐序号。 */
export type RuntimeEventInput = Omit<RuntimeEvent, "sequence">

/** 运行事件端口。 */
export interface EventSink {
  readonly publish: (event: RuntimeEvent) => Promise<void>
  /** 原子追加事件，并由拥有持久化边界的实现分配序号。 */
  readonly append?: (event: RuntimeEventInput) => Promise<RuntimeEvent>
  /**
   * 可选能力：返回该 Session 已发布的最后序号。
   *
   * 持久化实现提供后，Coding Loop 重启时会从 `lastSequence + 1` 继续编号；
   * 未提供该能力的旧 sink 仍从 1 开始。
   */
  readonly lastSequence?: (sessionID: string) => number | Promise<number>
  /** 为指定 Session 原子分配下一个事件序号。 */
  readonly nextSequence?: (sessionID: string) => number | Promise<number>
}

/** Nexum Core 的全部外部依赖端口。 */
export interface NexumCorePorts {
  readonly model: ModelPort
  readonly tool: ToolPort
  readonly permission: PermissionPort
  readonly sessions: SessionStore
  readonly events: EventSink
}

/** Nexum Core 创建参数。 */
export interface NexumCoreOptions {
  readonly ports: NexumCorePorts
}

/**
 * 已完成端口绑定的 Nexum Core。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
export interface NexumCore {
  readonly ports: NexumCorePorts
}

/**
 * 创建不依赖 UI 的 Nexum Core 组合入口。
 *
 * @param options - Core 运行所需的外部端口
 * @returns 已绑定端口的 Nexum Core
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
export function createNexumCore(options: NexumCoreOptions): NexumCore {
  return { ports: options.ports }
}

export { NexumMessageStoreError } from "./message-store.js"
export type { MessageStore, NexumMessageStoreErrorCode } from "./message-store.js"
export { normalizeNexumToolRequest } from "./tools.js"
export type { NexumToolRegistry, NexumToolRegistryOptions, NexumBuiltinToolName } from "./tools.js"
export { createNexumPermissionBroker, NexumPermissionError, redactNexumSensitiveText } from "./permission.js"
export { redactNexumSensitiveValue } from "./permission.js"
export type {
  NexumPermissionBroker,
  NexumPermissionDecision,
  NexumPermissionErrorCode,
  NexumPermissionReply,
  NexumPermissionRequest,
  NexumPermissionBrokerOptions,
} from "./permission.js"
export {
  evaluateNexumPermissionPolicy,
  nexumAnyToolAction,
  NexumPermissionPolicyError,
  isDangerousNexumToolRequest,
  matchNexumPermissionPattern,
} from "./permission-policy.js"
export type {
  NexumPermissionPolicyDecision,
  NexumPermissionPolicyEffect,
  NexumPermissionPolicyErrorCode,
  NexumPermissionPolicyFilter,
  NexumPermissionPolicyRule,
  NexumPermissionPolicyRuleInput,
  NexumPermissionPolicyRuleUpdate,
  NexumPermissionPolicyScope,
  NexumPermissionPolicySource,
  NexumPermissionPolicyStore,
} from "./permission-policy.js"
export { NexumInteractionStoreError } from "./interaction-store.js"
export type {
  NexumInteractionKind,
  NexumInteractionRecord,
  NexumInteractionStatus,
  NexumInteractionStore,
  NexumInteractionStoreErrorCode,
} from "./interaction-store.js"
export {
  NEXUM_DEFAULT_MODEL_ADAPTER_ID,
  NEXUM_DEFAULT_MODEL_ID,
  NEXUM_DEFAULT_MODEL_PRESET_ID,
  NexumModelConfigError,
} from "./model-config.js"
export type {
  NexumModelConfig,
  NexumModelConfigErrorCode,
  NexumModelConfigInput,
  NexumModelDefinition,
  NexumModelDefinitionInput,
  NexumModelConfigStore,
} from "./model-config.js"
export {
  createNexumModelProtocolRegistry,
  NEXUM_DEFAULT_MODEL_PROTOCOL,
  NexumModelProtocolError,
} from "./model-protocol.js"
export type {
  NexumModelProtocol,
  NexumModelProtocolErrorCode,
  NexumModelProtocolID,
  NexumModelProtocolOptions,
  NexumModelProtocolRegistry,
} from "./model-protocol.js"
export {
  createNexumModelAdapterRegistry,
  NexumModelAdapterError,
} from "./model-adapter.js"
export type {
  NexumModelAdapter,
  NexumModelAdapterErrorCode,
  NexumModelAdapterOptions,
  NexumModelAdapterRegistry,
  NexumModelAdapterRegistryOptions,
  NexumModelAdapterResolution,
} from "./model-adapter.js"
export { NexumModelError } from "./model.js"
export { NEXUM_MODEL_CAPABILITIES, NEXUM_MODEL_KINDS, NEXUM_MODEL_MODALITIES, NEXUM_MODEL_TYPES } from "./model.js"
export type {
  NexumAttachmentSummary,
  NexumFetch,
  NexumModelAdapterID,
  NexumModelCapability,
  NexumModelDescriptor,
  NexumModelErrorCode,
  NexumModelErrorDetails,
  NexumModelInputModality,
  NexumModelKind,
  NexumModelModality,
  NexumModelOutputModality,
  NexumModelPreset,
  NexumModelPresetID,
  NexumModelPricing,
  NexumModelType,
  NexumModelUsage,
  NexumProviderCatalog,
  NexumProviderCatalogPort,
  NexumProviderDescriptor,
} from "./model.js"
export {
  isNexumErrorInfo,
  NEXUM_ERROR_CODES,
  NEXUM_ERROR_PHASES,
  NEXUM_ERROR_TYPES,
  NEXUM_RECOVERY_ACTIONS,
  toNexumErrorInfo,
} from "./errors.js"
export type {
  NexumErrorCode,
  NexumErrorContext,
  NexumErrorContract,
  NexumErrorDiagnostics,
  NexumErrorInfo,
  NexumErrorPhase,
  NexumErrorType,
  NexumRecoveryAction,
} from "./errors.js"
export { createNexumModelResolver, NexumModelResolutionError } from "./model-resolver.js"
export type {
  NexumModelBinding,
  NexumModelResolutionErrorCode,
  NexumModelResolutionRequest,
  NexumModelResolver,
} from "./model-resolver.js"
export {
  createNexumAttachmentInterpreter,
  NexumAttachmentInterpretationError,
} from "./attachment-interpreter.js"
export type {
  NexumAttachmentInterpretationInput,
  NexumAttachmentInterpretationResult,
  NexumAttachmentInterpreter,
} from "./attachment-interpreter.js"
export { createNexumModelProbePort, NexumModelProbeError } from "./model-probe.js"
export type {
  NexumModelProbeInput,
  NexumModelProbeMode,
  NexumModelProbeResult,
  NexumModelProbePort,
} from "./model-probe.js"
export type {
  NexumQuestionErrorCode,
  NexumQuestionItem,
  NexumQuestionPort,
  NexumQuestionPortOptions,
  NexumQuestionRequest,
  QuestionPort,
  ContextCompactionPort,
  ContextCompactionResult,
  NexumProjectContextPortOptions,
  ProjectContextEntry,
  ProjectContextPort,
  ProjectContextSource,
} from "./context.js"
export {
  estimateNexumContextTokens,
  resolveNexumOutputTokenBudget,
  resolveNexumCompactionThreshold,
  resolveNexumContextTokenEstimator,
  type NexumCompactionThresholdOptions,
  type NexumOutputTokenBudgetOptions,
  type NexumContextTokenBreakdown,
  type NexumContextTokenConfidence,
  type NexumContextTokenEstimate,
  type NexumContextTokenEstimator,
  type NexumContextTokenSource,
} from "./context-tokens.js"
export { NexumQuestionError } from "./context.js"
export {
  NEXUM_FALLBACK_CONTEXT_WINDOW,
  NEXUM_FALLBACK_MAX_OUTPUT_TOKENS,
  NEXUM_GLOBAL_MAX_OUTPUT_TOKENS,
  isPositiveInteger,
  validateNexumModelCapacity,
  type NexumModelCapacityInput,
  type NexumModelCapacityIssue,
} from "./model-capacity.js"
export { createNexumSkillInvocationPort, NexumSkillInvocationError } from "./skill-invocation.js"
export type {
  NexumSkillAttachment,
  NexumSkillActivationSource,
  NexumSkillActivationTools,
  NexumSkillInvocationErrorCode,
  NexumSkillInvocationInput,
  NexumSkillInvocationOptions,
  NexumSkillInvocationPort,
  NexumSkillReference,
  NexumSkillMention,
  NexumSkillPrompt,
  NexumSkillSystemMessage,
} from "./skill-invocation.js"
export {
  createNexumPluginInvocationPort,
  NexumPluginInvocationError,
  parseNexumPluginMention,
  parseNexumPluginMentions,
  routeNexumPluginRequest,
} from "./plugin-invocation.js"
export type {
  NexumPluginActivationInput,
  NexumPluginActivationPort,
  NexumPluginActivationResult,
  NexumPluginInvocationErrorCode,
  NexumPluginInvocationInput,
  NexumPluginInvocationOptions,
  NexumPluginInvocationPort,
  NexumPluginInvocationSource,
  NexumPluginMention,
  NexumPluginRouteDecision,
} from "./plugin-invocation.js"
export type { MemoryItem, MemoryPort, MemoryQuery } from "./memory.js"
export { NEXUM_GOAL_STATUSES } from "./goal.js"
export type { NexumGoal, NexumGoalCreateInput, NexumGoalStatus, NexumGoalStore, NexumGoalVerification, NexumGoalVerificationResult, NexumGoalVerifier } from "./goal.js"
export { NexumGoalVerificationError } from "./goal.js"
export { decideNexumGoalSupervisor } from "./goal-supervisor.js"
export type { NexumGoalDecision } from "./goal-supervisor.js"
export type {
  NexumGoalCriterion,
  NexumGoalCriterionSource,
  NexumGoalCriterionStatus,
  NexumGoalCriteriaInput,
  NexumGoalRun,
  NexumGoalRunJournalEntry,
  NexumGoalRunJournalFactType,
  NexumGoalObservation,
  NexumGoalSupervisorInput,
  NexumGoalVerificationObservation,
} from "./goal-run.js"
export { NEXUM_GOAL_RUN_JOURNAL_FACT_TYPES, createNexumGoalCriteria, replayNexumGoalRun } from "./goal-run.js"
export type { NexumCapabilityKind, NexumCapabilityManifest, NexumCapabilityManifestStore, NexumCapabilityManifestStatus, NexumCapabilityTrust, NexumSessionCapabilityPin } from "./capability-manifest.js"
export {
  NEXUM_SUBAGENT_MODES,
  NEXUM_SUBAGENT_STATUSES,
  NEXUM_SUBAGENT_ACTIVITY_STATES,
  NexumSubagentError,
  isNexumSubagentTerminalStatus,
} from "./subagent.js"
export type {
  NexumSubagentActivationReceipt,
  NexumSubagentEntry,
  NexumSubagentErrorCode,
  NexumSubagentMode,
  NexumSubagentPermissionRequest,
  NexumSubagentResult,
  NexumSubagentRunner,
  NexumSubagentStartInput,
  NexumSubagentStatus,
  NexumSubagentStore,
  NexumSubagentSummary,
  NexumSubagentCoordinator,
  NexumSubagentActivityState,
  NexumSubagentCompletionGate,
  NexumSubagentCompletionGateResult,
  NexumSubagentEvidence,
  NexumSubagentAcceptance,
  NexumSubagentCloseReceipt,
  NexumSubagentParentTerminalReason,
  NexumSubagentWorkspace,
  NexumSubagentWorkspaceCleanupStatus,
  NexumSubagentWorkspaceManager,
  NexumSubagentWorkspaceControlInput,
} from "./subagent.js"
export { createNexumSubagentCoordinator } from "./subagent-coordinator.js"
export type { NexumSubagentCoordinatorOptions } from "./subagent-coordinator.js"
export {
  NEXUM_EXECUTION_ATTEMPT_STATUSES,
  NEXUM_MISSION_STATUSES,
  NEXUM_WORKSPACE_BACKENDS,
  NEXUM_WORKSPACE_CLEANUP_STATUSES,
  NEXUM_WORKSPACE_STATUSES,
  NEXUM_WORK_ITEM_KINDS,
  NEXUM_WORK_ITEM_STATUSES,
  NexumWorkspaceLifecycleError,
  transitionNexumWorkspaceStatus,
} from "./workspace-lifecycle.js"
export type {
  NexumExecutionAttempt,
  NexumExecutionAttemptStatus,
  NexumMission,
  NexumMissionStatus,
  NexumProviderRef,
  NexumWorkItem,
  NexumWorkItemKind,
  NexumWorkItemStatus,
  NexumWorkspace,
  NexumWorkspaceBackend,
  NexumWorkspaceCleanupStatus,
  NexumWorkspaceStatus,
} from "./workspace-lifecycle.js"
export {
  NexumWorkspaceLifecycleStoreError,
} from "./workspace-lifecycle-store.js"
export type {
  NexumExecutionAttemptCreateInput,
  NexumExecutionAttemptStore,
  NexumExecutionAttemptUpdateInput,
  NexumMissionCreateInput,
  NexumMissionStore,
  NexumMissionUpdateInput,
  NexumWorkItemCreateInput,
  NexumWorkItemStore,
  NexumWorkItemUpdateInput,
  NexumWorkspaceCreateInput,
  NexumWorkspaceLifecycleSnapshot,
  NexumWorkspaceLifecycleStoreErrorCode,
  NexumWorkspaceLifecycleStores,
  NexumWorkspaceStore,
  NexumWorkspaceUpdateInput,
} from "./workspace-lifecycle-store.js"
export { NexumWorkspaceProviderError } from "./workspace-provider.js"
export type {
  NexumWorkspaceCleanupInput,
  NexumWorkspaceCleanupResult,
  NexumWorkspaceIntegrationInput,
  NexumWorkspaceIntegrationResult,
  NexumWorkspaceProvisionInput,
  NexumWorkspaceProvisionResult,
  NexumWorkspaceProvider,
  NexumWorkspaceProviderErrorCode,
} from "./workspace-provider.js"
export {
  createNexumAgentRegistry,
  NexumAgentRegistryError,
} from "./agent-registry.js"
export type {
  NexumAgentAdapter,
  NexumAgentRegistry,
  NexumAgentRegistryErrorCode,
  NexumAgentRegistryOptions,
} from "./agent-registry.js"
export {
  classifyNexumAgentError,
  createNexumAgentSession,
} from "./agent-session.js"
export type { NexumAgentSession } from "./agent-session.js"
export {
  projectNexumAgentEvent,
} from "./agent-event-projector.js"
export type { NexumAgentEventProjectionContext } from "./agent-event-projector.js"
export {
  createNexumAgentEventBuffer,
} from "./agent-event-buffer.js"
export type {
  NexumAgentEventBuffer,
  NexumAgentEventBufferOptions,
} from "./agent-event-buffer.js"
export {
  createNexumBrowserController,
  NexumBrowserError,
} from "./browser-controller.js"
export { createNexumBrowserAdapterRegistry } from "./browser-adapter.js"
export type {
  NexumBrowserAdapter,
  NexumBrowserAdapterRegistry,
} from "./browser-adapter.js"
export type {
  NexumBrowserBackend,
  NexumBrowserCallerContext,
  NexumBrowserController,
  NexumBrowserControllerOptions,
  NexumBrowserEventSink,
  NexumBrowserPermissionPolicy,
} from "./browser-controller.js"
export type { NexumBrowserLoginPermissionRequest, NexumBrowserRequestPermissionRequest } from "./browser-port.js"
export { createNexumBrowserArtifactStore } from "./browser-artifact.js"
export type {
  NexumBrowserArtifactContent,
  NexumBrowserArtifactInput,
  NexumBrowserArtifactRecord,
  NexumBrowserArtifactStore,
  NexumBrowserArtifactStoreOptions,
} from "./browser-artifact.js"
export { createNexumBrowserPermissionPolicy } from "./browser-permission.js"
export type { NexumBrowserNavigationAction, NexumBrowserPermissionOptions } from "./browser-permission.js"
export { createNexumBrowserSessionState } from "./browser-session.js"
export type { NexumBrowserSessionState } from "./browser-session.js"
export { projectNexumBrowserEvent } from "./browser-event-projector.js"
export { createNexumBrowserAnnotation, toNexumBrowserAnnotationAttachment } from "./browser-annotation.js"
export type { NexumBrowserAnnotation, NexumBrowserAnnotationInput, NexumBrowserSourceLocation } from "./browser-annotation.js"
export { createNexumBrowserDebugBundle } from "./browser-debug-bundle.js"
export type { NexumBrowserDebugBundle } from "./browser-debug-bundle.js"
export { createNexumBrowserAnnotationQueue } from "./browser-annotation-inbox.js"
export type { NexumBrowserAnnotationQueue, NexumBrowserAnnotationQueueEntry } from "./browser-annotation-inbox.js"
export { createNexumBrowserDiagnosticsCollector } from "./browser-diagnostics.js"
export type { NexumBrowserDiagnosticsCollector } from "./browser-diagnostics.js"
export { createNexumBrowserBatchScheduler, NEXUM_BROWSER_BATCH_DEFAULTS } from "./browser-batch.js"
export type {
  NexumBrowserBatchExecutor,
  NexumBrowserBatchItem,
  NexumBrowserBatchItemResult,
  NexumBrowserBatchItemStatus,
  NexumBrowserBatchResult,
  NexumBrowserBatchScheduler,
  NexumBrowserBatchSchedulerOptions,
} from "./browser-batch.js"
export {
  normalizeNexumHostResource,
  type HostPort,
  type HostReadInput,
  type HostShellInput,
  type HostWriteInput,
  type NexumHostResourceDescriptor,
  type NexumHostRisk,
} from "./host.js"
export { McpError, createMcpRegistry } from "./mcp.js"
export type {
  McpConnection,
  McpConnectionErrorCode,
  McpConnector,
  McpCredentialStore,
  McpCredentialKind,
  McpCredentialStatus,
  McpCredentialStatusCode,
  McpErrorSummary,
  McpHttpServerConfig,
  McpOAuthAttempt,
  McpOAuthAttemptStatus,
  McpOAuthControlPort,
  McpLegacyServerStatus,
  McpOAuthCredential,
  McpPort,
  McpPrompt,
  McpRegistry,
  McpRegistryOptions,
  McpResource,
  McpServer,
  McpServerConfig,
  McpServerConfigStore,
  McpServerListInput,
  McpServerScope,
  McpServerStatus,
  McpStdioServerConfig,
  McpTool,
  McpToolCall,
} from "./mcp.js"
export { canonicalizeMcpServerIdentity, isUnsafeMcpHostname, normalizeMcpServerConfig, normalizeMcpServerScope, validateMcpServerConfig } from "./mcp.js"
export { createNexumRuntime, NexumRuntimeError } from "./runtime.js"
export type {
  NexumCapability,
  NexumCapabilityStatus,
  NexumRuntime,
  NexumRuntimeOptions,
  NexumRuntimeStatus,
} from "./runtime.js"
export {
  NEXUM_NOTIFICATION_CATEGORIES,
  NEXUM_NOTIFICATION_SEVERITIES,
  NEXUM_NOTIFICATION_STATUSES,
  NEXUM_NOTIFICATION_DEFAULT_RECIPIENT,
  NEXUM_NOTIFICATION_DEFAULT_LIMIT,
  NEXUM_NOTIFICATION_MAX_LIMIT,
  NEXUM_NOTIFICATION_DEFAULT_PREFERENCE_UPDATED_AT,
  NexumNotificationStoreError,
} from "./notification.js"
export type {
  NexumNotification,
  NexumNotificationCategory,
  NexumNotificationCreateInput,
  NexumNotificationCreateResult,
  NexumNotificationEvent,
  NexumNotificationEventType,
  NexumNotificationFilter,
  NexumNotificationPage,
  NexumNotificationPreference,
  NexumNotificationPreferenceUpdate,
  NexumNotificationSeverity,
  NexumNotificationStatus,
  NexumNotificationStore,
  NexumNotificationStoreErrorCode,
  NexumNotificationStorePage,
  NexumNotificationStoreQuery,
} from "./notification.js"

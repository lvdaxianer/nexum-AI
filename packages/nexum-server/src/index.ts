/**
 * 独立 Nexum Service 的最小 HTTP 启动器与健康检查接口。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */

import {
  createSqliteRuntime,
  createNexumWorkspaceLifecycleService,
  NexumPluginRuntimeError,
  createNexumApplicationModelSnapshot,
  type NexumApplicationPluginRegistry,
  type NexumDefaultRuntime,
  type NexumApplicationModelCatalog,
  type NexumApplicationModelCatalogInput,
  type NexumMcpRuntime,
  type NexumPersistence,
  type NexumPluginRuntime,
  type NexumSessionSkillRuntime,
  type NexumSessionSkillState,
  type NexumSessionToolRuntime,
  type NexumOrchestrationExecutor,
  type NexumWorkspaceLifecycleService,
  type NexumApplicationBrowserRuntime,
  type NexumApplicationBrowserRuntimeOptions,
} from "@nexum/application"
import {
  NexumModelConfigError,
  NEXUM_DEFAULT_MODEL_ADAPTER_ID,
  NEXUM_DEFAULT_MODEL_PRESET_ID,
  NEXUM_DEFAULT_MODEL_PROTOCOL,
  NexumPermissionError,
  NexumPermissionPolicyError,
  NexumQuestionError,
  NexumSessionError,
  NexumRunError,
  NexumModelError,
  NexumModelProbeError,
  NexumModelResolutionError,
  NexumAttachmentInterpretationError,
  NexumRolePromptError,
  NexumLocaleError,
  createNexumPromptProfile,
  requireNexumLocale,
  NexumSkillInvocationError,
  NexumSkillRegistryError,
  NexumPluginInvocationError,
  NexumSubagentError,
  NexumAgentRegistryError,
  NexumAgentTriggerError,
  NexumAgentReviewFeedbackError,
  McpError,
  NEXUM_ERROR_CODES,
  toNexumErrorInfo,
  canCancelSessionStatus,
  nexumAnyToolAction,
  redactNexumSensitiveValue,
  validateNexumModelCapacity,
  type NexumCodingLoop,
  type NexumCodingLoopStart,
  type NexumExecutionStore,
  type NexumModelConfigStore,
  type NexumModelAdapterRegistry,
  type NexumModelConfig,
  type NexumModelDefinition,
  type NexumModelInputModality,
  type NexumModelOutputModality,
  type NexumModelProtocolRegistry,
  type NexumModelSnapshotPort,
  type NexumModelSnapshot,
  type NexumModelCapability,
  type NexumModelType,
  type NexumPermissionBroker,
  type NexumPermissionPolicyStore,
  type NexumQuestionPort,
  type NexumRolePromptStore,
  type NexumLocaleStore,
  type NexumLocale,
  type NexumModelProbeMode,
  type NexumModelProbePort,
  type NexumProviderCatalogPort,
  type NexumSessionService,
  type NexumSessionSkillBindingStore,
  type SessionRecord,
  type SessionStore,
  type NexumSkillInvocationPort,
  type NexumSkillRegistry,
  type MessageStore,
  type ModelMessage,
  type ModelImageAttachment,
  type NexumIdempotencyStore,
  type NexumIdempotencyRecord,
  type NexumInteractionStore,
  type NexumInteractionRecord,
  type McpPort,
  type McpOAuthControlPort,
  type McpRegistry,
  type McpServerConfigStore,
  type McpServerConfig,
  type McpServerScope,
  type RuntimeEvent,
  type NexumSessionTitleGenerator,
  type NexumSubagentCoordinator,
  type NexumAgentAdapter,
  type NexumAgentRegistry,
  type NexumAgentTriggerIntake,
  type NexumAgentReviewFeedbackStore,
  type NexumSubagentEntry,
  type NexumSubagentStore,
  type NexumExecutionRecord,
  type NexumExecutionJournalStore,
  type NexumGoal,
  type NexumGoalStore,
  type NexumCapabilityManifest,
  type NexumCapabilityManifestStore,
  type NexumSessionCapabilityPin,
  type NexumPromptQueueItem,
  type NexumBuiltinSkillInput,
  type NexumWorkspaceLifecycleStores,
  type NexumAttachmentResourcePort,
  type NexumErrorCode,
} from "@nexum/core"
import {
  NEXUM_EVENT_TYPES,
  NEXUM_EXPERIMENTAL_API_PREFIX,
  NEXUM_DEFAULT_ATTACHMENT_LIMITS,
  NEXUM_ATTACHMENT_INTERPRETATION_FAILED,
  NEXUM_MULTIMODAL_UNSUPPORTED,
  NEXUM_INVALID_LOCALE,
  NEXUM_SUBAGENT_NOT_FOUND,
  NEXUM_SUBAGENT_PARENT_MISMATCH,
  NEXUM_SUBAGENT_BUSY,
  NEXUM_SUBAGENT_NOT_CONTINUABLE,
  NEXUM_SUBAGENT_RECOVERY_EXHAUSTED,
  NEXUM_SUBAGENT_RESULT_PENDING,
  NEXUM_SUBAGENT_NO_RESPONSE,
  NEXUM_SUBAGENT_INVALID_TRANSITION,
  NEXUM_AGENT_PROTOCOL_VERSION,
  NEXUM_AGENT_AVAILABILITY_STATUSES,
  NEXUM_AGENT_CAPABILITIES,
  NEXUM_AGENT_ROLES,
  NEXUM_REVIEW_FEEDBACK_SIDES,
  type AgentCapability,
  type AgentAvailabilityStatus,
  type AgentDescriptor,
  type AgentDescriptorUpdate,
  type AgentHealthResponse,
  type AgentMetadata,
  type AgentRegistrationInput,
  type AgentRole,
  type AgentTriggerInput,
  type AgentReviewFeedbackInput,
  type ReviewFeedbackSide,
  type NexumLocaleResponse,
  type NexumPromptProfile,
  type NexumAttachment,
  type NexumAttachmentRead,
  type NexumImageAttachment,
  type NexumAttachmentSummary,
  type NexumAttachmentResourceCreateInput,
  type NexumAttachmentResourceRef,
  type NexumAttachmentLimits,
  type NexumMessage,
  type NexumSkillRegistryUpdateEventData,
  type NexumSkillReference,
  type NexumSkillUpdateInput,
  type NexumSessionSkillSourceInput,
  type NexumSessionSkill,
  type NexumSessionSkillDisableResult,
  type NexumSessionMessages,
  type NexumWorkflowToolCatalog,
  type NexumSubagentStartInput,
  type NexumTaskTimingSummary,
  type NexumExecutionJournal,
  type NexumGoal as NexumProtocolGoal,
  type NexumCapabilityManifest as NexumProtocolCapabilityManifest,
  type NexumSessionCapabilityPin as NexumProtocolSessionCapabilityPin,
  type NexumInteraction as NexumProtocolInteraction,
  type NexumTodoCreateRequest,
  type NexumTodoCreateResponse,
  type NexumWorkItemDetail,
  type NexumWorkspaceDetail,
  type NexumOrchestrationState,
} from "@nexum/protocol"
import { basename, dirname, isAbsolute, join, resolve } from "node:path"
import { homedir } from "node:os"
import { createHash, randomUUID, timingSafeEqual } from "node:crypto"
import type { NexumEventHub } from "./events.ts"
import { createNexumLogger, withNexumLogContext, type NexumLogger } from "./logger.ts"
import { actBrowserPage, closeBrowserSession, createBrowserPage, createBrowserSession, getBrowserSession, listBrowserArtifacts, listBrowserSessions, observeBrowserPage } from "./browser-api.ts"
import {
  AttachmentResourceStoreError,
  createFileAttachmentResourceStore,
  type AttachmentResourceStore,
  type AttachmentResourceStoreErrorCode,
  type AttachmentResourceReadInput,
  type AttachmentResourceSearchInput,
} from "./attachment-resource.ts"

const DEFAULT_HOSTNAME = "127.0.0.1"
const DEFAULT_PORT = 4097
const DEFAULT_CORS_ORIGINS = ["http://127.0.0.1:5173", "http://localhost:5173"] as const
const TRACE_ID_HEADER = "x-trace-id"
const NEXUM_ERROR_MARKER = "__nexumError"
const NEXUM_ERROR_CODE_MARKER = "__nexumErrorCode"
const EVENT_SENSITIVE_KEY_PATTERN = /^(body|stack|authorization|cookie|password|secret|token|api[-_]?key)$/i
const EVENT_SENSITIVE_VALUE_PATTERN = /bearer\s+\S+|password\s*[:=]|secret\s*[:=]|token\s*[:=]|api[-_]?key\s*[:=]/i
const REQUEST_ID_HEADER = "x-request-id"
const IDEMPOTENCY_KEY_HEADER = "idempotency-key"
const TRACE_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/
const MODEL_PROBE_TIMEOUT_MS = 30_000
const NEXUM_PROTOCOL_VERSION = "nexum.runtime.v1"
const NEXUM_FEATURES = [
  "model",
  "provider_catalog",
  "session",
  "prompt",
  "prompt_queue",
  "prompt_idempotency",
  "control_idempotency",
  "permission",
  "permission_policy",
  "question",
  "context_compaction",
  "project_context",
  "skill",
  "plugin",
  "role_prompt",
  "locale",
  "mcp",
  "subagent",
  "execution_journal",
  "transport_recovery",
  "goal",
  "capability_manifest",
  "workspace_lifecycle",
  "agent_trigger",
  "review_feedback",
  "attachment_resource",
] as const
const NEXUM_CAPABILITIES = [
  { id: "model", version: "1", status: "enabled", operations: ["prompt", "catalog"] },
  { id: "tool", version: "1", status: "enabled", operations: ["execute"] },
  { id: "idempotency", version: "1", status: "enabled", operations: ["prompt.claim", "prompt.replay", "prompt.conflict", "prompt_queue.replay", "goal.replay", "interaction.replay"] },
  { id: "prompt_queue", version: "1", status: "enabled", operations: ["list", "steer", "cancel"] },
  { id: "execution_journal", version: "1", status: "enabled", operations: ["replay"] },
  { id: "transport_recovery", version: "1", status: "enabled", operations: ["event.replay", "cursor.recover", "interaction.list"] },
  { id: "goal", version: "1", status: "enabled", operations: ["create", "list", "get", "pause", "resume", "replace", "verify", "cancel"] },
  { id: "capability_manifest", version: "1", status: "enabled", operations: ["list", "register", "pin"] },
  { id: "permission", version: "1", status: "enabled", operations: ["evaluate"] },
  { id: "interaction", version: "1", status: "enabled", operations: ["request", "reply"] },
  { id: "review_feedback", version: "1", status: "experimental", operations: ["create"] },
  {
    id: "session",
    version: "1",
    status: "enabled",
    operations: ["create", "list", "get", "update", "update_mode", "update_goal_mode", "update_model", "update_models", "delete", "fork", "continue", "recovery"],
  },
  { id: "context", version: "1", status: "enabled", operations: ["load", "compact"] },
  {
    id: "skill",
    version: "1",
    status: "enabled",
    operations: ["list", "detail", "register", "refresh", "validate", "unregister", "remove", "activate", "session_list", "session_enable", "session_disable"],
  },
  { id: "plugin", version: "1", status: "enabled", operations: ["list", "detail", "activate", "deactivate"] },
  { id: "role_prompt", version: "1", status: "enabled", operations: ["get", "update", "reset"] },
  { id: "locale", version: "1", status: "enabled", operations: ["get", "update"] },
  { id: "memory", version: "1", status: "disabled", operations: ["search", "upsert", "remove"] },
  {
    id: "mcp",
    version: "1",
    status: "disabled",
    operations: [
      "listServers",
      "listTools",
      "listResources",
      "listPrompts",
      "callTool",
      "authorize",
      "authorizationStatus",
      "completeAuthorization",
      "cancelAuthorization",
    ],
  },
  { id: "host", version: "1", status: "enabled", operations: ["readText", "writeText", "runShell"] },
  { id: "event", version: "1", status: "enabled", operations: ["publish"] },
  { id: "subagent", version: "1", status: "enabled", operations: ["list", "detail", "spawn", "fork", "prompt", "cancel", "close", "result", "permissions.list", "permissions.reply"] },
  { id: "workspace_lifecycle", version: "1", status: "enabled", operations: ["todo.create", "work_item.list", "work_item.get", "work_item.events", "workspace.get", "workspace.integrate", "workspace.cleanup"] },
  { id: "agent_trigger", version: "1", status: "experimental", operations: ["ingest"] },
  { id: "attachment_resource", version: "1", status: "experimental", operations: ["create", "upload", "complete", "status", "cancel", "search", "read"] },
] as const

type PublishSkillUpdate = (data: NexumSkillRegistryUpdateEventData) => Promise<void>

function createSkillUpdatePublisher(
  sessionService: NexumSessionService,
  eventHub: NexumEventHub,
  logger: NexumLogger,
): PublishSkillUpdate {
  let queue = Promise.resolve()
  return (data) => {
    const operation = queue.then(async () => {
      const sessions = await sessionService.list()
      const runID = `skill-registry:${randomUUID()}`
      await Promise.all(
        sessions.map(async (session) => {
          const event: RuntimeEvent = {
            eventID: randomUUID(),
            runID,
            type: "skill.updated",
            sessionID: session.sessionID,
            sequence: await eventHub.nextSequence(session.sessionID),
            occurredAt: new Date().toISOString(),
            data,
          }
          await eventHub.publish(event)
        }),
      )
    })
    queue = operation.then(
      () => undefined,
      () => undefined,
    )
    return operation.catch((error) => {
      const errorName = error instanceof Error ? error.name : "UnknownError"
      const failureFingerprint = `sha256:${createHash("sha256").update(JSON.stringify({ operation: "skill-update", change: data.change, errorName })).digest("hex")}`
      logger.error("nexum.skill_update_publish_failed", {
        change: data.change,
        skillID: data.skillID,
        errorName,
        failureFingerprint,
      })
    })
  }
}

async function listPromptQueue(
  sessionID: string,
  sessionService: NexumSessionService,
  codingLoop: NexumCodingLoop | undefined,
  traceId: string,
): Promise<Response> {
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  if (!codingLoop?.listPrompts) return jsonResponse({ data: [] }, traceId)
  return jsonResponse({ data: (await codingLoop.listPrompts(sessionID)).map(toPublicPromptQueueItem) }, traceId)
}

async function steerPrompt(
  request: Request,
  sessionID: string,
  sessionService: NexumSessionService,
  codingLoop: NexumCodingLoop | undefined,
  eventHub: NexumEventHub,
  idempotencyStore: NexumIdempotencyStore | undefined,
  traceId: string,
  requestId?: string,
  attachmentLimits: NexumAttachmentLimits = DEFAULT_ATTACHMENT_LIMITS,
): Promise<Response> {
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  if (!codingLoop?.steer) return errorResponse(503, "NEXUM_RUNTIME_NOT_CONFIGURED", "Prompt queue 尚未配置", traceId)
  const payload = await readJsonRequest(request, MAX_PROMPT_JSON_BODY_BYTES)
  if (!isRecord(payload) || typeof payload.text !== "string" || payload.text.trim() === "") {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "text 必须是非空字符串", traceId)
  }
  const attachments = parseAttachments(payload.attachments, traceId, attachmentLimits)
  if (attachments instanceof Response) return attachments
  const skills = parseSkillReferences(payload.text, payload.skills, traceId)
  if (skills instanceof Response) return skills
  const toolCatalog = parseWorkflowToolCatalog(payload.toolCatalog, traceId)
  if (toolCatalog instanceof Response) return toolCatalog
  const promptID = payload.promptID === undefined ? undefined : parseCorrelationValue(payload.promptID)
  if (payload.promptID !== undefined && !promptID) return errorResponse(400, "NEXUM_INVALID_REQUEST", "promptID 无效", traceId)
  const idempotencyKey = parseIdempotencyKey(request, payload, traceId)
  if (idempotencyKey instanceof Response) return idempotencyKey
  const idempotency = idempotencyKey
    ? await claimControlIdempotency({
        idempotencyStore,
        operation: "prompt_queue",
        scope: `session:${sessionID}`,
        key: idempotencyKey,
        requestHash: requestHash({ operation: "steer", sessionID, promptID: promptID ?? null, text: payload.text, skills, attachments, workflowId: payload.workflowId ?? null, toolCatalog }),
      }, traceId)
    : undefined
  if (idempotency instanceof Response) return idempotency
  if (idempotency && "replayed" in idempotency) return replayControlIdempotency(idempotency.record, traceId)
  try {
    const item = await codingLoop.steer({
      ...(promptID ? { promptID } : {}),
      sessionID,
      executionID: randomUUID(),
      text: payload.text,
      ...(skills ? { skills } : {}),
      ...(attachments ? { attachments } : {}),
      ...(requestId ? { requestId } : {}),
      ...(traceId ? { traceId } : {}),
      ...(typeof payload.workflowId === "string" ? { workflowId: payload.workflowId } : {}),
      ...(toolCatalog ? { toolCatalog: { ...toolCatalog, traceId } } : {}),
    })
    await publishPromptQueueEvent(eventHub, item, "prompt.steered", traceId, requestId)
    const response = toPublicPromptQueueItem(item)
    if (idempotency) await settleControlIdempotency(idempotency, "completed", response)
    return jsonResponse({ data: response }, traceId)
  } catch (error) {
    if (idempotency) await settleControlIdempotency(idempotency, "failed", undefined, "NEXUM_PROMPT_QUEUE_FAILED")
    return promptQueueErrorResponse(error, traceId)
  }
}

async function cancelQueuedPrompt(
  request: Request,
  sessionID: string,
  promptID: string,
  sessionService: NexumSessionService,
  codingLoop: NexumCodingLoop | undefined,
  eventHub: NexumEventHub,
  idempotencyStore: NexumIdempotencyStore | undefined,
  traceId: string,
  requestId?: string,
): Promise<Response> {
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  if (!codingLoop?.cancelPrompt) return errorResponse(503, "NEXUM_RUNTIME_NOT_CONFIGURED", "Prompt queue 尚未配置", traceId)
  const payload = await readJsonRequest(request)
  const idempotencyKey = parseIdempotencyKey(request, isRecord(payload) ? payload : {}, traceId)
  if (idempotencyKey instanceof Response) return idempotencyKey
  const idempotency = idempotencyKey
    ? await claimControlIdempotency({
        idempotencyStore,
        operation: "prompt_queue",
        scope: `session:${sessionID}`,
        key: idempotencyKey,
        requestHash: requestHash({ operation: "cancel", sessionID, promptID }),
      }, traceId)
    : undefined
  if (idempotency instanceof Response) return idempotency
  if (idempotency && "replayed" in idempotency) return replayControlIdempotency(idempotency.record, traceId)
  try {
    const item = await codingLoop.cancelPrompt(promptID)
    if (item.sessionID !== sessionID) {
      if (idempotency) await settleControlIdempotency(idempotency, "failed", undefined, "NEXUM_PROMPT_NOT_FOUND")
      return errorResponse(404, "NEXUM_PROMPT_NOT_FOUND", "Prompt 不存在", traceId)
    }
    await publishPromptQueueEvent(eventHub, item, "prompt.cancelled", traceId, requestId)
    const response = toPublicPromptQueueItem(item)
    if (idempotency) await settleControlIdempotency(idempotency, "completed", response)
    return jsonResponse({ data: response }, traceId)
  } catch (error) {
    if (idempotency) await settleControlIdempotency(idempotency, "failed", undefined, "NEXUM_PROMPT_QUEUE_FAILED")
    return promptQueueErrorResponse(error, traceId)
  }
}

function toPublicPromptQueueItem(item: NexumPromptQueueItem) {
  return {
    promptID: item.promptID,
    executionID: item.executionID,
    sessionID: item.sessionID,
    text: item.text,
    status: item.status,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    ...(item.requestId ? { requestId: item.requestId } : {}),
    ...(item.traceId ? { traceId: item.traceId } : {}),
    ...(item.workflowId ? { workflowId: item.workflowId } : {}),
    ...(item.errorCode ? { errorCode: item.errorCode } : {}),
  }
}

async function publishPromptQueueEvent(
  eventHub: NexumEventHub,
  item: NexumPromptQueueItem,
  type: string,
  traceId: string,
  requestId?: string,
): Promise<void> {
  await publishPromptLifecycleEvent(eventHub, {
    promptID: item.promptID,
    executionID: item.executionID,
    sessionID: item.sessionID,
    status: item.status,
    ...(item.errorCode ? { errorCode: item.errorCode } : {}),
  }, type, traceId, requestId)
}

async function publishPromptLifecycleEvent(
  eventHub: NexumEventHub,
  input: {
    readonly promptID: string
    readonly executionID: string
    readonly sessionID: string
    readonly status: NexumPromptQueueItem["status"]
    readonly errorCode?: string
  },
  type: string,
  traceId: string,
  requestId?: string,
): Promise<void> {
  await eventHub.append({
    eventID: randomUUID(),
    runID: input.executionID,
    sessionID: input.sessionID,
    type,
    occurredAt: new Date().toISOString(),
    ...(requestId ? { requestId } : {}),
    ...(traceId ? { traceId } : {}),
    data: {
      promptID: input.promptID,
      executionID: input.executionID,
      status: input.status,
      ...(input.errorCode ? { errorCode: input.errorCode } : {}),
    },
  })
}

function promptQueueErrorResponse(error: unknown, traceId: string): Response {
  if (error instanceof NexumSessionError && error.code === "session_not_found") {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  if (error instanceof NexumRunError && error.code === "cancelled") {
    return errorResponse(409, "NEXUM_RUN_CANCELLED", "Prompt 已取消", traceId)
  }
  return errorResponse(404, "NEXUM_PROMPT_NOT_FOUND", "Prompt 不存在", traceId)
}

/** Nexum Service 的监听配置。 */
export interface NexumServerOptions {
  readonly hostname?: string
  readonly port?: number
  readonly authToken?: string
  readonly runtime?: NexumDefaultRuntime
  readonly browser?: NexumApplicationBrowserRuntimeOptions
  readonly sessionService?: NexumSessionService
  readonly sessionStore?: SessionStore
  readonly messageStore?: MessageStore
  readonly interactionStore?: NexumInteractionStore
  readonly codingLoop?: NexumCodingLoop
  readonly subagentCoordinator?: NexumSubagentCoordinator
  readonly agentRegistry?: NexumAgentRegistry
  readonly agentAdapters?: readonly NexumAgentAdapter[]
  /** 外部 webhook/intake 端口；规则和目标 Task 由上层组合注入。 */
  readonly agentTriggerIntake?: NexumAgentTriggerIntake
  /** 外部 Review 反馈端口；定位校验与存储由 Core 组合注入。 */
  readonly agentReviewFeedbackStore?: NexumAgentReviewFeedbackStore
  readonly sessionTitleGenerator?: NexumSessionTitleGenerator
  readonly goalStore?: NexumGoalStore
  readonly permissionBroker?: NexumPermissionBroker
  /**
   * 权限策略 Store；仅在未注入 `permissionBroker` 时生效。
   *
   * 注入 Broker 时以 Broker 自带的 `policy` 为准，避免同一服务出现两份策略来源。
   */
  readonly permissionPolicyStore?: NexumPermissionPolicyStore
  readonly questionPort?: NexumQuestionPort
  readonly modelProbe?: NexumModelProbePort
  readonly providerCatalog?: NexumProviderCatalogPort
  readonly modelConfigStore?: NexumModelConfigStore
  readonly modelPools?: NexumApplicationModelCatalogInput
  readonly modelProtocolRegistry?: NexumModelProtocolRegistry
  readonly modelAdapterRegistry?: NexumModelAdapterRegistry
  readonly rolePromptStore?: NexumRolePromptStore
  readonly rolePromptFile?: string
  readonly skillRegistry?: NexumSkillRegistry
  readonly skillRegistryFile?: string
  readonly skillInvocation?: NexumSkillInvocationPort
  readonly skillRoot?: string
  readonly builtins?: readonly NexumBuiltinSkillInput[]
  readonly pluginRoots?: readonly string[]
  readonly pluginRegistry?: NexumApplicationPluginRegistry
  readonly pluginRuntime?: NexumPluginRuntime
  readonly mcp?: McpRegistry
  readonly mcpRuntime?: NexumMcpRuntime
  readonly mcpOAuth?: McpOAuthControlPort
  readonly mcpConfigStore?: McpServerConfigStore
  readonly eventHub?: NexumEventHub
  readonly corsOrigins?: readonly string[]
  readonly idleTimeout?: number
  readonly modelTimeoutMs?: number
  readonly pluginModelMaxDurationMs?: number
  readonly requestContextBudget?: number
  readonly toolResultTokenBudget?: number
  readonly singleToolResultTokenLimit?: number
  readonly runTimeoutMs?: number
  readonly sseHeartbeatMs?: number
  readonly persistence?: NexumPersistence
  readonly databasePath?: string
  readonly attachmentRoot?: string
  readonly attachmentMaxFileBytes?: number
  readonly attachmentMaxBatchBytes?: number
  readonly attachmentMaxResourceBytes?: number
  readonly attachmentMaxChunkBytes?: number
  readonly attachmentResourceStore?: AttachmentResourceStore
  readonly logger?: NexumLogger
}

/** 已启动的 Nexum Service 控制句柄。 */
export interface NexumServer {
  readonly url: URL
  readonly stop: (closeActiveConnections?: boolean) => Promise<void>
}

/**
 * 启动不依赖 TUI、Desktop 或完整 App 的 Nexum Service。
 *
 * @param options - 服务监听地址配置
 * @returns 服务地址与停止句柄
 * @throws 当端口不是 0 到 65535 的整数时抛出配置错误
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
export async function startNexumServer(options: NexumServerOptions = {}): Promise<NexumServer> {
  const hostname = options.hostname ?? DEFAULT_HOSTNAME
  const port = options.port ?? DEFAULT_PORT
  const authToken = options.authToken?.trim() || undefined
  const logger = options.logger ?? createNexumLogger()
  const attachmentLimits = resolveAttachmentLimits(options)
  assertPort(port)
  assertHostSecurity(hostname, authToken)
  const attachmentRoot = options.attachmentRoot ?? join(options.databasePath ? dirname(options.databasePath) : join(homedir(), ".nexum"), "attachments")
  const attachmentResourceStore = options.attachmentResourceStore ?? createFileAttachmentResourceStore({
    root: attachmentRoot,
    maxResourceBytes: attachmentLimits.maxFileBytes,
    ...(options.attachmentMaxChunkBytes !== undefined ? { maxChunkBytes: options.attachmentMaxChunkBytes } : {}),
  })
  const attachmentResourcePort: NexumAttachmentResourcePort = {
    search: (input) => attachmentResourceStore.search(input),
    read: (input) => attachmentResourceStore.read(input),
  }
  const interactionStore = options.interactionStore
  const runtime =
    options.runtime ??
    (await createSqliteRuntime({
      ...(options.sessionService ? { sessions: options.sessionService } : {}),
      ...(options.sessionStore ? { sessionStore: options.sessionStore } : {}),
      ...(options.modelConfigStore ? { modelConfig: options.modelConfigStore } : {}),
      ...(options.modelPools ? { modelPools: options.modelPools } : {}),
      ...(options.modelProtocolRegistry ? { modelProtocolRegistry: options.modelProtocolRegistry } : {}),
      ...(options.modelAdapterRegistry ? { modelAdapterRegistry: options.modelAdapterRegistry } : {}),
      ...(options.rolePromptStore ? { rolePrompt: options.rolePromptStore } : {}),
      ...(options.rolePromptFile ? { rolePromptFile: options.rolePromptFile } : {}),
      ...(options.messageStore ? { messageStore: options.messageStore } : {}),
      ...(interactionStore ? { interactionStore } : {}),
      ...(options.eventHub ? { eventHub: options.eventHub } : {}),
      ...(options.permissionBroker ? { permissionBroker: options.permissionBroker } : {}),
      ...(options.permissionPolicyStore ? { permissionPolicyStore: options.permissionPolicyStore } : {}),
      ...(options.questionPort ? { questionPort: options.questionPort } : {}),
      ...(options.modelProbe ? { modelProbe: options.modelProbe } : {}),
      ...(options.providerCatalog ? { providerCatalog: options.providerCatalog } : {}),
      ...(options.skillRegistry ? { skillRegistry: options.skillRegistry } : {}),
      ...(options.skillRegistryFile ? { skillRegistryFile: options.skillRegistryFile } : {}),
      ...(options.skillInvocation ? { skillInvocation: options.skillInvocation } : {}),
      ...(options.pluginRegistry ? { pluginRegistry: options.pluginRegistry } : {}),
      ...(options.pluginRuntime ? { pluginRuntime: options.pluginRuntime } : {}),
      ...(options.codingLoop ? { codingLoop: options.codingLoop } : {}),
      ...(options.subagentCoordinator ? { subagentCoordinator: options.subagentCoordinator } : {}),
      ...(options.agentRegistry ? { agentRegistry: options.agentRegistry } : {}),
      ...(options.agentAdapters ? { agentAdapters: options.agentAdapters } : {}),
      ...(options.sessionTitleGenerator ? { sessionTitleGenerator: options.sessionTitleGenerator } : {}),
      ...(options.goalStore ? { goalStore: options.goalStore } : {}),
      ...(options.modelTimeoutMs !== undefined ? { modelTimeoutMs: options.modelTimeoutMs } : {}),
      ...(options.pluginModelMaxDurationMs !== undefined ? { pluginModelMaxDurationMs: options.pluginModelMaxDurationMs } : {}),
      ...(options.requestContextBudget !== undefined ? { requestContextBudget: options.requestContextBudget } : {}),
      ...(options.toolResultTokenBudget !== undefined ? { toolResultTokenBudget: options.toolResultTokenBudget } : {}),
      ...(options.singleToolResultTokenLimit !== undefined ? { singleToolResultTokenLimit: options.singleToolResultTokenLimit } : {}),
      ...(options.runTimeoutMs !== undefined ? { runTimeoutMs: options.runTimeoutMs } : {}),
      ...(options.mcp ? { mcp: options.mcp } : {}),
      ...(options.browser ? { browser: options.browser } : {}),
      ...(options.mcpOAuth ? { mcpOAuth: options.mcpOAuth } : {}),
      ...(options.persistence ? { persistence: options.persistence } : {}),
      ...(options.databasePath ? { databasePath: options.databasePath } : {}),
      ...(options.builtins ? { builtins: options.builtins } : {}),
      ...(options.skillRoot ? { skillRoot: options.skillRoot } : {}),
      attachmentResources: attachmentResourcePort,
      pluginRoots: options.pluginRoots ?? [resolve(process.cwd(), "plugins")],
    }))
  const ownsRuntime = options.runtime === undefined
  const sessionService = runtime.sessionService
  const messageStore = runtime.messageStore
  const runtimeInteractionStore = runtime.interactionStore
  const modelConfigStore = runtime.modelConfig
  const rolePromptStore = runtime.rolePrompt
  const localeStore = runtime.localeStore
  const modelProbe = runtime.modelProbe
  const providerCatalog = runtime.providerCatalog
  const eventHub = runtime.eventHub
  const goalStore = options.goalStore ?? runtime.goalStore
  const permissionBroker = runtime.permissionBroker
  const questionPort = runtime.questionPort
  const skillRegistry = runtime.skillRegistry
  await skillRegistry.refresh()
  await runtime.mcpReady
  const skillInvocation = runtime.skillInvocation
  const pluginRegistry = runtime.pluginRegistry
  const pluginRuntime = runtime.pluginRuntime
  const sessionSkillRuntime = runtime.sessionSkillRuntime
  const sessionSkillBindingStore = runtime.persistence.sessionSkillBindingStore
  const subagentStore = runtime.persistence.subagentStore
  const workspaceLifecycleStores = runtime.persistence.workspaceLifecycle
  const workspaceLifecycle = workspaceLifecycleStores
    ? createNexumWorkspaceLifecycleService({
        stores: workspaceLifecycleStores,
        publish: async (event) => {
          const workItemID = typeof event.data.workItemID === "string" ? event.data.workItemID : undefined
          if (!workItemID) return
          const lifecycleChannel = `work-item:${workItemID}`
          const input = {
            runID: `workspace-lifecycle:${workItemID}`,
            type: event.type,
            occurredAt: new Date().toISOString(),
            data: event.data,
          }
          await eventHub.append({ eventID: randomUUID(), sessionID: lifecycleChannel, ...input })
          if (event.sessionID) await eventHub.append({ eventID: randomUUID(), sessionID: event.sessionID, ...input })
        },
      })
    : undefined
  const corsOrigins = options.corsOrigins ?? DEFAULT_CORS_ORIGINS
  const codingLoop = runtime.codingLoop
  const subagentCoordinator = runtime.subagentCoordinator
  const agentRegistry = options.agentRegistry ?? runtime.agentRegistry
  const agentTriggerIntake = options.agentTriggerIntake
  const agentReviewFeedbackStore = options.agentReviewFeedbackStore
  const sessionTitleGenerator = options.sessionTitleGenerator ?? runtime.sessionTitleGenerator
  await codingLoop.recover?.()
  const mcp = options.mcp ?? runtime.mcp
  const mcpOAuth = options.mcpOAuth ?? runtime.mcpOAuth
  const mcpConfigStore = options.mcpConfigStore ?? runtime.mcpConfigStore
  const mcpRuntime = options.mcpRuntime ?? runtime.mcpRuntime
  const browserRuntime = runtime.browserRuntime
  const publishSkillUpdate = createSkillUpdatePublisher(sessionService, eventHub, logger)
  if (options.sessionStore) await options.sessionStore.list()
  if (runtimeInteractionStore) await runtimeInteractionStore.list()

  const server = Bun.serve({
    hostname,
    port,
    idleTimeout: options.idleTimeout ?? 0,
    fetch: async (request) => {
      if (request.method === "OPTIONS") return corsPreflight(request, corsOrigins)
      const traceId = traceIdFrom(request.headers.get(TRACE_ID_HEADER))
      const requestId = requestIdFrom(request.headers.get(REQUEST_ID_HEADER))
      const path = new URL(request.url).pathname
      return withNexumLogContext(traceId, async () => {
        const startedAt = Date.now()
        try {
          const response =
            isPublicPath(path) || isAuthorizedRequest(request, authToken)
              ? await handleRequest(
                  request,
                  sessionService,
                  runtime.createSession,
                  eventHub,
                  messageStore,
                  publishSkillUpdate,
                  runtimeInteractionStore,
                  localeStore,
                  subagentStore,
                  codingLoop,
                  subagentCoordinator,
                  sessionTitleGenerator,
                  runtime.executionStore,
                  runtime.executionJournal,
                  goalStore,
                  runtime.capabilityManifestStore,
                  runtime.persistence.idempotencyStore,
                  runtime.modelSnapshotPort,
                  runtime.modelPools,
                  permissionBroker,
                  questionPort,
                  modelConfigStore,
                  rolePromptStore,
                  modelProbe,
                  providerCatalog,
                  skillRegistry,
                  skillInvocation,
                  pluginRegistry,
                  pluginRuntime,
                  sessionSkillRuntime,
                  runtime.sessionToolRuntime,
                  sessionSkillBindingStore,
                  mcp,
                  mcpOAuth,
                  mcpConfigStore,
                  mcpRuntime,
                  agentRegistry,
                  agentTriggerIntake,
                  agentReviewFeedbackStore,
                  browserRuntime,
                  requestId,
                  traceId,
                  options.sseHeartbeatMs,
                  logger,
                  workspaceLifecycle,
                  workspaceLifecycleStores,
                  runtime.orchestrationExecutor,
                  attachmentResourceStore,
                  attachmentLimits,
                )
              : errorResponse(401, "NEXUM_AUTH_REQUIRED", "请求需要有效的 Bearer token", traceId)
          logRequest(logger, request, requestId, traceId, startedAt, response.status)
          return withCorsHeaders(response, request, corsOrigins, requestId)
        } catch (error) {
          logRequestFailure(logger, request, requestId, traceId, error)
          logRequest(logger, request, requestId, traceId, startedAt, 500)
          return withCorsHeaders(
            errorResponse(500, "NEXUM_INTERNAL_ERROR", "Nexum Service 暂时不可用", traceId, { [NEXUM_ERROR_MARKER]: error }),
            request,
            corsOrigins,
            requestId,
          )
        }
      })
    },
  })

  return {
    url: server.url,
    stop: async (closeActiveConnections = false) => {
      await server.stop(closeActiveConnections)
      if (ownsRuntime) await runtime.close()
    },
  }
}

function corsPreflight(request: Request, origins: readonly string[]): Response {
  const origin = request.headers.get("origin")
  if (!origin || !isAllowedOrigin(origin, origins)) {
    return errorResponse(
      403,
      "NEXUM_CORS_ORIGIN_NOT_ALLOWED",
      "请求来源不被允许",
      traceIdFrom(request.headers.get(TRACE_ID_HEADER)),
    )
  }
  const response = new Response(null, { status: 204 })
  return withCorsHeaders(response, request, origins, requestIdFrom(request.headers.get(REQUEST_ID_HEADER)))
}

function withCorsHeaders(response: Response, request: Request, origins: readonly string[], requestId?: string): Response {
  const headers = new Headers(response.headers)
  const origin = request.headers.get("origin")
  headers.set("vary", "origin")
  if (requestId) headers.set(REQUEST_ID_HEADER, requestId)
  if (origin && isAllowedOrigin(origin, origins)) {
    headers.set("access-control-allow-origin", origin)
    headers.set("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
    headers.set("access-control-allow-headers", "authorization, content-type, x-trace-id, x-request-id, idempotency-key, last-event-id")
    headers.set("access-control-max-age", "300")
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

function isAllowedOrigin(origin: string, origins: readonly string[]): boolean {
  return origins.some((allowedOrigin) => allowedOrigin.trim() === origin)
}

const MAX_JSON_BODY_BYTES = 1_048_576
const MAX_PROMPT_JSON_BODY_BYTES = 32 * 1024 * 1024
const MAX_ATTACHMENT_CHUNK_BYTES = 8 * 1024 * 1024

const DEFAULT_ATTACHMENT_LIMITS: NexumAttachmentLimits = NEXUM_DEFAULT_ATTACHMENT_LIMITS

function resolveAttachmentLimits(options: NexumServerOptions): NexumAttachmentLimits {
  const maxFileBytes = options.attachmentMaxFileBytes ?? options.attachmentMaxResourceBytes ?? DEFAULT_ATTACHMENT_LIMITS.maxFileBytes
  const maxBatchBytes = options.attachmentMaxBatchBytes ?? DEFAULT_ATTACHMENT_LIMITS.maxBatchBytes
  assertPositiveInteger("attachmentMaxFileBytes", maxFileBytes)
  assertPositiveInteger("attachmentMaxBatchBytes", maxBatchBytes)
  return { ...DEFAULT_ATTACHMENT_LIMITS, maxFileBytes, maxBatchBytes }
}

function assertPositiveInteger(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} 必须是正整数`)
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${Math.round(bytes / 1024 / 1024)} MB`
}

/** 在 JSON 解析前限制请求体大小，避免无界 body 占用服务内存。 */
async function readJsonRequest(request: Request, maxBytes = MAX_JSON_BODY_BYTES): Promise<unknown | undefined> {
  const contentLength = request.headers.get("content-length")
  if (contentLength !== null && (!/^\d+$/.test(contentLength.trim()) || Number(contentLength) > maxBytes))
    return undefined
  if (!request.body) return undefined

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0
  while (true) {
    const result = await reader.read()
    if (result.done) break
    totalBytes += result.value.byteLength
    if (totalBytes > maxBytes) {
      await reader.cancel().catch(() => undefined)
      return undefined
    }
    chunks.push(result.value)
  }

  const body = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return JSON.parse(new TextDecoder().decode(body)) as unknown
  } catch {
    return undefined
  }
}

/** 在二进制 chunk 读取前限制单块请求体大小。 */
async function readBinaryRequest(request: Request, maxBytes: number): Promise<Uint8Array | undefined> {
  const contentLength = request.headers.get("content-length")
  if (contentLength !== null && (!/^\d+$/.test(contentLength.trim()) || Number(contentLength) > maxBytes)) return undefined
  if (!request.body) return undefined
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0
  while (true) {
    const result = await reader.read()
    if (result.done) break
    totalBytes += result.value.byteLength
    if (totalBytes > maxBytes) {
      await reader.cancel().catch(() => undefined)
      return undefined
    }
    chunks.push(result.value)
  }
  const body = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }
  return body
}

/** 处理 Session 附件资源的创建、chunk 上传、完成、查询和取消。 */
async function handleAttachmentResourceRequest(
  request: Request,
  url: URL,
  sessionID: string,
  attachmentID: string | undefined,
  operation: "chunks" | "complete" | "search" | "read" | undefined,
  chunkIndex: number | undefined,
  sessionService: NexumSessionService,
  store: AttachmentResourceStore | undefined,
  traceId: string,
  attachmentLimits: NexumAttachmentLimits = DEFAULT_ATTACHMENT_LIMITS,
): Promise<Response> {
  if (!store) return errorResponse(503, "NEXUM_RUNTIME_NOT_CONFIGURED", "附件资源能力尚未配置", traceId)
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  if (!attachmentID) return createAttachmentResource(request, sessionID, store, traceId, attachmentLimits)
  if (operation === "chunks") return putAttachmentResourceChunk(request, sessionID, attachmentID, chunkIndex, store, traceId)
  if (operation === "complete") return completeAttachmentResource(request, sessionID, attachmentID, store, traceId)
  if (operation === "search") return searchAttachmentResource(request, sessionID, attachmentID, store, traceId)
  if (operation === "read") return readAttachmentResource(request, sessionID, attachmentID, url, store, traceId)
  if (request.method === "GET") return getAttachmentResource(sessionID, attachmentID, store, traceId)
  if (request.method === "DELETE") return cancelAttachmentResource(sessionID, attachmentID, store, traceId)
  return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "附件资源只支持 GET 或 DELETE 请求", traceId)
}

/** 创建一个 Session 绑定的上传资源。 */
async function createAttachmentResource(request: Request, sessionID: string, store: AttachmentResourceStore, traceId: string, attachmentLimits: NexumAttachmentLimits): Promise<Response> {
  if (request.method !== "POST") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "附件资源创建只支持 POST 请求", traceId)
  const payload = await readJsonRequest(request)
  const input = parseAttachmentResourceCreateInput(payload)
  if (!input) return errorResponse(400, "NEXUM_ATTACHMENT_RESOURCE_INVALID", "附件资源元数据无效", traceId)
  if (input.sizeBytes > attachmentLimits.maxFileBytes) return errorResponse(413, "NEXUM_ATTACHMENT_RESOURCE_TOO_LARGE", `附件资源不能超过 ${formatBytes(attachmentLimits.maxFileBytes)}`, traceId)
  const headerValue = request.headers.get(IDEMPOTENCY_KEY_HEADER)
  const idempotencyKey = headerValue === null ? undefined : parseCorrelationValue(headerValue)
  if (headerValue !== null && !idempotencyKey) return errorResponse(400, "NEXUM_ATTACHMENT_RESOURCE_INVALID", "Idempotency-Key 无效", traceId)
  try {
    const resource = await store.create({ ...input, sessionID, ...(idempotencyKey ? { idempotencyKey } : {}) })
    return jsonResponse({ data: resource }, traceId, true, 201)
  } catch (error) {
    return attachmentResourceErrorResponse(error, traceId)
  }
}

/** 写入一个原始二进制 chunk，并允许相同内容重试。 */
async function putAttachmentResourceChunk(
  request: Request,
  sessionID: string,
  attachmentID: string,
  chunkIndex: number | undefined,
  store: AttachmentResourceStore,
  traceId: string,
): Promise<Response> {
  if (request.method !== "PUT" || chunkIndex === undefined || !Number.isSafeInteger(chunkIndex)) return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "chunk 上传只支持 PUT 请求", traceId)
  const bytes = await readBinaryRequest(request, MAX_ATTACHMENT_CHUNK_BYTES)
  if (!bytes) return errorResponse(413, "NEXUM_ATTACHMENT_RESOURCE_TOO_LARGE", "chunk 超过 Runtime 大小限制", traceId)
  try {
    const result = await store.putChunk({
      sessionID,
      attachmentID,
      chunkIndex,
      bytes,
      ...(request.headers.get("x-chunk-sha256") ? { checksum: request.headers.get("x-chunk-sha256")! } : {}),
    })
    return jsonResponse({ data: result }, traceId)
  } catch (error) {
    return attachmentResourceErrorResponse(error, traceId)
  }
}

/** 完成上传并校验全部源文件内容。 */
async function completeAttachmentResource(request: Request, sessionID: string, attachmentID: string, store: AttachmentResourceStore, traceId: string): Promise<Response> {
  if (request.method !== "POST") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "附件资源完成只支持 POST 请求", traceId)
  const payload = await readJsonRequest(request)
  const contentLength = request.headers.get("content-length")
  if (payload === undefined && contentLength !== null && Number(contentLength) > 0) return errorResponse(400, "NEXUM_ATTACHMENT_RESOURCE_INVALID", "完成请求体必须是有效 JSON", traceId)
  if (payload !== undefined && (!isRecord(payload) || (payload.sha256 !== undefined && (typeof payload.sha256 !== "string" || !/^[a-f\d]{64}$/i.test(payload.sha256))))) {
    return errorResponse(400, "NEXUM_ATTACHMENT_RESOURCE_INVALID", "sha256 无效", traceId)
  }
  try {
    const resource = await store.complete({
      sessionID,
      attachmentID,
      ...(isRecord(payload) && typeof payload.sha256 === "string" ? { checksum: payload.sha256 } : {}),
    })
    void store.parse({ sessionID, attachmentID }).catch(() => undefined)
    return jsonResponse({ data: resource }, traceId)
  } catch (error) {
    return attachmentResourceErrorResponse(error, traceId)
  }
}

/** 查询当前 Session 自己的附件资源状态。 */
async function getAttachmentResource(sessionID: string, attachmentID: string, store: AttachmentResourceStore, traceId: string): Promise<Response> {
  const resource = await store.get(sessionID, attachmentID)
  if (!resource) return errorResponse(404, "NEXUM_ATTACHMENT_RESOURCE_NOT_FOUND", "附件资源不存在", traceId)
  return jsonResponse({ data: resource }, traceId)
}

/** 在已完成的附件索引上执行有界关键词检索。 */
async function searchAttachmentResource(request: Request, sessionID: string, attachmentID: string, store: AttachmentResourceStore, traceId: string): Promise<Response> {
  if (request.method !== "POST") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "附件资源检索只支持 POST 请求", traceId)
  const payload = await readJsonRequest(request)
  const input = parseAttachmentResourceSearchInput(payload)
  if (!input) return errorResponse(400, "NEXUM_ATTACHMENT_RESOURCE_INVALID", "附件资源检索参数无效", traceId)
  try {
    const results = await store.search({ sessionID, attachmentID, ...input })
    return jsonResponse({ data: results }, traceId)
  } catch (error) {
    return attachmentResourceErrorResponse(error, traceId)
  }
}

/** 从已解析资源中读取指定文件和有界行区间。 */
async function readAttachmentResource(request: Request, sessionID: string, attachmentID: string, url: URL, store: AttachmentResourceStore, traceId: string): Promise<Response> {
  if (request.method !== "GET") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "附件资源读取只支持 GET 请求", traceId)
  const path = url.searchParams.get("path")
  const startLine = parseOptionalPositiveInteger(url.searchParams.get("startLine"))
  const endLine = parseOptionalPositiveInteger(url.searchParams.get("endLine"))
  const maxChars = parseOptionalPositiveInteger(url.searchParams.get("maxChars"))
  if (!path || !isSafeAttachmentPath(path) || (startLine === null || endLine === null || maxChars === null)) {
    return errorResponse(400, "NEXUM_ATTACHMENT_RESOURCE_INVALID", "附件资源读取参数无效", traceId)
  }
  try {
    const input: AttachmentResourceReadInput = {
      sessionID,
      attachmentID,
      path,
      ...(startLine !== undefined ? { startLine } : {}),
      ...(endLine !== undefined ? { endLine } : {}),
      ...(maxChars !== undefined ? { maxChars } : {}),
    }
    return jsonResponse({ data: await store.read(input) }, traceId)
  } catch (error) {
    return attachmentResourceErrorResponse(error, traceId)
  }
}

/** 取消仍未进入 ready 状态的附件资源。 */
async function cancelAttachmentResource(sessionID: string, attachmentID: string, store: AttachmentResourceStore, traceId: string): Promise<Response> {
  try {
    const resource = await store.cancel(sessionID, attachmentID)
    return jsonResponse({ data: resource }, traceId)
  } catch (error) {
    return attachmentResourceErrorResponse(error, traceId)
  }
}

/** 将资源存储错误转换为稳定的 HTTP 错误契约。 */
function attachmentResourceErrorResponse(error: unknown, traceId: string): Response {
  if (!(error instanceof AttachmentResourceStoreError)) return errorResponse(500, "NEXUM_INTERNAL_ERROR", "附件资源暂时不可用", traceId)
  const responses: Record<AttachmentResourceStoreErrorCode, { readonly status: number; readonly code: string; readonly message: string }> = {
    invalid: { status: 400, code: "NEXUM_ATTACHMENT_RESOURCE_INVALID", message: "附件资源参数无效" },
    not_found: { status: 404, code: "NEXUM_ATTACHMENT_RESOURCE_NOT_FOUND", message: "附件资源不存在" },
    not_ready: { status: 409, code: "NEXUM_ATTACHMENT_RESOURCE_NOT_READY", message: "附件资源当前状态不允许此操作" },
    chunk_conflict: { status: 409, code: "NEXUM_ATTACHMENT_RESOURCE_CONFLICT", message: "附件 chunk 内容冲突" },
    too_large: { status: 413, code: "NEXUM_ATTACHMENT_RESOURCE_TOO_LARGE", message: "附件资源超过大小限制" },
    checksum_mismatch: { status: 422, code: "NEXUM_ATTACHMENT_RESOURCE_CHECKSUM_MISMATCH", message: "附件资源校验失败" },
    parse_failed: { status: 422, code: "NEXUM_ATTACHMENT_RESOURCE_PARSE_FAILED", message: "附件解析失败" },
  }
  const response = responses[error.code]
  return errorResponse(response.status, response.code, response.message, traceId)
}

/** 在 HTTP 边界解析并校验附件资源创建元数据。 */
function parseAttachmentResourceCreateInput(value: unknown): NexumAttachmentResourceCreateInput | undefined {
  if (!isRecord(value) || typeof value.name !== "string" || typeof value.mime !== "string" || typeof value.sizeBytes !== "number") return undefined
  if (!Number.isSafeInteger(value.sizeBytes) || value.sizeBytes < 0 || value.name.trim() === "" || value.name.length > 255 || /[\\/]/.test(value.name)) return undefined
  if (!/^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+$/.test(value.mime)) return undefined
  if (value.sha256 !== undefined && (typeof value.sha256 !== "string" || !/^[a-f\d]{64}$/i.test(value.sha256))) return undefined
  return {
    name: value.name,
    mime: value.mime,
    sizeBytes: value.sizeBytes,
    ...(typeof value.sha256 === "string" ? { sha256: value.sha256 } : {}),
  }
}

function parseAttachmentResourceSearchInput(value: unknown): Omit<AttachmentResourceSearchInput, "sessionID" | "attachmentID"> | undefined {
  if (!isRecord(value) || typeof value.query !== "string" || value.query.trim() === "") return undefined
  if (value.limit !== undefined && (typeof value.limit !== "number" || !Number.isSafeInteger(value.limit) || value.limit < 1)) return undefined
  if (value.maxChars !== undefined && (typeof value.maxChars !== "number" || !Number.isSafeInteger(value.maxChars) || value.maxChars < 1)) return undefined
  return {
    query: value.query,
    ...(value.limit !== undefined ? { limit: value.limit } : {}),
    ...(value.maxChars !== undefined ? { maxChars: value.maxChars } : {}),
  }
}

function parseOptionalPositiveInteger(value: string | null): number | undefined | null {
  if (value === null) return undefined
  if (!/^\d+$/.test(value)) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null
}

function isSafeAttachmentPath(value: string): boolean {
  return !isAbsolute(value) && value.split(/[\\/]/).every((segment) => segment !== ".." && segment !== "")
}

/**
 * 处理 Nexum Service 的健康检查与未知路径响应。
 *
 * @param request - 标准 Web 请求
 * @returns caller-safe HTTP 响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
async function handleRequest(
  request: Request,
  sessionService: NexumSessionService,
  createSession: NexumDefaultRuntime["createSession"],
  eventHub: NexumEventHub,
  messageStore: MessageStore,
  publishSkillUpdate: PublishSkillUpdate,
  interactionStore: NexumInteractionStore | undefined,
  localeStore: NexumLocaleStore,
  subagentStore: NexumSubagentStore,
  codingLoop?: NexumCodingLoop,
  subagentCoordinator?: NexumSubagentCoordinator,
  sessionTitleGenerator?: NexumSessionTitleGenerator,
  executionStore?: NexumExecutionStore,
  executionJournal?: NexumExecutionJournalStore,
  goalStore?: NexumGoalStore,
  capabilityManifestStore?: NexumCapabilityManifestStore,
  idempotencyStore?: NexumIdempotencyStore,
  modelSnapshotPort?: NexumModelSnapshotPort,
  modelPools?: NexumApplicationModelCatalog,
  permissionBroker?: NexumPermissionBroker,
  questionPort?: NexumQuestionPort,
  modelConfigStore?: NexumModelConfigStore,
  rolePromptStore?: NexumRolePromptStore,
  modelProbe?: NexumModelProbePort,
  providerCatalog?: NexumProviderCatalogPort,
  skillRegistry?: NexumSkillRegistry,
  skillInvocation?: NexumSkillInvocationPort,
  pluginRegistry?: NexumApplicationPluginRegistry,
  pluginRuntime?: NexumPluginRuntime,
  sessionSkillRuntime?: NexumSessionSkillRuntime,
  sessionToolRuntime?: NexumSessionToolRuntime,
  sessionSkillBindingStore?: NexumSessionSkillBindingStore,
  mcp?: McpPort,
  mcpOAuth?: McpOAuthControlPort,
  mcpConfigStore?: McpServerConfigStore,
  mcpRuntime?: NexumMcpRuntime,
  agentRegistry?: NexumAgentRegistry,
  agentTriggerIntake?: NexumAgentTriggerIntake,
  agentReviewFeedbackStore?: NexumAgentReviewFeedbackStore,
  browserRuntime?: NexumApplicationBrowserRuntime,
  requestId?: string,
  requestTraceId?: string,
  sseHeartbeatMs?: number,
  logger?: NexumLogger,
  workspaceLifecycle?: NexumWorkspaceLifecycleService,
  workspaceLifecycleStores?: NexumWorkspaceLifecycleStores,
  orchestrationExecutor?: NexumOrchestrationExecutor,
  attachmentResourceStore?: AttachmentResourceStore,
  attachmentLimits: NexumAttachmentLimits = DEFAULT_ATTACHMENT_LIMITS,
): Promise<Response> {
  const traceId = requestTraceId ?? traceIdFrom(request.headers.get(TRACE_ID_HEADER))
  const url = new URL(request.url)

  if (url.pathname === `${NEXUM_EXPERIMENTAL_API_PREFIX}/attachment-limits`) {
    if (request.method !== "GET") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    return jsonResponse({ data: attachmentLimits }, traceId)
  }

  const attachmentResourceMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/session/([^/]+)/attachments(?:/([^/]+))?(?:/(chunks|complete|search|read)(?:/(\\d+))?)?$`))
  if (attachmentResourceMatch) {
    return handleAttachmentResourceRequest(
      request,
      url,
      decodeURIComponent(attachmentResourceMatch[1]!),
      attachmentResourceMatch[2] ? decodeURIComponent(attachmentResourceMatch[2]) : undefined,
      attachmentResourceMatch[3] as "chunks" | "complete" | "search" | "read" | undefined,
      attachmentResourceMatch[4] ? Number(attachmentResourceMatch[4]) : undefined,
      sessionService,
      attachmentResourceStore,
      traceId,
      attachmentLimits,
    )
  }

  const todoCreateMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/work-items/todo$`))
  if (todoCreateMatch) {
    if (request.method !== "POST") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    return createTodoWorkItem(request, sessionService, workspaceLifecycle, traceId)
  }
  const workItemsMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/work-items$`))
  if (workItemsMatch) {
    if (request.method !== "GET") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    return listWorkItems(workspaceLifecycleStores, traceId)
  }
  const workItemEventsMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/work-items/([^/]+)/events$`))
  if (workItemEventsMatch) {
    if (request.method !== "GET") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    const afterSequence = parseMessagePageParameter(url.searchParams.get("afterSequence"), undefined)
    if (url.searchParams.has("afterSequence") && afterSequence === undefined) {
      return errorResponse(400, "NEXUM_INVALID_REQUEST", "afterSequence 必须是非负整数", traceId)
    }
    return streamWorkspaceLifecycleEvents(
      decodeURIComponent(workItemEventsMatch[1]!),
      workspaceLifecycleStores,
      eventHub,
      request.headers.get("last-event-id") ?? url.searchParams.get("after"),
      afterSequence,
      traceId,
      requestId,
      sseHeartbeatMs,
    )
  }
  const workItemMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/work-items/([^/]+)$`))
  if (workItemMatch) {
    if (request.method !== "GET") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    return getWorkItem(decodeURIComponent(workItemMatch[1]!), workspaceLifecycleStores, traceId)
  }
  const workspaceMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/workspaces/([^/]+)$`))
  if (workspaceMatch) {
    if (request.method !== "GET") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    return getWorkspace(decodeURIComponent(workspaceMatch[1]!), workspaceLifecycleStores, traceId)
  }

  if (url.pathname === "/health/live" || url.pathname === "/health/ready") {
    if (request.method !== "GET") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    }

    const status = url.pathname === "/health/live" ? "ok" : "ready"
    return jsonResponse({ service: "nexum-server", status }, traceId, false)
  }

  if (url.pathname === "/api/nexum/capabilities") {
    if (request.method !== "GET") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    }
    return jsonResponse(
      {
        data: {
          protocolVersion: NEXUM_PROTOCOL_VERSION,
          transport: { http: "json", events: "sse" },
          features: [...NEXUM_FEATURES],
          eventTypes: [...NEXUM_EVENT_TYPES],
          capabilities: capabilitiesFor(mcp, workspaceLifecycleStores),
        },
      },
      traceId,
    )
  }

  const browserPageActionMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/session/([^/]+)/browser/([^/]+)/page/([^/]+)/(observe|action)$`))
  if (browserPageActionMatch) {
    if (!browserRuntime) return errorResponse(503, "NEXUM_BROWSER_UNAVAILABLE", "Browser Runtime 未配置", traceId)
    const sessionID = decodeURIComponent(browserPageActionMatch[1]!)
    const browserSessionID = decodeURIComponent(browserPageActionMatch[2]!)
    const pageID = decodeURIComponent(browserPageActionMatch[3]!)
    const operation = browserPageActionMatch[4]
    if (request.method === "POST" && operation === "observe") return observeBrowserPage(request, sessionID, browserSessionID, pageID, browserRuntime, sessionService, traceId)
    if (request.method === "POST" && operation === "action") return actBrowserPage(request, sessionID, browserSessionID, pageID, browserRuntime, sessionService, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "Browser Page 操作只支持 POST", traceId)
  }

  const browserPageMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/session/([^/]+)/browser/([^/]+)/page$`))
  if (browserPageMatch) {
    if (!browserRuntime) return errorResponse(503, "NEXUM_BROWSER_UNAVAILABLE", "Browser Runtime 未配置", traceId)
    if (request.method !== "POST") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    return createBrowserPage(request, decodeURIComponent(browserPageMatch[1]!), decodeURIComponent(browserPageMatch[2]!), browserRuntime, sessionService, traceId)
  }

  const browserArtifactsMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/session/([^/]+)/browser/([^/]+)/artifacts$`))
  if (browserArtifactsMatch) {
    if (!browserRuntime) return errorResponse(503, "NEXUM_BROWSER_UNAVAILABLE", "Browser Runtime 未配置", traceId)
    if (request.method !== "GET") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    return listBrowserArtifacts(decodeURIComponent(browserArtifactsMatch[1]!), decodeURIComponent(browserArtifactsMatch[2]!), browserRuntime, sessionService, traceId)
  }

  const browserSessionMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/session/([^/]+)/browser(?:/([^/]+))?$`))
  if (browserSessionMatch) {
    if (!browserRuntime) return errorResponse(503, "NEXUM_BROWSER_UNAVAILABLE", "Browser Runtime 未配置", traceId)
    const sessionID = decodeURIComponent(browserSessionMatch[1]!)
    const browserSessionID = browserSessionMatch[2] ? decodeURIComponent(browserSessionMatch[2]) : undefined
    if (!browserSessionID && request.method === "GET") return listBrowserSessions(sessionID, browserRuntime, sessionService, traceId)
    if (!browserSessionID && request.method === "POST") return createBrowserSession(request, sessionID, browserRuntime, sessionService, traceId)
    if (browserSessionID && request.method === "GET") return getBrowserSession(sessionID, browserSessionID, browserRuntime, sessionService, traceId)
    if (browserSessionID && request.method === "DELETE") return closeBrowserSession(sessionID, browserSessionID, browserRuntime, sessionService, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "Browser Session 操作方法不匹配", traceId)
  }

  if (url.pathname === `${NEXUM_EXPERIMENTAL_API_PREFIX}/mcp`) {
    if (request.method === "GET") return listMcpServers(mcp, url.searchParams.get("sessionID") ?? undefined, traceId)
    if (request.method === "POST") return registerMcpServer(request, mcp, mcpConfigStore, mcpRuntime, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 或 POST 请求", traceId)
  }

  if (url.pathname === `${NEXUM_EXPERIMENTAL_API_PREFIX}/agents`) {
    if (request.method === "GET") return listAgents(agentRegistry, traceId)
    if (request.method === "POST") return registerAgent(request, agentRegistry, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 或 POST 请求", traceId)
  }

  if (url.pathname === `${NEXUM_EXPERIMENTAL_API_PREFIX}/triggers`) {
    if (request.method !== "POST") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    return ingestAgentTrigger(request, agentTriggerIntake, traceId)
  }

  if (url.pathname === `${NEXUM_EXPERIMENTAL_API_PREFIX}/review-feedback`) {
    if (request.method !== "POST") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    return createReviewFeedback(request, agentReviewFeedbackStore, traceId)
  }

  const agentMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/agents/([^/]+)(?:/(health))?$`))
  if (agentMatch) {
    const agentID = decodeURIComponent(agentMatch[1]!)
    if (agentMatch[2] === "health" && request.method === "GET") return getAgentHealth(agentID, agentRegistry, traceId)
    if (!agentMatch[2] && request.method === "PATCH") return updateAgent(request, agentID, agentRegistry, traceId)
    if (!agentMatch[2] && request.method === "GET") return getAgent(agentID, agentRegistry, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "Agent 操作方法不匹配", traceId)
  }

  if (url.pathname === `${NEXUM_EXPERIMENTAL_API_PREFIX}/locale`) {
    if (request.method === "GET") return getLocale(localeStore, traceId)
    if (request.method === "PUT") return updateLocale(request, localeStore, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 或 PUT 请求", traceId)
  }

  if (url.pathname === `${NEXUM_EXPERIMENTAL_API_PREFIX}/capabilities/manifests`) {
    if (request.method === "GET") return listCapabilityManifests(capabilityManifestStore, traceId)
    if (request.method === "POST") return registerCapabilityManifest(request, sessionService, eventHub, capabilityManifestStore, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 或 POST 请求", traceId)
  }

  const capabilityPinMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/session/([^/]+)/capabilities(?:/([^/]+))?$`))
  if (capabilityPinMatch) {
    if (request.method === "GET" && !capabilityPinMatch[2]) return listSessionCapabilityPins(decodeURIComponent(capabilityPinMatch[1]!), sessionService, capabilityManifestStore, traceId)
    if (request.method === "POST" && capabilityPinMatch[2]) return pinSessionCapability(decodeURIComponent(capabilityPinMatch[1]!), decodeURIComponent(capabilityPinMatch[2]), sessionService, eventHub, capabilityManifestStore, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "Capability pin 操作方法不匹配", traceId)
  }

  if (url.pathname === "/api/nexum/plugins") {
    if (request.method !== "GET") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    }
    return listPlugins(pluginRegistry, traceId)
  }

  const pluginOperationMatch = url.pathname.match(/^\/api\/nexum\/plugins\/([^/]+)\/(activate|deactivate)$/)
  if (pluginOperationMatch) {
    const pluginID = decodeURIComponent(pluginOperationMatch[1]!)
    const operation = pluginOperationMatch[2]
    if (request.method !== "POST") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    }
    if (operation === "activate") {
      return activatePlugin(request, pluginID, sessionService, pluginRuntime, eventHub, traceId)
    }
    return deactivatePlugin(request, pluginID, sessionService, pluginRegistry, pluginRuntime, eventHub, traceId)
  }

  const pluginDetailMatch = url.pathname.match(/^\/api\/nexum\/plugins\/([^/]+)$/)
  if (pluginDetailMatch) {
    if (request.method !== "GET") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    }
    return detailPlugin(decodeURIComponent(pluginDetailMatch[1]!), pluginRegistry, pluginRuntime, traceId)
  }

  const mcpOAuthAuthorizeMatch = url.pathname.match(
    new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/mcp/([^/]+)/oauth/authorize$`),
  )
  if (mcpOAuthAuthorizeMatch) {
    if (request.method !== "POST") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    return startMcpOAuth(request, decodeURIComponent(mcpOAuthAuthorizeMatch[1]!), mcp, mcpOAuth, sessionScopeFromUrl(url), traceId)
  }

  const mcpOAuthAttemptMatch = url.pathname.match(
    new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/mcp/oauth/([^/]+)(?:/(complete|cancel))?$`),
  )
  if (mcpOAuthAttemptMatch) {
    const attemptID = decodeURIComponent(mcpOAuthAttemptMatch[1]!)
    const operation = mcpOAuthAttemptMatch[2]
    if (!operation && request.method === "GET") return getMcpOAuthStatus(attemptID, mcpOAuth, traceId)
    if (operation === "complete" && request.method === "POST")
      return completeMcpOAuth(request, attemptID, mcpOAuth, traceId)
    if (operation === "cancel" && request.method === "POST") return cancelMcpOAuth(attemptID, mcpOAuth, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "MCP OAuth 操作方法不匹配", traceId)
  }

  const mcpMatch = url.pathname.match(
    new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/mcp/([^/]+)(?:/(tools|resources|prompts|connect|disconnect|credential-status))?$`),
  )
  if (mcpMatch) {
    const serverID = decodeURIComponent(mcpMatch[1]!)
    const operation = mcpMatch[2]
    const scope = sessionScopeFromUrl(url)
    if (!operation && request.method === "PATCH") return updateMcpServer(request, serverID, scope, mcp, mcpConfigStore, mcpRuntime, traceId)
    if (!operation && request.method === "DELETE") return removeMcpServer(serverID, scope, mcp, mcpConfigStore, traceId)
    if (operation === "tools" && request.method === "GET") return listMcpTools(serverID, scope, mcp, traceId)
    if (operation === "resources" && request.method === "GET") return listMcpResources(serverID, scope, mcp, traceId)
    if (operation === "prompts" && request.method === "GET") return listMcpPrompts(serverID, scope, mcp, traceId)
    if (operation === "credential-status" && request.method === "GET") return getMcpCredentialStatus(serverID, scope, mcpRuntime, traceId)
    if (operation === "connect" && request.method === "POST") return connectMcpServer(serverID, scope, mcp, traceId)
    if (operation === "disconnect" && request.method === "POST") return disconnectMcpServer(serverID, scope, mcp, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "MCP 操作方法不匹配", traceId)
  }

  if (url.pathname === "/api/nexum/session") {
    if (request.method === "GET") return listSessions(sessionService, subagentStore, traceId)
    if (request.method !== "POST") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    }
    return createSessionRequest(request, createSession, modelPools ? undefined : modelSnapshotPort, traceId)
  }

  const subagentPermissionReplyMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/session/([^/]+)/subagents/([^/]+)/permissions/([^/]+)/reply$`))
  if (subagentPermissionReplyMatch) {
    if (request.method !== "POST") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    return replySubagentPermission(
      request,
      decodeURIComponent(subagentPermissionReplyMatch[1]!),
      decodeURIComponent(subagentPermissionReplyMatch[2]!),
      decodeURIComponent(subagentPermissionReplyMatch[3]!),
      sessionService,
      subagentCoordinator,
      interactionStore,
      traceId,
    )
  }
  const subagentPermissionListMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/session/([^/]+)/subagents/([^/]+)/permissions$`))
  if (subagentPermissionListMatch) {
    if (request.method !== "GET") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    return listSubagentPermissions(
      decodeURIComponent(subagentPermissionListMatch[1]!),
      decodeURIComponent(subagentPermissionListMatch[2]!),
      sessionService,
      subagentCoordinator,
      traceId,
    )
  }

  const subagentWorkspaceControlMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/session/([^/]+)/subagents/([^/]+)/workspace/(integrate|cleanup)$`))
  if (subagentWorkspaceControlMatch) {
    if (request.method !== "POST") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    return controlSubagentWorkspace(
      decodeURIComponent(subagentWorkspaceControlMatch[1]!),
      decodeURIComponent(subagentWorkspaceControlMatch[2]!),
      subagentWorkspaceControlMatch[3] as "integrate" | "cleanup",
      sessionService,
      subagentCoordinator,
      requestId,
      traceId,
    )
  }

  const subagentMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/session/([^/]+)/subagents(?:/([^/]+))?(?:/(prompt|cancel|close|result))?$`))
  if (subagentMatch) {
    const parentSessionID = decodeURIComponent(subagentMatch[1]!)
    const childSessionID = subagentMatch[2] ? decodeURIComponent(subagentMatch[2]) : undefined
    const operation = subagentMatch[3]
    if (!childSessionID && request.method === "GET") return listSubagents(parentSessionID, sessionService, subagentCoordinator, traceId)
    if (!childSessionID && request.method === "POST") return spawnSubagent(request, parentSessionID, sessionService, subagentCoordinator, requestId, traceId)
    if (childSessionID && !operation && request.method === "GET") return getSubagent(parentSessionID, childSessionID, sessionService, subagentCoordinator, traceId)
    if (childSessionID && operation === "prompt" && request.method === "POST") return promptSubagent(request, parentSessionID, childSessionID, sessionService, subagentCoordinator, requestId, traceId)
    if (childSessionID && operation === "cancel" && request.method === "POST") return cancelSubagent(parentSessionID, childSessionID, sessionService, subagentCoordinator, traceId)
    if (childSessionID && operation === "close" && request.method === "POST") return closeSubagent(parentSessionID, childSessionID, sessionService, subagentCoordinator, traceId)
    if (childSessionID && operation === "result" && request.method === "GET") return collectSubagent(parentSessionID, childSessionID, sessionService, subagentCoordinator, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "子代理操作方法不匹配", traceId)
  }

  const recoveryMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/recovery$/)
  if (recoveryMatch) {
    if (request.method !== "GET") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    return getSessionRecovery(decodeURIComponent(recoveryMatch[1]!), sessionService, executionStore, traceId)
  }

  const journalMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/session/([^/]+)/executions/([^/]+)/journal$`))
  if (journalMatch) {
    if (request.method !== "GET") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    return getExecutionJournal(
      decodeURIComponent(journalMatch[1]!),
      decodeURIComponent(journalMatch[2]!),
      sessionService,
      executionJournal,
      traceId,
    )
  }

  const eventReplayMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/session/([^/]+)/events$`))
  if (eventReplayMatch) {
    if (request.method !== "GET") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    return replaySessionEvents(
      decodeURIComponent(eventReplayMatch[1]!),
      url,
      sessionService,
      eventHub,
      traceId,
    )
  }

  const interactionListMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/session/([^/]+)/interactions$`))
  if (interactionListMatch) {
    if (request.method !== "GET") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    return listSessionInteractions(decodeURIComponent(interactionListMatch[1]!), sessionService, interactionStore, traceId)
  }

  const goalMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/session/([^/]+)/goals(?:/([^/]+)(?:/(pause|resume|replace|verify|cancel))?)?$`))
  if (goalMatch) {
    return handleGoalRequest(
      request,
      decodeURIComponent(goalMatch[1]!),
      goalMatch[2] ? decodeURIComponent(goalMatch[2]) : undefined,
      goalMatch[3],
      sessionService,
      goalStore,
      idempotencyStore,
      traceId,
    )
  }

  const continueMatch = url.pathname.match(/^\/api\/(?:nexum|experimental\/nexum)\/session\/([^/]+)\/continue$/)
  if (continueMatch) {
    if (request.method !== "POST") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    }
    return continueSession(request, decodeURIComponent(continueMatch[1]!), sessionService, codingLoop, modelSnapshotPort, eventHub, idempotencyStore, traceId, requestId, logger)
  }

  const messagesMatch = url.pathname.match(/^\/api\/(?:nexum|experimental\/nexum)\/session\/([^/]+)\/messages$/)
  if (messagesMatch) {
    if (request.method !== "GET") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    }
    return listSessionMessages(url, decodeURIComponent(messagesMatch[1]!), sessionService, eventHub, messageStore, traceId)
  }

  const attachmentMatch = url.pathname.match(/^\/api\/experimental\/nexum\/session\/([^/]+)\/messages\/([^/]+)\/attachments(?:\/([^/]+))?$/)
  if (attachmentMatch) {
    if (request.method !== "GET") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    }
    const messageIndex = parseDecimalIndex(attachmentMatch[2]!)
    const attachmentIndex = parseDecimalIndex(attachmentMatch[3] ?? "0")
    if (messageIndex === undefined || attachmentIndex === undefined) {
      return errorResponse(400, "NEXUM_INVALID_REQUEST", "消息和附件索引必须是非负整数", traceId)
    }
    return getSessionMessageAttachment(
      decodeURIComponent(attachmentMatch[1]!),
      messageIndex,
      attachmentIndex,
      sessionService,
      messageStore,
      traceId,
    )
  }

  const forkMatch = url.pathname.match(/^\/api\/(?:nexum|experimental\/nexum)\/session\/([^/]+)\/fork$/)
  if (forkMatch) {
    if (request.method !== "POST") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    }
    return forkSession({
      request,
      sessionID: decodeURIComponent(forkMatch[1]!),
      sessionService,
      messageStore,
      sessionSkillRuntime,
      sessionToolRuntime,
      idempotencyStore,
      traceId,
      requestId,
      logger,
    })
  }

  const updateSessionMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)$/)
  const sessionModeMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/mode$/)
  const sessionGoalModeMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/goal-mode$/)
  if (sessionModeMatch) {
    if (request.method !== "PUT") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 PUT 请求", traceId)
    return updateSessionMode(request, decodeURIComponent(sessionModeMatch[1]!), sessionService, traceId)
  }
  if (sessionGoalModeMatch) {
    if (request.method !== "PUT") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 PUT 请求", traceId)
    return updateSessionGoalMode(request, decodeURIComponent(sessionGoalModeMatch[1]!), sessionService, permissionBroker, questionPort, traceId)
  }
  const sessionModelMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/model$/)
  if (sessionModelMatch) {
    if (request.method !== "PUT") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 PUT 请求", traceId)
    return updateSessionModel(
      request,
      decodeURIComponent(sessionModelMatch[1]!),
      sessionService,
      modelSnapshotPort,
      modelPools,
      eventHub,
      traceId,
    )
  }
  const sessionModelsMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/models$/)
  if (sessionModelsMatch) {
    if (request.method !== "PATCH") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 PATCH 请求", traceId)
    return updateSessionModels(
      request,
      decodeURIComponent(sessionModelsMatch[1]!),
      sessionService,
      modelSnapshotPort,
      modelPools,
      eventHub,
      traceId,
    )
  }
  if (updateSessionMatch) {
    const sessionID = decodeURIComponent(updateSessionMatch[1]!)
    if (request.method === "PUT") return updateSession(request, sessionID, sessionService, traceId)
    if (request.method === "DELETE") {
      return deleteSession(
        request,
        { sessionID, messageStore, interactionStore, eventHub, sessionService, sessionSkillBindingStore },
        traceId,
        requestId,
        logger,
      )
    }
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 PUT 或 DELETE 请求", traceId)
  }

  if (url.pathname === "/api/nexum/model") {
    if (request.method === "GET") return getModelConfig(modelConfigStore, traceId)
    if (request.method === "PUT") return updateModelConfig(request, modelConfigStore, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 或 PUT 请求", traceId)
  }

  if (url.pathname === `${NEXUM_EXPERIMENTAL_API_PREFIX}/models`) {
    if (request.method === "GET") return listModelDefinitions(modelConfigStore, traceId)
    if (request.method === "PUT") return upsertModelDefinition(request, modelConfigStore, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 或 PUT 请求", traceId)
  }

  const modelDefaultMatch = url.pathname.match(new RegExp(`^${NEXUM_EXPERIMENTAL_API_PREFIX}/models/([^/]+)/default$`))
  if (modelDefaultMatch) {
    if (request.method !== "PUT") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 PUT 请求", traceId)
    return setDefaultModel(decodeURIComponent(modelDefaultMatch[1]!), modelConfigStore, traceId)
  }

  if (url.pathname === "/api/nexum/model/probe") {
    if (request.method !== "POST") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    }
    return probeModel(request, modelProbe, traceId)
  }

  if (url.pathname === "/api/nexum/providers") {
    if (request.method !== "GET") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    }
    return getProviderCatalog(providerCatalog, modelPools, traceId)
  }

  if (url.pathname === "/api/nexum/role-prompt") {
    if (request.method === "GET") return getRolePrompt(rolePromptStore, traceId)
    if (request.method === "PUT") return updateRolePrompt(request, rolePromptStore, traceId)
    if (request.method === "DELETE") return resetRolePrompt(rolePromptStore, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET、PUT 或 DELETE 请求", traceId)
  }

  if (url.pathname === "/api/nexum/skills") {
    if (request.method !== "GET") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    }
    return listSkills(skillRegistry, traceId)
  }

  if (url.pathname === "/api/nexum/skills/register") {
    if (request.method !== "POST") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    }
    return registerSkill(request, skillRegistry, publishSkillUpdate, traceId)
  }

  if (url.pathname === "/api/nexum/skills/refresh") {
    if (request.method !== "POST") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    }
    return refreshSkills(request, skillRegistry, publishSkillUpdate, traceId)
  }

  if (url.pathname === "/api/nexum/skills/validate") {
    if (request.method !== "POST") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    }
    return validateSkills(request, skillRegistry, publishSkillUpdate, traceId)
  }

  const skillActivateMatch = url.pathname.match(/^\/api\/nexum\/skills\/([^/]+)\/activate$/)
  if (skillActivateMatch) {
    if (request.method !== "POST") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    }
    return activateSkill(request, decodeURIComponent(skillActivateMatch[1]!), sessionService, skillInvocation, traceId)
  }

  const skillSourceMatch = url.pathname.match(/^\/api\/nexum\/skills\/([^/]+)\/source$/)
  if (skillSourceMatch) {
    if (request.method !== "DELETE") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 DELETE 请求", traceId)
    }
    return removeSkillSource(decodeURIComponent(skillSourceMatch[1]!), skillRegistry, publishSkillUpdate, traceId)
  }

  const skillDetailMatch = url.pathname.match(/^\/api\/nexum\/skills\/([^/]+)$/)
  if (skillDetailMatch) {
    const skillID = decodeURIComponent(skillDetailMatch[1]!)
    if (request.method === "GET") return detailSkill(skillID, skillRegistry, traceId)
    if (request.method === "PUT") return updateSkill(request, skillID, skillRegistry, publishSkillUpdate, traceId)
    if (request.method === "DELETE") return unregisterSkill(skillID, skillRegistry, publishSkillUpdate, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET、PUT 或 DELETE 请求", traceId)
  }

  const sessionSkillRefreshMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/skills\/refresh$/)
  if (sessionSkillRefreshMatch) {
    if (request.method !== "POST") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    return refreshSessionSkills(request, decodeURIComponent(sessionSkillRefreshMatch[1]!), sessionService, sessionSkillRuntime, traceId)
  }

  const sessionSkillMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/skills(?:\/([^/]+))?$/)
  if (sessionSkillMatch) {
    const sessionID = decodeURIComponent(sessionSkillMatch[1]!)
    const skillID = sessionSkillMatch[2] ? decodeURIComponent(sessionSkillMatch[2]) : undefined
    if (!skillID && request.method === "GET") return listSessionSkills(sessionID, sessionService, sessionSkillRuntime, traceId)
    if (!skillID && request.method === "POST") return addSessionSkill(request, sessionID, sessionService, sessionSkillRuntime, traceId)
    if (skillID && request.method === "GET") return detailSessionSkill(sessionID, skillID, sessionService, sessionSkillRuntime, traceId)
    if (skillID && request.method === "PUT") return enableSessionSkill(sessionID, skillID, sessionService, sessionSkillRuntime, traceId)
    if (skillID && request.method === "PATCH") return updateSessionSkill(request, sessionID, skillID, sessionService, sessionSkillRuntime, traceId)
    if (skillID && request.method === "DELETE") return removeSessionSkill(sessionID, skillID, sessionService, sessionSkillRuntime, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "Session Skill 路由只支持 GET、POST、PUT、PATCH 或 DELETE 请求", traceId)
  }

  const promptMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/prompt$/)
  if (promptMatch) {
    if (request.method !== "POST") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    }
    return createPrompt(request, decodeURIComponent(promptMatch[1]!), sessionService, messageStore, eventHub, sessionTitleGenerator, codingLoop, modelSnapshotPort, executionStore, idempotencyStore, traceId, requestId, logger, attachmentResourceStore, attachmentLimits)
  }

  const promptListMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/prompts$/)
  if (promptListMatch) {
    if (request.method !== "GET") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    return listPromptQueue(decodeURIComponent(promptListMatch[1]!), sessionService, codingLoop, traceId)
  }

  const steerMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/steer$/)
  if (steerMatch) {
    if (request.method !== "POST") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    return steerPrompt(request, decodeURIComponent(steerMatch[1]!), sessionService, codingLoop, eventHub, idempotencyStore, traceId, requestId, attachmentLimits)
  }

  const promptCancelMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/prompt\/([^/]+)\/cancel$/)
  if (promptCancelMatch) {
    if (request.method !== "POST") return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    return cancelQueuedPrompt(
      request,
      decodeURIComponent(promptCancelMatch[1]!),
      decodeURIComponent(promptCancelMatch[2]!),
      sessionService,
      codingLoop,
      eventHub,
      idempotencyStore,
      traceId,
      requestId,
    )
  }

  const stateMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/state$/)
  if (stateMatch) {
    if (request.method !== "GET") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    }
    return getSessionState(
      decodeURIComponent(stateMatch[1]!),
      sessionService,
      codingLoop,
      executionStore,
      permissionBroker,
      questionPort,
      eventHub,
      traceId,
      interactionStore,
      goalStore,
      capabilityManifestStore,
      orchestrationExecutor,
    )
  }

  const cancelMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/cancel$/)
  if (cancelMatch) {
    if (request.method !== "POST") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    }
    return cancelSession(decodeURIComponent(cancelMatch[1]!), sessionService, codingLoop, traceId, requestId)
  }

  const eventsMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/events$/)
  if (eventsMatch) {
    if (request.method !== "GET") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    }
    const afterSequence = parseMessagePageParameter(url.searchParams.get("afterSequence"), undefined)
    if (url.searchParams.has("afterSequence") && afterSequence === undefined) {
      return errorResponse(400, "NEXUM_INVALID_REQUEST", "afterSequence 必须是非负整数", traceId)
    }
    return streamEvents(
      decodeURIComponent(eventsMatch[1]!),
      sessionService,
      eventHub,
      request.headers.get("last-event-id") ?? url.searchParams.get("after"),
      afterSequence,
      traceId,
      requestId,
      executionStore,
      sseHeartbeatMs,
    )
  }

  if (url.pathname === "/api/nexum/permission/policy") {
    if (request.method === "GET") return listPermissionPolicy(url, sessionService, permissionBroker, traceId)
    if (request.method === "POST") return createPermissionPolicyRule(request, sessionService, permissionBroker, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 或 POST 请求", traceId)
  }

  const permissionPolicyRuleMatch = url.pathname.match(/^\/api\/nexum\/permission\/policy\/([^/]+)$/)
  if (permissionPolicyRuleMatch) {
    const ruleID = decodeURIComponent(permissionPolicyRuleMatch[1]!)
    if (request.method === "PUT") return updatePermissionPolicyRule(request, ruleID, permissionBroker, traceId)
    if (request.method === "DELETE") return deletePermissionPolicyRule(ruleID, permissionBroker, traceId)
    return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 PUT 或 DELETE 请求", traceId)
  }

  const permissionListMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/permission$/)
  if (permissionListMatch) {
    if (request.method !== "GET") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    }
    return listPermissions(decodeURIComponent(permissionListMatch[1]!), sessionService, permissionBroker, traceId)
  }

  const permissionReplyMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/permission\/([^/]+)\/reply$/)
  if (permissionReplyMatch) {
    if (request.method !== "POST") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    }
    return replyPermission(
      request,
      decodeURIComponent(permissionReplyMatch[1]!),
      decodeURIComponent(permissionReplyMatch[2]!),
      sessionService,
      permissionBroker,
      interactionStore,
      idempotencyStore,
      traceId,
    )
  }

  const questionListMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/question$/)
  if (questionListMatch) {
    if (request.method !== "GET") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 GET 请求", traceId)
    }
    return listQuestions(decodeURIComponent(questionListMatch[1]!), sessionService, questionPort, traceId)
  }

  const questionReplyMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/question\/([^/]+)\/reply$/)
  if (questionReplyMatch) {
    if (request.method !== "POST") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    }
    return replyQuestion(
      request,
      decodeURIComponent(questionReplyMatch[1]!),
      decodeURIComponent(questionReplyMatch[2]!),
      sessionService,
      questionPort,
      interactionStore,
      idempotencyStore,
      traceId,
    )
  }

  const questionCancelMatch = url.pathname.match(/^\/api\/nexum\/session\/([^/]+)\/question\/([^/]+)\/cancel$/)
  if (questionCancelMatch) {
    if (request.method !== "POST") {
      return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "只支持 POST 请求", traceId)
    }
    return cancelQuestion(
      decodeURIComponent(questionCancelMatch[1]!),
      decodeURIComponent(questionCancelMatch[2]!),
      sessionService,
      questionPort,
      traceId,
    )
  }

  return errorResponse(404, "NEXUM_ROUTE_NOT_FOUND", "请求路径不存在", traceId)
}

/**
 * 返回项目 Skill root 中的安全摘要。
 *
 * @param skillRegistry - Skill Registry
 * @param traceId - 当前请求链路标识
 * @returns Skill 摘要响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
async function listSkills(skillRegistry: NexumSkillRegistry | undefined, traceId: string): Promise<Response> {
  if (!skillRegistry) return skillRegistryUnavailable(traceId)
  return jsonResponse({ data: await skillRegistry.list() }, traceId)
}

/**
 * 返回一个 Skill 的安全详情，不暴露宿主绝对路径。
 *
 * @param skillID - Skill ID
 * @param skillRegistry - Skill Registry
 * @param traceId - 当前请求链路标识
 * @returns Skill 详情或稳定错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
async function detailSkill(
  skillID: string,
  skillRegistry: NexumSkillRegistry | undefined,
  traceId: string,
): Promise<Response> {
  if (!skillRegistry) return skillRegistryUnavailable(traceId)
  const summary = (await skillRegistry.list()).find((item) => item.id === skillID)
  return summary
    ? jsonResponse({ data: summary }, traceId)
    : errorResponse(404, "NEXUM_SKILL_NOT_FOUND", "Skill 不存在", traceId)
}

/**
 * 按 name/path 幂等注册一个本地 Skill。
 *
 * @param request - 注册请求
 * @param skillRegistry - Skill Registry
 * @param traceId - 当前请求链路标识
 * @returns 注册后的 Skill 摘要
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
async function registerSkill(
  request: Request,
  skillRegistry: NexumSkillRegistry | undefined,
  publishSkillUpdate: PublishSkillUpdate,
  traceId: string,
): Promise<Response> {
  if (!skillRegistry) return skillRegistryUnavailable(traceId)
  const payload = await readJsonRequest(request)
  if (Array.isArray(payload)) {
    const inputs = parseSkillRegisterInputs(payload)
    if (!inputs) return errorResponse(400, "NEXUM_INVALID_REQUEST", "批量注册必须提供 1 到 64 个合法的 name/path 对象，path 必须是绝对路径", traceId)
    if (!skillRegistry.registerMany) return errorResponse(501, "NEXUM_SKILL_BATCH_UNSUPPORTED", "当前 Skill Registry 不支持批量注册", traceId)
    try {
      const data = await skillRegistry.registerMany(inputs)
      await Promise.all(data.map((item) => publishSkillUpdate({ change: "registered", skillID: item.id, status: item.status, sourceKind: item.sourceKind })))
      return jsonResponse({ data }, traceId)
    } catch (error) {
      return skillBatchErrorResponse(error, traceId)
    }
  }
  if (!isRecord(payload) || typeof payload.name !== "string" || !payload.name.trim() || typeof payload.path !== "string" || !payload.path.trim() || !isAbsolute(payload.path.trim())) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "name 必须是非空字符串，path 必须是绝对路径", traceId)
  }
  try {
    const data = await skillRegistry.register({ name: payload.name.trim(), path: payload.path.trim() })
    await publishSkillUpdate({ change: "registered", skillID: data.id, status: data.status, sourceKind: data.sourceKind })
    return jsonResponse({ data }, traceId)
  } catch (error) {
    return skillBatchErrorResponse(error, traceId)
  }
}

/**
 * 解析 Global Skill 批量注册输入。
 *
 * @param value - 请求体中的数组值
 * @returns 规范化后的批量输入或 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function parseSkillRegisterInputs(value: readonly unknown[]): readonly { readonly name: string; readonly path: string }[] | undefined {
  if (value.length === 0 || value.length > 64) return undefined
  const inputs = value.map((item) => {
    if (!isRecord(item) || typeof item.name !== "string" || typeof item.path !== "string") return undefined
    const name = item.name.trim()
    const path = item.path.trim()
    return name && path && isAbsolute(path) ? { name, path } : undefined
  })
  return inputs.every((item): item is { readonly name: string; readonly path: string } => item !== undefined) ? inputs : undefined
}

/**
 * 将批量 Skill 注册错误映射为稳定的 HTTP 响应。
 *
 * @param error - 生命周期操作抛出的错误
 * @param traceId - 当前请求链路标识
 * @returns caller-safe 错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function skillBatchErrorResponse(error: unknown, traceId: string): Response {
  if (error instanceof NexumSkillRegistryError && error.code === "managed_root_not_configured") return errorResponse(503, "NEXUM_SKILL_MANAGED_ROOT_NOT_CONFIGURED", error.message, traceId)
  if (error instanceof NexumSkillRegistryError && error.code === "managed_root_invalid") return errorResponse(500, "NEXUM_SKILL_MANAGED_ROOT_INVALID", error.message, traceId)
  if (error instanceof NexumSkillRegistryError && error.code === "batch_conflict") return errorResponse(409, "NEXUM_SKILL_BATCH_CONFLICT", error.message, traceId)
  if (error instanceof NexumSkillRegistryError && error.code === "batch_invalid") return errorResponse(400, "NEXUM_SKILL_BATCH_INVALID", error.message, traceId)
  return errorResponse(400, "NEXUM_SKILL_REGISTER_FAILED", "Skill 地址无法注册", traceId)
}

async function updateSkill(
  request: Request,
  skillID: string,
  skillRegistry: NexumSkillRegistry | undefined,
  publishSkillUpdate: PublishSkillUpdate,
  traceId: string,
): Promise<Response> {
  if (!skillRegistry?.update) return errorResponse(501, "NEXUM_SKILL_UPDATE_UNSUPPORTED", "当前 Skill Registry 不支持更新", traceId)
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || typeof payload.name !== "string" || payload.name.trim() !== skillID || typeof payload.path !== "string" || !payload.path.trim()) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "name 必须与路径中的 Skill name 一致，path 必须是非空字符串", traceId)
  }
  const input: NexumSkillUpdateInput = { name: payload.name.trim(), path: payload.path.trim() }
  try {
    const data = await skillRegistry.update(input)
    await publishSkillUpdate({ change: "refreshed", skillID: data.id, status: data.status, sourceKind: data.sourceKind })
    return jsonResponse({ data }, traceId)
  } catch (error) {
    if (error instanceof NexumSkillRegistryError && error.code === "builtin") return errorResponse(409, "NEXUM_SKILL_BUILTIN", error.message, traceId)
    if (error instanceof NexumSkillRegistryError && error.code === "managed_root_not_configured") return errorResponse(503, "NEXUM_SKILL_MANAGED_ROOT_NOT_CONFIGURED", error.message, traceId)
    if (error instanceof NexumSkillRegistryError && error.code === "managed_root_invalid") return errorResponse(500, "NEXUM_SKILL_MANAGED_ROOT_INVALID", error.message, traceId)
    return errorResponse(400, "NEXUM_SKILL_UPDATE_FAILED", "Skill 更新失败", traceId)
  }
}

/**
 * 重新扫描配置 Skill root 并返回最新摘要。
 *
 * @param skillRegistry - Skill Registry
 * @param traceId - 当前请求链路标识
 * @returns 最新 Skill 摘要数组
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
async function refreshSkills(
  request: Request,
  skillRegistry: NexumSkillRegistry | undefined,
  publishSkillUpdate: PublishSkillUpdate,
  traceId: string,
): Promise<Response> {
  if (!skillRegistry) return skillRegistryUnavailable(traceId)
  const payload = (await readJsonRequest(request)) ?? {}
  if (!isRecord(payload) || (payload.name !== undefined && typeof payload.name !== "string")) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "name 必须是字符串", traceId)
  }
  await skillRegistry.refresh(payload.name)
  const data = await skillRegistry.list()
  const updated = payload.name === undefined ? data : data.filter((skill) => skill.id === payload.name)
  await Promise.all(
    updated.map((skill) => publishSkillUpdate({ change: "refreshed", skillID: skill.id, status: skill.status, sourceKind: skill.sourceKind })),
  )
  return jsonResponse({ data }, traceId)
}

/**
 * 取消注册一个 Skill，不操作源目录。
 * @param skillID - 路径中的 Skill ID
 * @param skillRegistry - Skill Registry
 * @param traceId - 当前请求链路标识
 * @returns 空成功响应或稳定错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-23
 */
async function unregisterSkill(
  skillID: string,
  skillRegistry: NexumSkillRegistry | undefined,
  publishSkillUpdate: PublishSkillUpdate,
  traceId: string,
): Promise<Response> {
  if (!skillRegistry) return skillRegistryUnavailable(traceId)
  try {
    await skillRegistry.unregister(skillID)
    await publishSkillUpdate({ change: "unregistered", skillID, sourceKind: "registered" })
    return jsonResponse({ data: { id: skillID, deleted: true } }, traceId)
  } catch (error) {
    if (error instanceof NexumSkillRegistryError && error.code === "builtin") {
      return errorResponse(409, "NEXUM_SKILL_BUILTIN", error.message, traceId)
    }
    if (error instanceof NexumSkillRegistryError && error.code === "source_remove_failed") {
      return errorResponse(500, "NEXUM_SKILL_SOURCE_DELETE_FAILED", error.message, traceId)
    }
    if (error instanceof NexumSkillRegistryError && error.code === "persistence_failed") {
      return errorResponse(500, "NEXUM_SKILL_REGISTRY_STORAGE_FAILED", error.message, traceId)
    }
    return errorResponse(404, "NEXUM_SKILL_NOT_FOUND", "Skill 未注册", traceId)
  }
}

/**
 * 删除受控 Global 目录中的内置 Skill 副本。
 *
 * @param skillID - 路径中的 Skill ID
 * @param skillRegistry - Skill Registry
 * @param publishSkillUpdate - Skill 更新事件发布器
 * @param traceId - 当前请求链路标识
 * @returns 删除结果或稳定错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-28
 */
async function removeSkillSource(
  skillID: string,
  skillRegistry: NexumSkillRegistry | undefined,
  publishSkillUpdate: PublishSkillUpdate,
  traceId: string,
): Promise<Response> {
  if (!skillRegistry) return skillRegistryUnavailable(traceId)
  try {
    await skillRegistry.remove(skillID)
    await publishSkillUpdate({ change: "removed", skillID, sourceKind: "builtin" })
    return jsonResponse({ data: { id: skillID, deleted: true, sourceDeleted: true } }, traceId)
  } catch (error) {
    if (error instanceof NexumSkillRegistryError) {
      if (error.code === "source_remove_failed") return errorResponse(500, "NEXUM_SKILL_SOURCE_DELETE_FAILED", error.message, traceId)
      if (error.code === "persistence_failed") return errorResponse(500, "NEXUM_SKILL_REGISTRY_STORAGE_FAILED", error.message, traceId)
      return errorResponse(409, "NEXUM_SKILL_SOURCE_NOT_REMOVABLE", error.message, traceId)
    }
    return errorResponse(404, "NEXUM_SKILL_NOT_FOUND", "Skill 未注册", traceId)
  }
}

/**
 * 校验全部 Skill 或指定 ID 的安全状态。
 *
 * @param request - 校验请求
 * @param skillRegistry - Skill Registry
 * @param traceId - 当前请求链路标识
 * @returns 校验结果和安全摘要
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
async function validateSkills(
  request: Request,
  skillRegistry: NexumSkillRegistry | undefined,
  publishSkillUpdate: PublishSkillUpdate,
  traceId: string,
): Promise<Response> {
  if (!skillRegistry) return skillRegistryUnavailable(traceId)
  const payload = (await readJsonRequest(request)) ?? {}
  if (!isRecord(payload) || (payload.name !== undefined && typeof payload.name !== "string")) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "name 必须是字符串", traceId)
  }
  await skillRegistry.refresh(payload.name)
  const summaries = await skillRegistry.list()
  const data = payload.name === undefined ? summaries : summaries.filter((item) => item.id === payload.name)
  await Promise.all(
    data.map((skill) => publishSkillUpdate({ change: "validated", skillID: skill.id, status: skill.status, sourceKind: skill.sourceKind })),
  )
  return jsonResponse(
    { data: { valid: data.length > 0 && data.every((item) => item.status === "ready"), data } },
    traceId,
  )
}

/**
 * 通过 Core Skill InvocationPort 激活指定 Skill。
 *
 * @param request - 激活请求
 * @param skillID - 路径中的 Skill ID
 * @param sessionService - Session 查询服务
 * @param skillInvocation - Core Skill 激活端口
 * @param traceId - 当前请求链路标识
 * @returns Prompt attachment 或稳定错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
async function activateSkill(
  request: Request,
  skillID: string,
  sessionService: NexumSessionService,
  skillInvocation: NexumSkillInvocationPort | undefined,
  traceId: string,
): Promise<Response> {
  if (!skillInvocation) return skillRegistryUnavailable(traceId)
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || typeof payload.sessionID !== "string" || typeof payload.text !== "string") {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "sessionID 和 text 必须是字符串", traceId)
  }
  if (!(await sessionService.get(payload.sessionID))) {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  try {
    const text = ensureSkillMention(payload.text, skillID)
    const start = text.indexOf(`@${skillID}`)
    const skills: NexumSkillReference[] = [{ id: skillID, name: skillID, mention: { start, end: start + skillID.length + 1, text: `@${skillID}` } }]
    const prompt = await skillInvocation.resolve({ sessionID: payload.sessionID, text, skills })
    return jsonResponse({ data: prompt }, traceId)
  } catch (error) {
    return skillInvocationErrorResponse(error, traceId)
  }
}

async function listSessionSkills(
  sessionID: string,
  sessionService: NexumSessionService,
  sessionSkillRuntime: NexumSessionSkillRuntime | undefined,
  traceId: string,
): Promise<Response> {
  if (!sessionSkillRuntime) return sessionSkillRuntimeUnavailable(traceId)
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  try {
    const data = (await sessionSkillRuntime.list(sessionID)).map(toSessionSkill)
    return jsonResponse({ data }, traceId)
  } catch {
    return errorResponse(500, "NEXUM_SESSION_SKILL_STORAGE_FAILED", "Session Skill 状态读取失败", traceId)
  }
}

async function detailSessionSkill(
  sessionID: string,
  skillID: string,
  sessionService: NexumSessionService,
  sessionSkillRuntime: NexumSessionSkillRuntime | undefined,
  traceId: string,
): Promise<Response> {
  if (!sessionSkillRuntime) return sessionSkillRuntimeUnavailable(traceId)
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  try {
    const state = (await sessionSkillRuntime.list(sessionID)).find((item) => item.skillID === skillID)
    return state
      ? jsonResponse({ data: toSessionSkill(state) }, traceId)
      : errorResponse(404, "NEXUM_SKILL_NOT_FOUND", "Session Skill 不存在", traceId)
  } catch {
    return errorResponse(500, "NEXUM_SESSION_SKILL_STORAGE_FAILED", "Session Skill 状态读取失败", traceId)
  }
}

async function refreshSessionSkills(
  request: Request,
  sessionID: string,
  sessionService: NexumSessionService,
  sessionSkillRuntime: NexumSessionSkillRuntime | undefined,
  traceId: string,
): Promise<Response> {
  if (!sessionSkillRuntime) return sessionSkillRuntimeUnavailable(traceId)
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  const payload = (await readJsonRequest(request)) ?? {}
  if (!isRecord(payload) || (payload.name !== undefined && typeof payload.name !== "string")) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "name 必须是字符串", traceId)
  }
  try {
    const data = await sessionSkillRuntime.refresh(sessionID, payload.name)
    return jsonResponse({ data }, traceId)
  } catch {
    return errorResponse(500, "NEXUM_SESSION_SKILL_STORAGE_FAILED", "Session Skill 状态刷新失败", traceId)
  }
}

async function enableSessionSkill(
  sessionID: string,
  skillID: string,
  sessionService: NexumSessionService,
  sessionSkillRuntime: NexumSessionSkillRuntime | undefined,
  traceId: string,
): Promise<Response> {
  if (!sessionSkillRuntime) return sessionSkillRuntimeUnavailable(traceId)
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  try {
    await sessionSkillRuntime.enable(sessionID, skillID)
    const state = (await sessionSkillRuntime.list(sessionID)).find((item) => item.skillID === skillID)
    if (!state) return errorResponse(500, "NEXUM_SESSION_SKILL_STORAGE_FAILED", "Session Skill 状态读取失败", traceId)
    return jsonResponse({ data: toSessionSkill(state) }, traceId)
  } catch (error) {
    return skillInvocationErrorResponse(error, traceId)
  }
}

async function addSessionSkill(
  request: Request,
  sessionID: string,
  sessionService: NexumSessionService,
  sessionSkillRuntime: NexumSessionSkillRuntime | undefined,
  traceId: string,
): Promise<Response> {
  if (!sessionSkillRuntime) return sessionSkillRuntimeUnavailable(traceId)
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  const payload = await readJsonRequest(request)
  if (Array.isArray(payload)) {
    const inputs = parseSessionSkillSources(payload)
    if (!inputs || inputs.length === 0) return errorResponse(400, "NEXUM_INVALID_REQUEST", "批量添加必须提供 1 到 64 个合法的 name/path 对象", traceId)
    if (!sessionSkillRuntime.addMany) return errorResponse(501, "NEXUM_SESSION_SKILL_BATCH_UNSUPPORTED", "当前 Session Skill Runtime 不支持批量添加", traceId)
    try {
      const bindings = await sessionSkillRuntime.addMany(sessionID, inputs)
      const states = await sessionSkillRuntime.list(sessionID)
      const data = bindings.map((binding) => states.find((item) => item.skillID === binding.skillID)).filter((state): state is NexumSessionSkillState => state !== undefined).map(toSessionSkill)
      return data.length === bindings.length ? jsonResponse({ data }, traceId) : errorResponse(500, "NEXUM_SESSION_SKILL_STORAGE_FAILED", "Session Skill 状态读取失败", traceId)
    } catch (error) {
      return skillInvocationErrorResponse(error, traceId)
    }
  }
  const input = parseSessionSkillSources([payload])?.[0]
  if (!input) return errorResponse(400, "NEXUM_INVALID_REQUEST", "必须提供 name，可选 path", traceId)
  try {
    const binding = await sessionSkillRuntime.add(sessionID, input)
    const state = (await sessionSkillRuntime.list(sessionID)).find((item) => item.skillID === binding.skillID)
    return state ? jsonResponse({ data: toSessionSkill(state) }, traceId) : errorResponse(500, "NEXUM_SESSION_SKILL_STORAGE_FAILED", "Session Skill 状态读取失败", traceId)
  } catch (error) {
    return skillInvocationErrorResponse(error, traceId)
  }
}

async function updateSessionSkill(
  request: Request,
  sessionID: string,
  skillID: string,
  sessionService: NexumSessionService,
  sessionSkillRuntime: NexumSessionSkillRuntime | undefined,
  traceId: string,
): Promise<Response> {
  if (!sessionSkillRuntime) return sessionSkillRuntimeUnavailable(traceId)
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || typeof payload.name !== "string" || payload.name.trim() !== skillID || typeof payload.path !== "string" || !payload.path.trim()) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "name 必须与路径中的 Skill name 一致，path 必须是非空字符串", traceId)
  }
  try {
    await sessionSkillRuntime.update(sessionID, skillID, { name: payload.name.trim(), path: payload.path.trim() })
    const state = (await sessionSkillRuntime.list(sessionID)).find((item) => item.skillID === skillID)
    return state ? jsonResponse({ data: toSessionSkill(state) }, traceId) : errorResponse(500, "NEXUM_SESSION_SKILL_STORAGE_FAILED", "Session Skill 状态读取失败", traceId)
  } catch (error) {
    return skillInvocationErrorResponse(error, traceId)
  }
}

async function removeSessionSkill(
  sessionID: string,
  skillID: string,
  sessionService: NexumSessionService,
  sessionSkillRuntime: NexumSessionSkillRuntime | undefined,
  traceId: string,
): Promise<Response> {
  if (!sessionSkillRuntime) return sessionSkillRuntimeUnavailable(traceId)
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  try {
    await sessionSkillRuntime.remove(sessionID, skillID)
    const data: NexumSessionSkillDisableResult = { skillID, disabled: true }
    return jsonResponse({ data }, traceId)
  } catch {
    return errorResponse(500, "NEXUM_SESSION_SKILL_STORAGE_FAILED", "Session Skill 状态写入失败", traceId)
  }
}

function toSessionSkill(state: NexumSessionSkillState): NexumSessionSkill {
  return {
    skillID: state.skillID,
    skillDigest: state.skillDigest,
    status: state.status,
    updatedAt: state.updatedAt,
    ...(state.summary ? { skill: state.summary } : {}),
  }
}

/**
 * 确保显式激活接口不会意外激活其它 Skill。
 *
 * @param text - 调用方 Prompt
 * @param skillID - 路径中的 Skill ID
 * @returns 至少包含目标 Skill mention 的 Prompt
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
function ensureSkillMention(text: string, skillID: string): string {
  return text.includes(`@${skillID}`) ? text : `${text.trim()} @${skillID}`.trim()
}

/**
 * 把 Core Skill 激活错误转换为稳定 HTTP 错误。
 *
 * @param error - Core 端口抛出的错误
 * @param traceId - 当前请求链路标识
 * @returns caller-safe HTTP 错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
function skillInvocationErrorResponse(error: unknown, traceId: string): Response {
  if (error instanceof NexumSkillRegistryError && error.code === "managed_root_not_configured") {
    return errorResponse(503, "NEXUM_SKILL_MANAGED_ROOT_NOT_CONFIGURED", error.message, traceId)
  }
  if (error instanceof NexumSkillRegistryError && error.code === "managed_root_invalid") {
    return errorResponse(500, "NEXUM_SKILL_MANAGED_ROOT_INVALID", error.message, traceId)
  }
  if (!(error instanceof NexumSkillInvocationError)) {
    return errorResponse(500, "NEXUM_SKILL_ACTIVATION_FAILED", "Skill 激活失败", traceId)
  }
  if (error.code === "skill_not_found") {
    return errorResponse(404, "NEXUM_SKILL_NOT_FOUND", "Skill 不存在", traceId)
  }
  if (error.code === "skill_not_ready") {
    return errorResponse(409, "NEXUM_SKILL_NOT_READY", "Skill 当前不可激活", traceId)
  }
  return errorResponse(409, "NEXUM_SKILL_PERMISSION_DENIED", "Skill 权限被拒绝", traceId)
}

/**
 * 返回已发现的 Plugin 安全摘要。
 *
 * @param pluginRegistry - Application Plugin Registry
 * @param traceId - 当前请求链路标识
 * @returns Plugin 摘要响应
 * @author lvdaxianer@yeah.net
 * @date 2026-12-06
 */
async function listPlugins(
  pluginRegistry: NexumApplicationPluginRegistry | undefined,
  traceId: string,
): Promise<Response> {
  if (!pluginRegistry) return pluginRuntimeUnavailable(traceId)
  return jsonResponse({ data: await pluginRegistry.list() }, traceId)
}

/**
 * 返回 Plugin 摘要和当前已挂载的 Session 列表。
 *
 * @param pluginID - Plugin ID
 * @param pluginRegistry - Application Plugin Registry
 * @param pluginRuntime - Plugin Session Runtime
 * @param traceId - 当前请求链路标识
 * @returns Plugin 详情或稳定错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-12-06
 */
async function detailPlugin(
  pluginID: string,
  pluginRegistry: NexumApplicationPluginRegistry | undefined,
  pluginRuntime: NexumPluginRuntime | undefined,
  traceId: string,
): Promise<Response> {
  if (!pluginRegistry) return pluginRuntimeUnavailable(traceId)
  const summary = (await pluginRegistry.list()).find((item) => item.id === pluginID)
  if (!summary) return errorResponse(404, "NEXUM_PLUGIN_NOT_FOUND", "Plugin 不存在", traceId)
  const activeSessions = pluginRuntime ? await pluginRuntime.listActiveSessions(pluginID) : []
  return jsonResponse({ data: { ...summary, activeSessions } }, traceId)
}

/**
 * 在当前 Session 激活 Plugin，并发布生命周期事件。
 *
 * @param request - 激活请求
 * @param pluginID - Plugin ID
 * @param sessionService - Session 查询服务
 * @param pluginRuntime - Plugin Session Runtime
 * @param eventHub - Session 事件 Hub
 * @param traceId - 当前请求链路标识
 * @returns 激活结果或稳定错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-12-06
 */
async function activatePlugin(
  request: Request,
  pluginID: string,
  sessionService: NexumSessionService,
  pluginRuntime: NexumPluginRuntime | undefined,
  eventHub: NexumEventHub,
  traceId: string,
): Promise<Response> {
  if (!pluginRuntime) return pluginRuntimeUnavailable(traceId)
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || typeof payload.sessionID !== "string" || !isPluginSource(payload.source)) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "sessionID 必须是字符串，source 必须是 explicit 或 automatic", traceId)
  }
  const session = await sessionService.get(payload.sessionID)
  if (!session) {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  const source = payload.source ?? "explicit"
  try {
    const result = await pluginRuntime.activate({
      sessionID: payload.sessionID,
      pluginID,
      source,
      ...(session.extensionContext ? { extensionContext: session.extensionContext } : {}),
    })
    await publishPluginLifecycle(eventHub, payload.sessionID, "plugin.activated", {
      change: "activated",
      pluginID,
      status: "active",
      source,
    })
    return jsonResponse({ data: { ...result, sessionID: payload.sessionID } }, traceId)
  } catch (error) {
    const errorCode = pluginErrorCode(error)
    await publishPluginLifecycle(eventHub, payload.sessionID, "plugin.failed", {
      change: "failed",
      pluginID,
      status: "failed",
      ...(errorCode ? { errorCode } : {}),
    })
    return pluginControlErrorResponse(error, traceId)
  }
}

/**
 * 在当前 Session 停用 Plugin，并在能力撤销后发布事件。
 *
 * @param request - 停用请求
 * @param pluginID - Plugin ID
 * @param sessionService - Session 查询服务
 * @param pluginRegistry - Application Plugin Registry
 * @param pluginRuntime - Plugin Session Runtime
 * @param eventHub - Session 事件 Hub
 * @param traceId - 当前请求链路标识
 * @returns 停用结果或稳定错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-12-06
 */
async function deactivatePlugin(
  request: Request,
  pluginID: string,
  sessionService: NexumSessionService,
  pluginRegistry: NexumApplicationPluginRegistry | undefined,
  pluginRuntime: NexumPluginRuntime | undefined,
  eventHub: NexumEventHub,
  traceId: string,
): Promise<Response> {
  if (!pluginRegistry || !pluginRuntime) return pluginRuntimeUnavailable(traceId)
  if (!(await pluginRegistry.get(pluginID))) {
    return errorResponse(404, "NEXUM_PLUGIN_NOT_FOUND", "Plugin 不存在", traceId)
  }
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || typeof payload.sessionID !== "string") {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "sessionID 必须是字符串", traceId)
  }
  if (!(await sessionService.get(payload.sessionID))) {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  try {
    await pluginRuntime.deactivate({ sessionID: payload.sessionID, pluginID })
    await publishPluginLifecycle(eventHub, payload.sessionID, "plugin.deactivated", {
      change: "deactivated",
      pluginID,
      status: "registered",
    })
    return jsonResponse({ data: { pluginID, sessionID: payload.sessionID, status: "deactivated" } }, traceId)
  } catch (error) {
    return pluginControlErrorResponse(error, traceId)
  }
}

/**
 * 把 Plugin 生命周期事件写入当前 Session 的事件流。
 *
 * @param eventHub - Session 事件 Hub
 * @param sessionID - Session ID
 * @param type - 生命周期事件类型
 * @param data - 事件数据
 * @returns 事件发布完成 Promise
 * @author lvdaxianer@yeah.net
 * @date 2026-12-06
 */
async function publishPluginLifecycle(
  eventHub: NexumEventHub,
  sessionID: string,
  type: "plugin.activated" | "plugin.failed" | "plugin.deactivated",
  data: Record<string, unknown>,
): Promise<void> {
  await eventHub.publish({
    eventID: crypto.randomUUID(),
    runID: `plugin:${data.pluginID ?? "unknown"}`,
    type,
    sessionID,
    sequence: await eventHub.nextSequence(sessionID),
    occurredAt: new Date().toISOString(),
    data,
  })
}

/** 将 Plugin Runtime 错误映射为 HTTP 控制面响应。 */
function pluginControlErrorResponse(error: unknown, traceId: string): Response {
  if (error instanceof NexumPluginRuntimeError) {
    if (error.code === "plugin_unmount_failed") {
      return errorResponse(409, "NEXUM_PLUGIN_DEACTIVATION_FAILED", "Plugin 停用失败", traceId)
    }
    return errorResponse(409, "NEXUM_PLUGIN_MOUNT_FAILED", "Plugin 挂载失败", traceId)
  }
  if (error instanceof NexumPluginInvocationError) {
    if (error.code === "plugin_not_found") return errorResponse(404, "NEXUM_PLUGIN_NOT_FOUND", "Plugin 不存在", traceId)
    if (error.code === "plugin_not_ready") return errorResponse(409, "NEXUM_PLUGIN_NOT_READY", "Plugin 当前不可激活", traceId)
    if (error.code === "plugin_permission_denied") return errorResponse(403, "NEXUM_PLUGIN_PERMISSION_DENIED", "Plugin 权限被拒绝", traceId)
  }
  return errorResponse(500, "NEXUM_PLUGIN_ACTIVATION_FAILED", "Plugin 激活失败", traceId)
}

/** 提取 Plugin 控制面事件使用的稳定错误码。 */
function pluginErrorCode(error: unknown): string | undefined {
  if (error instanceof NexumPluginRuntimeError) return error.code
  if (error instanceof NexumPluginInvocationError) return error.code
  return undefined
}

/** 校验 Plugin 激活来源。 */
function isPluginSource(input: unknown): input is "explicit" | "automatic" | undefined {
  return input === undefined || input === "explicit" || input === "automatic"
}

/** 返回未配置 Plugin Runtime 时的稳定响应。 */
function pluginRuntimeUnavailable(traceId: string): Response {
  return errorResponse(503, "NEXUM_PLUGIN_RUNTIME_NOT_CONFIGURED", "Nexum Plugin Runtime 尚未配置", traceId)
}

function capabilitiesFor(mcp: McpPort | undefined, workspaceLifecycleStores?: NexumWorkspaceLifecycleStores) {
  if (!mcp && workspaceLifecycleStores) return [...NEXUM_CAPABILITIES]
  return NEXUM_CAPABILITIES.map((capability) =>
    capability.id === "mcp"
      ? { ...capability, status: "enabled" as const }
      : capability.id === "workspace_lifecycle" && !workspaceLifecycleStores
        ? { ...capability, status: "disabled" as const }
        : capability,
  )
}

/**
 * 返回当前全局语言及其安全的公开 Prompt 元数据。
 *
 * @param localeStore - 全局语言持久化端口
 * @param traceId - 当前请求链路标识
 * @returns 当前语言的版本化 JSON 响应
 */
async function getLocale(localeStore: NexumLocaleStore, traceId: string): Promise<Response> {
  try {
    return jsonResponse({ data: toLocaleResponse(await localeStore.get()) }, traceId)
  } catch {
    return errorResponse(500, "NEXUM_LOCALE_STORAGE_FAILED", "语言设置读取失败", traceId)
  }
}

/**
 * 校验并更新全局语言；已创建 Session 的 Prompt 快照不会被修改。
 *
 * @param request - 包含 locale 的 JSON 请求
 * @param localeStore - 全局语言持久化端口
 * @param traceId - 当前请求链路标识
 * @returns 更新后的语言响应或 caller-safe 错误
 */
async function updateLocale(request: Request, localeStore: NexumLocaleStore, traceId: string): Promise<Response> {
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || typeof payload.locale !== "string") {
    return errorResponse(400, NEXUM_INVALID_LOCALE, "locale 必须是 zh-CN、en-US 或 ja-JP", traceId)
  }

  try {
    await localeStore.set(requireNexumLocale(payload.locale))
    return jsonResponse({ data: toLocaleResponse(await localeStore.get()) }, traceId)
  } catch (error) {
    if (error instanceof NexumLocaleError) {
      return errorResponse(400, NEXUM_INVALID_LOCALE, "locale 必须是 zh-CN、en-US 或 ja-JP", traceId)
    }
    return errorResponse(500, "NEXUM_LOCALE_STORAGE_FAILED", "语言设置保存失败", traceId)
  }
}

/**
 * 把 Core Prompt Profile 限制为可对外发布的语言元数据。
 *
 * @param locale - 已在边界处校验过的语言
 * @returns 不含内部 systemPrompt 的协议响应
 */
function toLocaleResponse(locale: NexumLocale): NexumLocaleResponse {
  const profile = createNexumPromptProfile(locale)
  return {
    locale,
    promptProfile: toPublicPromptProfile(profile),
  }
}

/**
 * 删除内部 systemPrompt，避免把运行时注入模板暴露给 HTTP 客户端。
 *
 * @param profile - Core 生成的完整 Prompt Profile
 * @returns 可安全序列化的公开 Profile
 */
function toPublicPromptProfile(profile: ReturnType<typeof createNexumPromptProfile>): NexumPromptProfile {
  return {
    version: profile.version,
    locale: profile.locale,
    displayName: profile.displayName,
    outputLanguage: profile.outputLanguage,
    reasoningLanguage: profile.reasoningLanguage,
  }
}

async function ingestAgentTrigger(
  request: Request,
  intake: NexumAgentTriggerIntake | undefined,
  traceId: string,
): Promise<Response> {
  if (!intake) return errorResponse(503, "NEXUM_TRIGGER_INTAKE_NOT_CONFIGURED", "Agent Trigger Intake 尚未配置", traceId)
  const input = parseAgentTriggerInput(await readJsonRequest(request))
  if (!input) return errorResponse(400, "NEXUM_TRIGGER_INVALID_REQUEST", "外部事件参数无效", traceId)
  try {
    return jsonResponse({ data: await intake.ingest(input) }, traceId)
  } catch (error) {
    return agentTriggerErrorResponse(error, traceId)
  }
}

function parseAgentTriggerInput(value: unknown): AgentTriggerInput | undefined {
  if (!isRecord(value)) return undefined
  if (
    typeof value.deliveryID !== "string" ||
    !isSafeTriggerID(value.deliveryID) ||
    typeof value.source !== "string" ||
    !isSafeTriggerID(value.source) ||
    typeof value.eventType !== "string" ||
    value.eventType.trim().length === 0 ||
    value.eventType.length > 256 ||
    typeof value.occurredAt !== "string" ||
    !Number.isFinite(Date.parse(value.occurredAt)) ||
    !isAgentMetadata(value.payload) ||
    !isOptionalTriggerString(value.actor) ||
    !isOptionalTriggerString(value.subject) ||
    !isOptionalTriggerString(value.from) ||
    !isOptionalTriggerString(value.state)
  ) return undefined
  return {
    deliveryID: value.deliveryID,
    source: value.source,
    eventType: value.eventType,
    occurredAt: value.occurredAt,
    payload: value.payload ?? {},
    ...(typeof value.actor === "string" ? { actor: value.actor } : {}),
    ...(typeof value.subject === "string" ? { subject: value.subject } : {}),
    ...(typeof value.from === "string" ? { from: value.from } : {}),
    ...(typeof value.state === "string" ? { state: value.state } : {}),
  }
}

function isOptionalTriggerString(value: unknown): value is string | undefined {
  return value === undefined || (typeof value === "string" && value.length <= 256)
}

function isSafeTriggerID(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value)
}

function agentTriggerErrorResponse(error: unknown, traceId: string): Response {
  if (!(error instanceof NexumAgentTriggerError)) {
    return errorResponse(500, "NEXUM_TRIGGER_OPERATION_FAILED", "外部事件处理失败", traceId)
  }
  const statuses = {
    invalid_rule: 422,
    invalid_event: 400,
    unknown_task: 404,
    duplicate_rule: 409,
  } as const
  const codes = {
    invalid_rule: "NEXUM_TRIGGER_INVALID_RULE",
    invalid_event: "NEXUM_TRIGGER_INVALID_REQUEST",
    unknown_task: "NEXUM_TRIGGER_TARGET_NOT_FOUND",
    duplicate_rule: "NEXUM_TRIGGER_DUPLICATE_RULE",
  } as const
  return errorResponse(statuses[error.code], codes[error.code], error.message, traceId)
}

async function createReviewFeedback(
  request: Request,
  store: NexumAgentReviewFeedbackStore | undefined,
  traceId: string,
): Promise<Response> {
  if (!store) return errorResponse(503, "NEXUM_REVIEW_FEEDBACK_NOT_CONFIGURED", "Review Feedback Store 尚未配置", traceId)
  const input = parseReviewFeedbackInput(await readJsonRequest(request))
  if (!input) return errorResponse(400, "NEXUM_REVIEW_FEEDBACK_INVALID", "Review 反馈必须包含目标、文件、revision、行区间和正文", traceId)
  try {
    return jsonResponse({ data: await store.create(input) }, traceId)
  } catch (error) {
    return reviewFeedbackErrorResponse(error, traceId)
  }
}

function parseReviewFeedbackInput(value: unknown): AgentReviewFeedbackInput | undefined {
  if (!isRecord(value)) return undefined
  if (
    typeof value.feedbackID !== "string" ||
    !isSafeTriggerID(value.feedbackID) ||
    !isOptionalTriggerString(value.targetTaskID) ||
    !isOptionalTriggerString(value.targetSessionID) ||
    (value.targetTaskID === undefined && value.targetSessionID === undefined) ||
    typeof value.filePath !== "string" ||
    value.filePath.length === 0 ||
    value.filePath.length > 1024 ||
    typeof value.baseRevision !== "string" ||
    value.baseRevision.length === 0 ||
    value.baseRevision.length > 256 ||
    typeof value.headRevision !== "string" ||
    value.headRevision.length === 0 ||
    value.headRevision.length > 256 ||
    typeof value.startLine !== "number" ||
    typeof value.endLine !== "number" ||
    !Number.isInteger(value.startLine) ||
    !Number.isInteger(value.endLine) ||
    typeof value.side !== "string" ||
    !NEXUM_REVIEW_FEEDBACK_SIDES.includes(value.side as ReviewFeedbackSide) ||
    typeof value.body !== "string" ||
    value.body.trim().length === 0 ||
    value.body.length > 32_000 ||
    (value.context !== undefined && (typeof value.context !== "string" || value.context.length > 32_000)) ||
    (value.createdAt !== undefined && (typeof value.createdAt !== "string" || !Number.isFinite(Date.parse(value.createdAt)))) ||
    (value.metadata !== undefined && !isAgentMetadata(value.metadata))
  ) return undefined
  return {
    feedbackID: value.feedbackID,
    ...(typeof value.targetTaskID === "string" ? { targetTaskID: value.targetTaskID } : {}),
    ...(typeof value.targetSessionID === "string" ? { targetSessionID: value.targetSessionID } : {}),
    filePath: value.filePath,
    baseRevision: value.baseRevision,
    headRevision: value.headRevision,
    startLine: value.startLine,
    endLine: value.endLine,
    side: value.side as ReviewFeedbackSide,
    body: value.body,
    ...(typeof value.context === "string" ? { context: value.context } : {}),
    ...(typeof value.createdAt === "string" ? { createdAt: value.createdAt } : {}),
    ...(isAgentMetadata(value.metadata) ? { metadata: value.metadata } : {}),
  }
}

function reviewFeedbackErrorResponse(error: unknown, traceId: string): Response {
  if (!(error instanceof NexumAgentReviewFeedbackError)) {
    return errorResponse(500, "NEXUM_REVIEW_FEEDBACK_FAILED", "Review 反馈处理失败", traceId)
  }
  const statuses = {
    invalid_feedback: 400,
    duplicate_feedback: 409,
    unknown_task: 404,
    unknown_session: 404,
    delivery_unavailable: 503,
    delivery_failed: 503,
  } as const
  const codes = {
    invalid_feedback: "NEXUM_REVIEW_FEEDBACK_INVALID",
    duplicate_feedback: "NEXUM_REVIEW_FEEDBACK_CONFLICT",
    unknown_task: "NEXUM_REVIEW_FEEDBACK_TARGET_NOT_FOUND",
    unknown_session: "NEXUM_REVIEW_FEEDBACK_TARGET_NOT_FOUND",
    delivery_unavailable: "NEXUM_REVIEW_FEEDBACK_DELIVERY_UNAVAILABLE",
    delivery_failed: "NEXUM_REVIEW_FEEDBACK_DELIVERY_FAILED",
  } as const
  return errorResponse(statuses[error.code], codes[error.code], error.message, traceId)
}

function listAgents(agentRegistry: NexumAgentRegistry | undefined, traceId: string): Response {
  if (!agentRegistry) return agentRegistryUnavailable(traceId)
  return jsonResponse({ data: agentRegistry.list() }, traceId)
}

async function registerAgent(
  request: Request,
  agentRegistry: NexumAgentRegistry | undefined,
  traceId: string,
): Promise<Response> {
  if (!agentRegistry) return agentRegistryUnavailable(traceId)
  const payload = await readJsonRequest(request)
  const input = parseAgentRegistrationInput(payload)
  if (!input) return errorResponse(400, "NEXUM_AGENT_INVALID_REQUEST", "Agent 注册参数无效", traceId)
  const descriptor: AgentDescriptor = {
    id: input.id,
    displayName: input.displayName,
    adapterID: input.adapterID ?? "http-agent",
    protocolVersion: input.protocolVersion ?? NEXUM_AGENT_PROTOCOL_VERSION,
    roles: input.roles,
    capabilities: input.capabilities,
    status: "available",
    transport: "http",
    endpoint: input.endpoint,
    ...(input.authRef === undefined ? {} : { authRef: input.authRef }),
    ...(input.version === undefined ? {} : { version: input.version }),
    ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
  }
  try {
    agentRegistry.register({ descriptor })
    return jsonResponse({ data: descriptor }, traceId)
  } catch (error) {
    return agentRegistryErrorResponse(error, traceId)
  }
}

function getAgent(agentID: string, agentRegistry: NexumAgentRegistry | undefined, traceId: string): Response {
  if (!agentRegistry) return agentRegistryUnavailable(traceId)
  const descriptor = agentRegistry.getDescriptor(agentID)
  return descriptor
    ? jsonResponse({ data: descriptor }, traceId)
    : errorResponse(404, "NEXUM_AGENT_UNKNOWN", "Agent 未注册", traceId)
}

function getAgentHealth(agentID: string, agentRegistry: NexumAgentRegistry | undefined, traceId: string): Response {
  if (!agentRegistry) return agentRegistryUnavailable(traceId)
  const descriptor = agentRegistry.getDescriptor(agentID)
  if (!descriptor) return errorResponse(404, "NEXUM_AGENT_UNKNOWN", "Agent 未注册", traceId)
  const health: AgentHealthResponse = {
    id: descriptor.id,
    status: descriptor.status,
    capabilities: descriptor.capabilities,
    ...(descriptor.transport === undefined ? {} : { transport: descriptor.transport }),
    checkedAt: new Date().toISOString(),
    source: "registry",
  }
  return jsonResponse({ data: health }, traceId)
}

async function updateAgent(
  request: Request,
  agentID: string,
  agentRegistry: NexumAgentRegistry | undefined,
  traceId: string,
): Promise<Response> {
  if (!agentRegistry) return agentRegistryUnavailable(traceId)
  const payload = await readJsonRequest(request)
  const update = parseAgentDescriptorUpdate(payload)
  if (!update) return errorResponse(400, "NEXUM_AGENT_INVALID_REQUEST", "Agent 状态或能力更新参数无效", traceId)
  try {
    return jsonResponse({ data: agentRegistry.update(agentID, update) }, traceId)
  } catch (error) {
    return agentRegistryErrorResponse(error, traceId)
  }
}

function parseAgentRegistrationInput(value: unknown): AgentRegistrationInput | undefined {
  if (!isRecord(value)) return undefined
  if (
    typeof value.id !== "string" ||
    typeof value.displayName !== "string" ||
    typeof value.endpoint !== "string" ||
    !Array.isArray(value.roles) ||
    !value.roles.every(isAgentRole) ||
    !Array.isArray(value.capabilities) ||
    !value.capabilities.every(isAgentCapability) ||
    !isHttpEndpoint(value.endpoint) ||
    (value.adapterID !== undefined && typeof value.adapterID !== "string") ||
    (value.protocolVersion !== undefined && value.protocolVersion !== NEXUM_AGENT_PROTOCOL_VERSION) ||
    (value.authRef !== undefined && typeof value.authRef !== "string") ||
    (value.version !== undefined && typeof value.version !== "string") ||
    !isAgentMetadata(value.metadata)
  ) return undefined
  return {
    id: value.id,
    displayName: value.displayName,
    ...(value.adapterID === undefined ? {} : { adapterID: value.adapterID }),
    ...(value.protocolVersion === undefined ? {} : { protocolVersion: value.protocolVersion }),
    roles: value.roles,
    capabilities: value.capabilities,
    endpoint: value.endpoint,
    ...(value.authRef === undefined ? {} : { authRef: value.authRef }),
    ...(value.version === undefined ? {} : { version: value.version }),
    ...(value.metadata === undefined ? {} : { metadata: value.metadata }),
  }
}

function parseAgentDescriptorUpdate(value: unknown): AgentDescriptorUpdate | undefined {
  if (!isRecord(value)) return undefined
  const hasStatus = value.status !== undefined
  const hasDisabled = value.disabled !== undefined
  if (hasStatus && hasDisabled) return undefined
  if (!hasStatus && !hasDisabled && value.roles === undefined && value.capabilities === undefined) return undefined
  if (hasStatus && !isAgentAvailabilityStatus(value.status)) return undefined
  if (hasDisabled && typeof value.disabled !== "boolean") return undefined
  if (value.roles !== undefined && (!Array.isArray(value.roles) || !value.roles.every(isAgentRole))) return undefined
  if (value.capabilities !== undefined && (!Array.isArray(value.capabilities) || !value.capabilities.every(isAgentCapability))) return undefined
  const status = hasStatus
    ? isAgentAvailabilityStatus(value.status)
      ? value.status
      : undefined
    : hasDisabled
      ? value.disabled === true
        ? "disabled" as const
        : "available" as const
      : undefined
  return {
    ...(status === undefined ? {} : { status }),
    ...(value.roles === undefined ? {} : { roles: value.roles }),
    ...(value.capabilities === undefined ? {} : { capabilities: value.capabilities }),
  }
}

function isHttpEndpoint(value: string): boolean {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password && !url.search && !url.hash
}

function isAgentRole(value: unknown): value is AgentRole {
  return typeof value === "string" && NEXUM_AGENT_ROLES.some((role) => role === value)
}

function isAgentCapability(value: unknown): value is AgentCapability {
  return typeof value === "string" && NEXUM_AGENT_CAPABILITIES.some((capability) => capability === value)
}

function isAgentAvailabilityStatus(value: unknown): value is AgentAvailabilityStatus {
  return typeof value === "string" && NEXUM_AGENT_AVAILABILITY_STATUSES.some((status) => status === value)
}

function isAgentMetadata(value: unknown): value is AgentMetadata | undefined {
  return value === undefined || (isRecord(value) && Object.values(value).every((item) => item === null || typeof item === "string" || typeof item === "boolean" || (typeof item === "number" && Number.isFinite(item))))
}

function agentRegistryUnavailable(traceId: string): Response {
  return errorResponse(503, "NEXUM_AGENT_REGISTRY_NOT_CONFIGURED", "Agent Registry 尚未配置", traceId)
}

function agentRegistryErrorResponse(error: unknown, traceId: string): Response {
  if (!(error instanceof NexumAgentRegistryError)) {
    return errorResponse(500, "NEXUM_AGENT_OPERATION_FAILED", "Agent 操作失败", traceId)
  }
  const statuses = {
    invalid_agent: 400,
    duplicate_agent: 409,
    unknown_agent: 404,
    protocol_mismatch: 422,
    disabled_agent: 409,
    unavailable_agent: 409,
  } as const
  const codes = {
    invalid_agent: "NEXUM_AGENT_INVALID_REQUEST",
    duplicate_agent: "NEXUM_AGENT_DUPLICATE",
    unknown_agent: "NEXUM_AGENT_UNKNOWN",
    protocol_mismatch: "NEXUM_AGENT_PROTOCOL_MISMATCH",
    disabled_agent: "NEXUM_AGENT_DISABLED",
    unavailable_agent: "NEXUM_AGENT_UNAVAILABLE",
  } as const
  return errorResponse(statuses[error.code], codes[error.code], "Agent Registry 请求失败", traceId)
}

async function listMcpServers(mcp: McpPort | undefined, sessionID: string | undefined, traceId: string): Promise<Response> {
  if (!mcp) return mcpUnavailable(traceId)
  return jsonResponse({ data: await mcp.listServers(sessionID ? { sessionID } : undefined) }, traceId)
}

async function registerMcpServer(
  request: Request,
  mcp: McpPort | undefined,
  configStore: McpServerConfigStore | undefined,
  mcpRuntime: NexumMcpRuntime | undefined,
  traceId: string,
): Promise<Response> {
  const registry = requireMcpRegistry(mcp)
  if (!registry) return mcpControlUnavailable(traceId)
  const payload = await readJsonRequest(request)
  if (!isRecord(payload)) return errorResponse(400, "NEXUM_INVALID_REQUEST", "请求体必须是 JSON 对象", traceId)
  const config = parseMcpServerConfig(payload)
  if (!config) return errorResponse(400, "NEXUM_MCP_INVALID_CONFIG", "MCP Server 配置无效", traceId)
  try {
    if (mcpRuntime) {
      const server = config.scope?.kind === "session"
        ? await mcpRuntime.registerSession(config.scope.sessionID, config)
        : await mcpRuntime.registerGlobal(config)
      return jsonResponse({ data: server }, traceId)
    }
    const server = await registry.register(config)
    try {
      await configStore?.save(config)
    } catch {
      await registry.remove(config.id, config.scope)
      return errorResponse(500, "NEXUM_MCP_CONFIG_SAVE_FAILED", "MCP Server 配置保存失败", traceId)
    }
    return jsonResponse({ data: server }, traceId)
  } catch (error) {
    return mcpErrorResponse(error, traceId)
  }
}

async function connectMcpServer(serverID: string, scope: McpServerScope | undefined, mcp: McpPort | undefined, traceId: string): Promise<Response> {
  const registry = requireMcpRegistry(mcp)
  if (!registry) return mcpControlUnavailable(traceId)
  try {
    return jsonResponse({ data: await registry.connect(serverID, scope) }, traceId)
  } catch (error) {
    return mcpErrorResponse(error, traceId)
  }
}

async function updateMcpServer(
  request: Request,
  serverID: string,
  scope: McpServerScope | undefined,
  mcp: McpPort | undefined,
  configStore: McpServerConfigStore | undefined,
  mcpRuntime: NexumMcpRuntime | undefined,
  traceId: string,
): Promise<Response> {
  const registry = requireMcpRegistry(mcp)
  if (!registry) return mcpControlUnavailable(traceId)
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || typeof payload.disabled !== "boolean" || Object.keys(payload).some((key) => key !== "disabled")) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "disabled 必须是布尔值，且请求体只能包含 disabled", traceId)
  }
  try {
    const server = mcpRuntime
      ? await mcpRuntime.setDisabled(serverID, scope, payload.disabled)
      : await registry.setDisabled(serverID, scope, payload.disabled)
    if (!mcpRuntime && scope?.kind !== "session") {
      const config = await configStore?.get(serverID)
      if (config) {
        try {
          await configStore?.save({ ...config, disabled: payload.disabled })
        } catch {
          await registry.setDisabled(serverID, scope, !payload.disabled)
          return errorResponse(500, "NEXUM_MCP_CONFIG_SAVE_FAILED", "MCP Server 配置保存失败", traceId)
        }
      }
    }
    return jsonResponse({ data: server }, traceId)
  } catch (error) {
    return mcpErrorResponse(error, traceId)
  }
}

async function disconnectMcpServer(serverID: string, scope: McpServerScope | undefined, mcp: McpPort | undefined, traceId: string): Promise<Response> {
  const registry = requireMcpRegistry(mcp)
  if (!registry) return mcpControlUnavailable(traceId)
  try {
    const server = await registry.disconnect(serverID, scope)
    return server
      ? jsonResponse({ data: server }, traceId)
      : errorResponse(404, "NEXUM_MCP_SERVER_NOT_FOUND", "MCP Server 不存在", traceId)
  } catch (error) {
    return mcpErrorResponse(error, traceId)
  }
}

async function removeMcpServer(
  serverID: string,
  scope: McpServerScope | undefined,
  mcp: McpPort | undefined,
  configStore: McpServerConfigStore | undefined,
  traceId: string,
): Promise<Response> {
  const registry = requireMcpRegistry(mcp)
  if (!registry) return mcpControlUnavailable(traceId)
  try {
    await registry.remove(serverID, scope)
    if (scope?.kind !== "session") {
      try {
        await configStore?.remove(serverID)
      } catch {
        return errorResponse(500, "NEXUM_MCP_CONFIG_REMOVE_FAILED", "MCP Server 配置删除失败", traceId)
      }
    }
    return jsonResponse({ data: { id: serverID, deleted: true } }, traceId)
  } catch (error) {
    return mcpErrorResponse(error, traceId)
  }
}

async function listMcpTools(serverID: string, scope: McpServerScope | undefined, mcp: McpPort | undefined, traceId: string): Promise<Response> {
  if (!mcp) return mcpUnavailable(traceId)
  try {
    return jsonResponse({ data: await mcp.listTools(serverID, scope) }, traceId)
  } catch (error) {
    return mcpErrorResponse(error, traceId)
  }
}

async function listMcpResources(serverID: string, scope: McpServerScope | undefined, mcp: McpPort | undefined, traceId: string): Promise<Response> {
  if (!mcp) return mcpUnavailable(traceId)
  try {
    return jsonResponse({ data: await mcp.listResources(serverID, scope) }, traceId)
  } catch (error) {
    return mcpErrorResponse(error, traceId)
  }
}

async function listMcpPrompts(serverID: string, scope: McpServerScope | undefined, mcp: McpPort | undefined, traceId: string): Promise<Response> {
  if (!mcp) return mcpUnavailable(traceId)
  try {
    return jsonResponse({ data: await mcp.listPrompts(serverID, scope) }, traceId)
  } catch (error) {
    return mcpErrorResponse(error, traceId)
  }
}

async function getMcpCredentialStatus(
  serverID: string,
  scope: McpServerScope | undefined,
  mcpRuntime: NexumMcpRuntime | undefined,
  traceId: string,
): Promise<Response> {
  if (!mcpRuntime?.credentialStatus) return mcpControlUnavailable(traceId)
  try {
    return jsonResponse({ data: await mcpRuntime.credentialStatus(serverID, scope) }, traceId)
  } catch (error) {
    return mcpErrorResponse(error, traceId)
  }
}

async function startMcpOAuth(
  request: Request,
  serverID: string,
  mcp: McpPort | undefined,
  oauth: McpOAuthControlPort | undefined,
  serverScope: McpServerScope | undefined,
  traceId: string,
): Promise<Response> {
  if (!oauth) return mcpOAuthUnavailable(traceId)
  const payload = (await readJsonRequest(request)) ?? {}
  if (!isRecord(payload) || (payload.url !== undefined && typeof payload.url !== "string")) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "url 必须是字符串", traceId)
  }
  const registry = requireMcpRegistry(mcp)
  const server = await registry?.get(serverID, serverScope)
  const serverUrl = server?.url ?? payload.url
  if (typeof serverUrl !== "string" || serverUrl.trim() === "") {
    return errorResponse(400, "NEXUM_MCP_INVALID_CONFIG", "MCP Server URL 不存在", traceId)
  }
  try {
    return jsonResponse({ data: await oauth.start({ serverID, serverUrl, ...(serverScope ? { serverScope } : {}) }) }, traceId)
  } catch (error) {
    return mcpErrorResponse(error, traceId)
  }
}

async function getMcpOAuthStatus(
  attemptID: string,
  oauth: McpOAuthControlPort | undefined,
  traceId: string,
): Promise<Response> {
  if (!oauth) return mcpOAuthUnavailable(traceId)
  const attempt = await oauth.status(attemptID)
  return attempt
    ? jsonResponse({ data: attempt }, traceId)
    : errorResponse(404, "NEXUM_MCP_OAUTH_ATTEMPT_NOT_FOUND", "MCP OAuth 授权尝试不存在", traceId)
}

async function completeMcpOAuth(
  request: Request,
  attemptID: string,
  oauth: McpOAuthControlPort | undefined,
  traceId: string,
): Promise<Response> {
  if (!oauth) return mcpOAuthUnavailable(traceId)
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || typeof payload.redirectUrl !== "string" || payload.redirectUrl.trim() === "") {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "redirectUrl 必须是非空字符串", traceId)
  }
  try {
    return jsonResponse({ data: await oauth.complete(attemptID, payload.redirectUrl) }, traceId)
  } catch (error) {
    return mcpErrorResponse(error, traceId)
  }
}

async function cancelMcpOAuth(
  attemptID: string,
  oauth: McpOAuthControlPort | undefined,
  traceId: string,
): Promise<Response> {
  if (!oauth) return mcpOAuthUnavailable(traceId)
  try {
    const attempt = await oauth.cancel(attemptID)
    return attempt
      ? jsonResponse({ data: attempt }, traceId)
      : errorResponse(404, "NEXUM_MCP_OAUTH_ATTEMPT_NOT_FOUND", "MCP OAuth 授权尝试不存在", traceId)
  } catch (error) {
    return mcpErrorResponse(error, traceId)
  }
}

function requireMcpRegistry(mcp: McpPort | undefined): McpRegistry | undefined {
  if (
    !mcp ||
    typeof (mcp as Partial<McpRegistry>).register !== "function" ||
    typeof (mcp as Partial<McpRegistry>).connect !== "function" ||
    typeof (mcp as Partial<McpRegistry>).disconnect !== "function" ||
    typeof (mcp as Partial<McpRegistry>).remove !== "function" ||
    typeof (mcp as Partial<McpRegistry>).setDisabled !== "function"
  ) {
    return undefined
  }
  return mcp as McpRegistry
}

function parseMcpServerConfig(payload: Record<string, unknown>): McpServerConfig | undefined {
  if (
    typeof payload.id !== "string" ||
    typeof payload.name !== "string" ||
    (payload.disabled !== undefined && typeof payload.disabled !== "boolean") ||
    (payload.credentialRef !== undefined && typeof payload.credentialRef !== "string") ||
    (payload.timeoutMs !== undefined &&
      (typeof payload.timeoutMs !== "number" || !Number.isFinite(payload.timeoutMs))) ||
    (payload.protocol !== undefined &&
      payload.protocol !== "legacy" &&
      payload.protocol !== "auto" &&
      payload.protocol !== "2026-07-28")
  ) {
    return undefined
  }
  const scope = parseMcpServerScope(payload.scope)
  if (payload.scope !== undefined && !scope) return undefined
  if (payload.transport === "stdio") {
    if (
      typeof payload.command !== "string" ||
      !Array.isArray(payload.args) ||
      payload.args.some((argument) => typeof argument !== "string") ||
      (payload.cwd !== undefined && typeof payload.cwd !== "string") ||
      (payload.env !== undefined && !isRecordOfStrings(payload.env)) ||
      payload.url !== undefined ||
      payload.headers !== undefined ||
      payload.protocol !== undefined
    ) return undefined
    return {
      id: payload.id,
      name: payload.name,
      transport: "stdio",
      command: payload.command,
      args: payload.args,
      ...(scope ? { scope } : {}),
      ...(payload.cwd !== undefined ? { cwd: payload.cwd } : {}),
      ...(payload.env !== undefined ? { env: payload.env } : {}),
      ...(payload.disabled !== undefined ? { disabled: payload.disabled } : {}),
      ...(payload.credentialRef !== undefined ? { credentialRef: payload.credentialRef } : {}),
      ...(payload.timeoutMs !== undefined ? { timeoutMs: payload.timeoutMs } : {}),
    }
  }
  if (payload.transport !== undefined && payload.transport !== "http") return undefined
  if (typeof payload.url !== "string") return undefined
  if (payload.headers !== undefined && !isRecordOfStrings(payload.headers)) return undefined
  return {
    id: payload.id,
    name: payload.name,
    ...(payload.transport === "http" ? { transport: "http" as const } : {}),
    url: payload.url,
    ...(scope ? { scope } : {}),
    ...(payload.headers !== undefined ? { headers: payload.headers } : {}),
    ...(payload.disabled !== undefined ? { disabled: payload.disabled } : {}),
    ...(payload.credentialRef !== undefined ? { credentialRef: payload.credentialRef } : {}),
    ...(payload.timeoutMs !== undefined ? { timeoutMs: payload.timeoutMs } : {}),
    ...(payload.protocol !== undefined ? { protocol: payload.protocol } : {}),
  }
}

function parseMcpServerScope(value: unknown): McpServerScope | undefined {
  if (!isRecord(value)) return undefined
  if (value.kind === "global") return { kind: "global" }
  if (value.kind === "session" && typeof value.sessionID === "string" && value.sessionID.trim() !== "") {
    return { kind: "session", sessionID: value.sessionID.trim() }
  }
  return undefined
}

function sessionScopeFromUrl(url: URL): McpServerScope | undefined {
  const sessionID = url.searchParams.get("sessionID")?.trim()
  return sessionID ? { kind: "session", sessionID } : undefined
}

function mcpUnavailable(traceId: string): Response {
  return errorResponse(503, "NEXUM_MCP_NOT_CONFIGURED", "Nexum MCP 尚未配置", traceId)
}

function mcpControlUnavailable(traceId: string): Response {
  return errorResponse(503, "NEXUM_MCP_CONTROL_NOT_CONFIGURED", "Nexum MCP 控制接口尚未配置", traceId)
}

function mcpOAuthUnavailable(traceId: string): Response {
  return errorResponse(503, "NEXUM_MCP_OAUTH_NOT_CONFIGURED", "Nexum MCP OAuth 尚未配置", traceId)
}

function mcpErrorResponse(error: unknown, traceId: string): Response {
  if (!(error instanceof McpError)) return errorResponse(500, "NEXUM_MCP_OPERATION_FAILED", "MCP 操作失败", traceId)
  const statuses = {
    invalid_config: 400,
    server_exists: 409,
    server_not_found: 404,
    server_not_visible: 403,
    server_not_connected: 409,
    runtime_closed: 409,
    connection_failed: 502,
    needs_auth: 401,
    credential_missing: 428,
    auth_failed: 401,
  } as const
  const codes = {
    invalid_config: "NEXUM_MCP_INVALID_CONFIG",
    server_exists: "NEXUM_MCP_SERVER_EXISTS",
    server_not_found: "NEXUM_MCP_SERVER_NOT_FOUND",
    server_not_visible: "NEXUM_MCP_SERVER_NOT_VISIBLE",
    server_not_connected: "NEXUM_MCP_SERVER_NOT_CONNECTED",
    runtime_closed: "NEXUM_RUNTIME_CLOSED",
    connection_failed: "NEXUM_MCP_CONNECTION_FAILED",
    needs_auth: "NEXUM_MCP_NEEDS_AUTH",
    credential_missing: "NEXUM_MCP_CREDENTIAL_MISSING",
    auth_failed: "NEXUM_MCP_AUTH_FAILED",
  } as const
  const messages = {
    invalid_config: "MCP 配置无效",
    server_exists: "MCP Server 已存在",
    server_not_found: "MCP Server 不存在",
    server_not_visible: "MCP Server 不属于当前作用域",
    server_not_connected: "MCP Server 尚未连接",
    runtime_closed: "Nexum Runtime 已关闭",
    connection_failed: "MCP Server 连接失败",
    needs_auth: "MCP Server 需要认证",
    credential_missing: "MCP Server 缺少凭证",
    auth_failed: "MCP Server 认证失败",
  } as const
  return errorResponse(statuses[error.code], codes[error.code], messages[error.code], traceId)
}

/**
 * 统一返回 Skill Registry 未配置的服务错误。
 *
 * @param traceId - 当前请求链路标识
 * @returns 服务不可用响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-20
 */
function skillRegistryUnavailable(traceId: string): Response {
  return errorResponse(503, "NEXUM_SKILL_REGISTRY_NOT_CONFIGURED", "Nexum Skill Registry 尚未配置", traceId)
}

function sessionSkillRuntimeUnavailable(traceId: string): Response {
  return errorResponse(503, "NEXUM_SESSION_SKILL_NOT_CONFIGURED", "Session Skill Runtime 尚未配置", traceId)
}

/** 返回所有可供页面恢复的 Nexum Session。 */
async function listSessions(sessionService: NexumSessionService, subagentStore: NexumSubagentStore, traceId: string): Promise<Response> {
  const childSessionIDs = new Set(await subagentStore.listChildSessionIDs())
  const data = (await sessionService.list()).filter((session) => !childSessionIDs.has(session.sessionID)).map(toPublicSession)
  return jsonResponse({ data }, traceId)
}

function toPublicSession(session: SessionRecord) {
  return {
    id: session.sessionID,
    name: session.name,
    directory: session.directory,
    status: session.status,
    mode: session.mode ?? "build",
    goalMode: session.goalMode === true,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    ...(session.sessionPrompt ? { sessionPrompt: session.sessionPrompt } : {}),
    ...(session.extensionContext ? { extensionContext: session.extensionContext } : {}),
    ...(session.promptProfile ? { promptProfile: toPublicPromptProfile(session.promptProfile) } : {}),
    ...(session.modelSnapshot ? { modelSnapshot: toPublicModelSnapshot(session.modelSnapshot) } : {}),
    ...(session.modelBindings ? {
      modelBindings: {
        llm: toPublicModelSnapshot(session.modelBindings.llm),
        ...(session.modelBindings.multimodal ? { multimodal: toPublicModelSnapshot(session.modelBindings.multimodal) } : {}),
      },
    } : {}),
  } as const
}

function toPublicModelSnapshot(snapshot: NonNullable<SessionRecord["modelSnapshot"]>) {
  return {
    modelID: snapshot.modelID,
    ...(snapshot.adapterID !== undefined ? { adapterID: snapshot.adapterID } : {}),
    ...(snapshot.presetID !== undefined ? { presetID: snapshot.presetID } : {}),
    protocol: snapshot.protocol ?? NEXUM_DEFAULT_MODEL_PROTOCOL,
    kind: snapshot.kind,
    ...(snapshot.modelType !== undefined ? { modelType: snapshot.modelType } : {}),
    ...(snapshot.inputModalities !== undefined ? { inputModalities: [...snapshot.inputModalities] } : {}),
    ...(snapshot.outputModalities !== undefined ? { outputModalities: [...snapshot.outputModalities] } : {}),
    capabilities: [...snapshot.capabilities],
    configDigest: snapshot.configDigest,
  }
}

/** 将 Core 子代理目录项降为 caller-safe 的 Protocol DTO。 */
function toPublicSubagent(entry: NexumSubagentEntry) {
  return {
    parentSessionID: entry.parentSessionID,
    childSessionID: entry.childSessionID,
    name: entry.name,
    ...(entry.label ? { label: entry.label } : {}),
    ...(entry.taskPreview ? { taskPreview: entry.taskPreview } : {}),
    mode: entry.mode,
    status: entry.status,
    depth: entry.depth,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    ...(entry.startedAt ? { startedAt: entry.startedAt } : {}),
    ...(entry.completedAt ? { completedAt: entry.completedAt } : {}),
    ...(entry.lastRunID ? { lastRunID: entry.lastRunID } : {}),
    ...(entry.lastExecutionID ? { lastExecutionID: entry.lastExecutionID } : {}),
    ...(entry.failureCode ? { failureCode: entry.failureCode } : {}),
    ...(entry.recoveryAttempts === undefined ? {} : { recoveryAttempts: entry.recoveryAttempts }),
    ...(entry.result?.resultID ? { resultID: entry.result.resultID } : {}),
    ...(entry.requestId ? { requestId: entry.requestId } : {}),
    ...(entry.executionEpoch === undefined ? {} : { executionEpoch: entry.executionEpoch }),
    ...(entry.attempt === undefined ? {} : { attempt: entry.attempt }),
    ...(entry.missedAttempts === undefined ? {} : { missedAttempts: entry.missedAttempts }),
    ...(entry.lastEventAt ? { lastEventAt: entry.lastEventAt } : {}),
    ...(entry.activityState ? { activityState: entry.activityState } : {}),
    ...(entry.closedAt ? { closedAt: entry.closedAt } : {}),
    ...(entry.workspace ? { workspace: entry.workspace } : {}),
    ...elapsedSubagent(entry),
  } as const
}

/** 计算已结算子代理的安全耗时，不暴露内部执行细节。 */
function elapsedSubagent(entry: NexumSubagentEntry): { readonly elapsedMs?: number } {
  if (!entry.startedAt) return {}
  const end = entry.completedAt ? Date.parse(entry.completedAt) : Date.now()
  const start = Date.parse(entry.startedAt)
  return Number.isFinite(start) && Number.isFinite(end) ? { elapsedMs: Math.max(0, end - start) } : {}
}

async function createTodoWorkItem(
  request: Request,
  sessionService: NexumSessionService,
  service: NexumWorkspaceLifecycleService | undefined,
  traceId: string,
): Promise<Response> {
  if (!service) return errorResponse(503, "NEXUM_WORKSPACE_LIFECYCLE_NOT_CONFIGURED", "Workspace lifecycle 尚未配置", traceId)
  const payload = await readJsonRequest(request)
  const input = parseTodoCreateInput(payload, request.headers.get(IDEMPOTENCY_KEY_HEADER))
  if (!input) return errorResponse(400, "NEXUM_INVALID_REQUEST", "Todo 参数无效", traceId)
  if (input.sessionID && !(await sessionService.get(input.sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  try {
    const creation = await service.createTodo(input)
    return jsonResponse({ data: creation satisfies NexumTodoCreateResponse }, traceId)
  } catch (error) {
    return workspaceLifecycleErrorResponse(error, traceId)
  }
}

async function listWorkItems(stores: NexumWorkspaceLifecycleStores | undefined, traceId: string): Promise<Response> {
  if (!stores) return errorResponse(503, "NEXUM_WORKSPACE_LIFECYCLE_NOT_CONFIGURED", "Workspace lifecycle 尚未配置", traceId)
  return jsonResponse({ data: { workItems: await stores.workItems.list() } }, traceId)
}

async function getWorkItem(workItemID: string, stores: NexumWorkspaceLifecycleStores | undefined, traceId: string): Promise<Response> {
  if (!stores) return errorResponse(503, "NEXUM_WORKSPACE_LIFECYCLE_NOT_CONFIGURED", "Workspace lifecycle 尚未配置", traceId)
  const workItem = await stores.workItems.get(workItemID)
  if (!workItem) return errorResponse(404, "NEXUM_WORK_ITEM_NOT_FOUND", "WorkItem 不存在", traceId)
  const missions = await stores.missions.list(workItemID)
  const detail = {
    ...workItem,
    missions: await Promise.all(missions.map(async (mission) => {
      const attempts = await stores.attempts.list(mission.missionID)
      return {
        ...mission,
        attempts: await Promise.all(attempts.map(async (attempt) => ({
          ...attempt,
          workspaces: await stores.workspaces.list(attempt.attemptID),
        }))),
      }
    })),
  } satisfies NexumWorkItemDetail
  return jsonResponse({ data: detail }, traceId)
}

async function getWorkspace(workspaceID: string, stores: NexumWorkspaceLifecycleStores | undefined, traceId: string): Promise<Response> {
  if (!stores) return errorResponse(503, "NEXUM_WORKSPACE_LIFECYCLE_NOT_CONFIGURED", "Workspace lifecycle 尚未配置", traceId)
  const workspace = await stores.workspaces.get(workspaceID)
  if (!workspace) return errorResponse(404, "NEXUM_WORKSPACE_NOT_FOUND", "Workspace 不存在", traceId)
  const [attempt, mission, workItem] = await Promise.all([
    stores.attempts.get(workspace.attemptID),
    stores.missions.get(workspace.missionID),
    stores.workItems.get(workspace.workItemID),
  ])
  const detail = { ...workspace, ...(attempt ? { attempt } : {}), ...(mission ? { mission } : {}), ...(workItem ? { workItem } : {}) } satisfies NexumWorkspaceDetail
  return jsonResponse({ data: detail }, traceId)
}

async function streamWorkspaceLifecycleEvents(
  workItemID: string,
  stores: NexumWorkspaceLifecycleStores | undefined,
  eventHub: NexumEventHub,
  afterEventID: string | null,
  afterSequence: number | undefined,
  traceId: string,
  requestId: string | undefined,
  heartbeatMs: number | undefined,
): Promise<Response> {
  if (!stores) return errorResponse(503, "NEXUM_WORKSPACE_LIFECYCLE_NOT_CONFIGURED", "Workspace lifecycle 尚未配置", traceId)
  if (!(await stores.workItems.get(workItemID))) return errorResponse(404, "NEXUM_WORK_ITEM_NOT_FOUND", "WorkItem 不存在", traceId)
  return streamEvents(`work-item:${workItemID}`, undefined, eventHub, afterEventID, afterSequence, traceId, requestId, undefined, heartbeatMs ?? 15_000)
}

function parseTodoCreateInput(value: unknown, headerRequestID: string | null): NexumTodoCreateRequest | undefined {
  if (!isRecord(value) || typeof value.title !== "string") return undefined
  const title = value.title.trim()
  if (!title || title.length > 256) return undefined
  if (value.description !== undefined && (typeof value.description !== "string" || value.description.length > 8_000)) return undefined
  if (value.sessionID !== undefined && typeof value.sessionID !== "string") return undefined
  if (value.requestID !== undefined && typeof value.requestID !== "string") return undefined
  const common = {
    title,
    ...(value.description ? { description: value.description } : {}),
    ...(value.sessionID ? { sessionID: value.sessionID } : {}),
    ...((value.requestID ?? headerRequestID) ? { requestID: value.requestID ?? headerRequestID! } : {}),
  }
  if (value.providerRef === undefined) return common
  if (!isRecord(value.providerRef) || typeof value.providerRef.provider !== "string" || typeof value.providerRef.externalID !== "string") return undefined
  if (value.providerRef.repository !== undefined && typeof value.providerRef.repository !== "string") return undefined
  if (value.providerRef.url !== undefined && typeof value.providerRef.url !== "string") return undefined
  return {
    ...common,
    providerRef: {
      provider: value.providerRef.provider,
      externalID: value.providerRef.externalID,
      ...(value.providerRef.repository ? { repository: value.providerRef.repository } : {}),
      ...(value.providerRef.url ? { url: value.providerRef.url } : {}),
    },
  }
}

function workspaceLifecycleErrorResponse(error: unknown, traceId: string): Response {
  if (error instanceof Error && error.message.startsWith("not_found:")) return errorResponse(404, "NEXUM_WORKSPACE_NOT_FOUND", "Workspace lifecycle resource 不存在", traceId)
  if (error instanceof Error && error.message.startsWith("workspace_invalid_transition:")) return errorResponse(409, "NEXUM_WORKSPACE_INVALID_TRANSITION", error.message, traceId)
  if (error instanceof Error && error.message.startsWith("idempotency_conflict:")) return errorResponse(409, "NEXUM_IDEMPOTENCY_CONFLICT", "请求幂等键冲突", traceId)
  return errorResponse(500, "NEXUM_WORKSPACE_LIFECYCLE_FAILED", "Workspace lifecycle 操作失败", traceId)
}

async function listSubagents(
  parentSessionID: string,
  sessionService: NexumSessionService,
  coordinator: NexumSubagentCoordinator | undefined,
  traceId: string,
): Promise<Response> {
  if (!coordinator) return errorResponse(503, "NEXUM_SUBAGENT_NOT_CONFIGURED", "子代理 Runtime 尚未配置", traceId)
  if (!(await sessionService.get(parentSessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "父 Session 不存在", traceId)
  return jsonResponse({ data: { parentSessionID, subagents: (await coordinator.list(parentSessionID)).map(toPublicSubagent) } }, traceId)
}

async function getSubagent(
  parentSessionID: string,
  childSessionID: string,
  sessionService: NexumSessionService,
  coordinator: NexumSubagentCoordinator | undefined,
  traceId: string,
): Promise<Response> {
  if (!coordinator) return errorResponse(503, "NEXUM_SUBAGENT_NOT_CONFIGURED", "子代理 Runtime 尚未配置", traceId)
  if (!(await sessionService.get(parentSessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "父 Session 不存在", traceId)
  const entry = await coordinator.get(childSessionID)
  if (!entry) return errorResponse(404, NEXUM_SUBAGENT_NOT_FOUND, "子代理不存在", traceId)
  if (entry.parentSessionID !== parentSessionID) return errorResponse(404, NEXUM_SUBAGENT_PARENT_MISMATCH, "子代理不属于当前父 Session", traceId)
  return jsonResponse({ data: toPublicSubagent(entry) }, traceId)
}

async function controlSubagentWorkspace(
  parentSessionID: string,
  childSessionID: string,
  operation: "integrate" | "cleanup",
  sessionService: NexumSessionService,
  coordinator: NexumSubagentCoordinator | undefined,
  requestId: string | undefined,
  traceId: string,
): Promise<Response> {
  if (!coordinator?.integrateWorkspace || !coordinator.cleanupWorkspace) {
    return errorResponse(503, "NEXUM_SUBAGENT_NOT_CONFIGURED", "子代理 workspace 控制 Runtime 尚未配置", traceId)
  }
  if (!(await sessionService.get(parentSessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  try {
    const input = {
      parentSessionID,
      childSessionID,
      ...(requestId ? { requestId } : {}),
      traceId,
    }
    const entry = operation === "integrate"
      ? await coordinator.integrateWorkspace(input)
      : await coordinator.cleanupWorkspace(input)
    return jsonResponse({ data: toPublicSubagent(entry) }, traceId)
  } catch (error) {
    return subagentErrorResponse(error, traceId)
  }
}

/** 读取已经持久化的最终结果；读取不会重新执行 child，也不会返回 child 事件流。 */
async function collectSubagent(
  parentSessionID: string,
  childSessionID: string,
  sessionService: NexumSessionService,
  coordinator: NexumSubagentCoordinator | undefined,
  traceId: string,
): Promise<Response> {
  if (!coordinator) return errorResponse(503, "NEXUM_SUBAGENT_NOT_CONFIGURED", "子代理 Runtime 尚未配置", traceId)
  if (!(await sessionService.get(parentSessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "父 Session 不存在", traceId)
  try {
    return jsonResponse({ data: await coordinator.collect({ parentSessionID, childSessionID, wait: false }) }, traceId)
  } catch (error) {
    return subagentErrorResponse(error, traceId)
  }
}

/** 读取指定 child 的 pending 权限；parent 只能查看自己的 child。 */
async function listSubagentPermissions(
  parentSessionID: string,
  childSessionID: string,
  sessionService: NexumSessionService,
  coordinator: NexumSubagentCoordinator | undefined,
  traceId: string,
): Promise<Response> {
  if (!coordinator?.listPermissions) return errorResponse(503, "NEXUM_SUBAGENT_NOT_CONFIGURED", "子代理权限 Runtime 尚未配置", traceId)
  if (!(await sessionService.get(parentSessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "父 Session 不存在", traceId)
  try {
    return jsonResponse({ data: await coordinator.listPermissions({ parentSessionID, childSessionID }) }, traceId)
  } catch (error) {
    return subagentErrorResponse(error, traceId)
  }
}

/** 通过 parent-child scoped 路径回复 child 权限，避免直接伪造 child Session 权限身份。 */
async function replySubagentPermission(
  request: Request,
  parentSessionID: string,
  childSessionID: string,
  requestID: string,
  sessionService: NexumSessionService,
  coordinator: NexumSubagentCoordinator | undefined,
  interactionStore: NexumInteractionStore | undefined,
  traceId: string,
): Promise<Response> {
  if (!coordinator?.replyPermission) return errorResponse(503, "NEXUM_SUBAGENT_NOT_CONFIGURED", "子代理权限 Runtime 尚未配置", traceId)
  if (!(await sessionService.get(parentSessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "父 Session 不存在", traceId)
  const recovery = await interactionRecoveryResponse(interactionStore, childSessionID, requestID, traceId)
  if (recovery) return recovery
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || (payload.decision !== "allow_once" && payload.decision !== "allow_always" && payload.decision !== "deny")) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "decision 必须是 allow_once、allow_always 或 deny", traceId)
  }
  try {
    const decision = await coordinator.replyPermission({
      parentSessionID,
      childSessionID,
      requestID,
      decision: payload.decision,
    })
    return jsonResponse({ data: { parentSessionID, childSessionID, requestID, decision, status: decision === "deny" ? "denied" : "approved" } }, traceId)
  } catch (error) {
    if (error instanceof NexumPermissionError && error.code === "not_found") return errorResponse(404, "NEXUM_PERMISSION_NOT_FOUND", "权限请求不存在", traceId)
    if (error instanceof NexumPermissionError && error.code === "session_mismatch") return errorResponse(409, "NEXUM_PERMISSION_SESSION_MISMATCH", "权限请求不属于当前 child Session", traceId)
    if (error instanceof NexumPermissionError && error.code === "invalid_decision") return errorResponse(400, "NEXUM_INVALID_REQUEST", "无效的权限决策", traceId)
    return subagentErrorResponse(error, traceId)
  }
}

async function spawnSubagent(
  request: Request,
  parentSessionID: string,
  sessionService: NexumSessionService,
  coordinator: NexumSubagentCoordinator | undefined,
  requestId: string | undefined,
  traceId: string,
): Promise<Response> {
  if (!coordinator) return errorResponse(503, "NEXUM_SUBAGENT_NOT_CONFIGURED", "子代理 Runtime 尚未配置", traceId)
  const payload = await readJsonRequest(request)
  const input = parseSubagentStartInput(payload, request.headers.get(IDEMPOTENCY_KEY_HEADER))
  if (!input) return errorResponse(400, "NEXUM_INVALID_REQUEST", "子代理启动参数无效", traceId)
  try {
    const receipt = input.kind === "fork"
      ? await coordinator.fork({ ...input, parentSessionID, requestId, traceId })
      : await coordinator.spawn({ ...input, parentSessionID, requestId, traceId })
    return jsonResponse({ data: receipt }, traceId)
  } catch (error) {
    return subagentErrorResponse(error, traceId)
  }
}

async function promptSubagent(
  request: Request,
  parentSessionID: string,
  childSessionID: string,
  sessionService: NexumSessionService,
  coordinator: NexumSubagentCoordinator | undefined,
  requestId: string | undefined,
  traceId: string,
): Promise<Response> {
  if (!coordinator) return errorResponse(503, "NEXUM_SUBAGENT_NOT_CONFIGURED", "子代理 Runtime 尚未配置", traceId)
  if (!(await sessionService.get(parentSessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "父 Session 不存在", traceId)
  const entry = await coordinator.get(childSessionID)
  const payload = await readJsonRequest(request)
  if (!entry || entry.parentSessionID !== parentSessionID) return errorResponse(404, NEXUM_SUBAGENT_PARENT_MISMATCH, "子代理不属于当前父 Session", traceId)
  if (!isRecord(payload) || typeof payload.text !== "string") return errorResponse(400, "NEXUM_INVALID_REQUEST", "text 必须是非空字符串", traceId)
  const idempotencyKey = typeof payload.idempotencyKey === "string" ? payload.idempotencyKey : request.headers.get(IDEMPOTENCY_KEY_HEADER) ?? undefined
  try {
    const receipt = await coordinator.prompt({
      parentSessionID,
      childSessionID,
      name: entry.name,
      text: payload.text,
      ...(entry.label ? { label: entry.label } : {}),
      mode: entry.mode,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      requestId,
      traceId,
    })
    return jsonResponse({ data: receipt }, traceId)
  } catch (error) {
    return subagentErrorResponse(error, traceId)
  }
}

async function cancelSubagent(
  parentSessionID: string,
  childSessionID: string,
  sessionService: NexumSessionService,
  coordinator: NexumSubagentCoordinator | undefined,
  traceId: string,
): Promise<Response> {
  if (!coordinator) return errorResponse(503, "NEXUM_SUBAGENT_NOT_CONFIGURED", "子代理 Runtime 尚未配置", traceId)
  if (!(await sessionService.get(parentSessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "父 Session 不存在", traceId)
  const current = await coordinator.get(childSessionID)
  if (!current || current.parentSessionID !== parentSessionID) return errorResponse(404, NEXUM_SUBAGENT_PARENT_MISMATCH, "子代理不属于当前父 Session", traceId)
  try {
    const entry = await coordinator.cancel(childSessionID)
    return jsonResponse({ data: { childSessionID, status: entry.status } }, traceId)
  } catch (error) {
    return subagentErrorResponse(error, traceId)
  }
}

async function closeSubagent(
  parentSessionID: string,
  childSessionID: string,
  sessionService: NexumSessionService,
  coordinator: NexumSubagentCoordinator | undefined,
  traceId: string,
): Promise<Response> {
  if (!coordinator?.close) return errorResponse(503, "NEXUM_SUBAGENT_NOT_CONFIGURED", "子代理关闭 Runtime 尚未配置", traceId)
  if (!(await sessionService.get(parentSessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "父 Session 不存在", traceId)
  const current = await coordinator.get(childSessionID)
  if (!current || current.parentSessionID !== parentSessionID) return errorResponse(404, NEXUM_SUBAGENT_PARENT_MISMATCH, "子代理不属于当前父 Session", traceId)
  try {
    return jsonResponse({ data: await coordinator.close({ parentSessionID, childSessionID }) }, traceId)
  } catch (error) {
    return subagentErrorResponse(error, traceId)
  }
}

function parseSubagentStartInput(value: unknown, headerKey: string | null): NexumSubagentStartInput | undefined {
  if (!isRecord(value) || typeof value.name !== "string" || typeof value.text !== "string") return undefined
  if (value.kind !== undefined && value.kind !== "spawn" && value.kind !== "fork") return undefined
  if (value.mode !== undefined && value.mode !== "continuable" && value.mode !== "one_shot") return undefined
  if (value.label !== undefined && typeof value.label !== "string") return undefined
  if (value.idempotencyKey !== undefined && typeof value.idempotencyKey !== "string") return undefined
  return {
    name: value.name,
    text: value.text,
    ...(value.kind ? { kind: value.kind } : {}),
    ...(value.label ? { label: value.label } : {}),
    ...(value.mode ? { mode: value.mode } : {}),
    ...(value.idempotencyKey || headerKey ? { idempotencyKey: value.idempotencyKey ?? headerKey! } : {}),
  }
}

function subagentErrorResponse(error: unknown, traceId: string): Response {
  if (!(error instanceof NexumSubagentError)) return errorResponse(500, "NEXUM_SUBAGENT_FAILED", "子代理操作失败", traceId)
  if (error.code === "invalid_prompt") return errorResponse(400, "NEXUM_INVALID_REQUEST", error.message, traceId)
  if (error.code === "parent_not_found" || error.code === "child_not_found") return errorResponse(404, NEXUM_SUBAGENT_NOT_FOUND, error.message, traceId)
  if (error.code === "parent_child_mismatch") return errorResponse(404, NEXUM_SUBAGENT_PARENT_MISMATCH, error.message, traceId)
  if (error.code === "session_busy") return errorResponse(409, NEXUM_SUBAGENT_BUSY, error.message, traceId)
  if (error.code === "not_continuable") return errorResponse(409, NEXUM_SUBAGENT_NOT_CONTINUABLE, error.message, traceId)
  if (error.code === "recovery_exhausted") return errorResponse(409, NEXUM_SUBAGENT_RECOVERY_EXHAUSTED, error.message, traceId)
  if (error.code === "result_pending") return errorResponse(409, NEXUM_SUBAGENT_RESULT_PENDING, error.message, traceId)
  if (error.code === "no_response_after_10_attempts") return errorResponse(504, NEXUM_SUBAGENT_NO_RESPONSE, error.message, traceId)
  if (error.code === "parent_terminal") return errorResponse(409, NEXUM_SUBAGENT_INVALID_TRANSITION, error.message, traceId)
  if (error.code === "invalid_transition") return errorResponse(409, NEXUM_SUBAGENT_INVALID_TRANSITION, error.message, traceId)
  if (error.code === "idempotency_conflict") return errorResponse(409, "NEXUM_IDEMPOTENCY_CONFLICT", error.message, traceId)
  return errorResponse(500, "NEXUM_SUBAGENT_FAILED", "子代理操作失败", traceId)
}

/** 返回 Session 的安全 canonical 消息分页。 */
async function listSessionMessages(
  url: URL,
  sessionID: string,
  sessionService: NexumSessionService,
  eventHub: NexumEventHub,
  messageStore: MessageStore,
  traceId: string,
): Promise<Response> {
  if (!(await sessionService.get(sessionID))) {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }

  const limit = parseMessagePageParameter(url.searchParams.get("limit"), 50)
  const before = parseMessagePageParameter(url.searchParams.get("before"), undefined)
  const snapshot = url.searchParams.get("snapshot")
  if (limit === undefined || limit < 1 || limit > 100) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "limit 必须是 1 到 100 的整数", traceId)
  }
  if (url.searchParams.has("before") && before === undefined) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "before 必须是非负整数", traceId)
  }

  const history = await messageStore.load(sessionID)
  const snapshotID = messageSnapshot(history)
  if (before !== undefined && snapshot !== null && snapshot !== snapshotID) {
    return errorResponse(409, "NEXUM_HISTORY_SNAPSHOT_EXPIRED", "历史消息快照已过期，请重新加载", traceId)
  }
  const end = before ?? history.length
  if (end > history.length) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "before 超出消息历史范围", traceId)
  }
  const start = Math.max(0, end - limit)
  const data: NexumSessionMessages = {
    messages: history.slice(start, end).map((message, offset) => ({
      index: start + offset,
      message: publicMessage(message),
    })),
    total: history.length,
    hasMore: start > 0,
    snapshotID,
    lastSequence: eventHub.lastSequence(sessionID),
    ...(start > 0 ? { nextBefore: start } : {}),
  }
  return jsonResponse({ data }, traceId)
}

/** 按需读取单条用户消息的图片附件；公共历史列表仍只返回脱敏摘要。 */
async function getSessionMessageAttachment(
  sessionID: string,
  messageIndex: number,
  attachmentIndex: number,
  sessionService: NexumSessionService,
  messageStore: MessageStore,
  traceId: string,
): Promise<Response> {
  if (!(await sessionService.get(sessionID))) {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  if (
    !Number.isSafeInteger(messageIndex) ||
    !Number.isSafeInteger(attachmentIndex) ||
    messageIndex < 0 ||
    attachmentIndex < 0
  ) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "消息和附件索引必须是非负整数", traceId)
  }
  const message = (await messageStore.load(sessionID))[messageIndex]
  if (!message) return errorResponse(404, "NEXUM_MESSAGE_NOT_FOUND", "消息不存在", traceId)
  const attachment = message.role === "user" ? message.attachments?.[attachmentIndex] : undefined
  const mime = attachment?.mime.toLowerCase()
  if (!attachment || !("base64" in attachment) || !mime || !isSupportedImageMime(mime)) {
    return errorResponse(404, "NEXUM_ATTACHMENT_NOT_FOUND", "附件内容不存在", traceId)
  }
  const data: NexumAttachmentRead = { name: attachment.name, mime, base64: attachment.base64 }
  return jsonResponse({ data }, traceId)
}

function parseDecimalIndex(value: string): number | undefined {
  if (!/^[0-9]+$/.test(value)) return undefined
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

/** 解析消息分页参数，未提供参数时使用调用方给定的默认值。 */
function parseMessagePageParameter(value: string | null, fallback: number | undefined): number | undefined {
  if (value === null) return fallback
  if (!/^\d+$/.test(value)) return undefined
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

/** 为分页历史生成当前 canonical 消息快照标识。 */
function messageSnapshot(history: readonly ModelMessage[]): string {
  return createHash("sha256").update(JSON.stringify(history)).digest("hex")
}

/** 将 Core canonical 消息转换成可供页面读取的脱敏消息。 */
function publicMessage(message: ModelMessage): NexumMessage {
  if (message.role === "system") {
    if (message.sourceID !== "context:summary") {
      return {
        role: "system",
        sourceID: "context:hidden",
        content: "内部系统上下文未在对话历史中展示",
      }
    }
    return {
      role: "system",
      content: redactNexumSensitiveValue(message.content) as string,
      ...(message.sourceID ? { sourceID: message.sourceID } : {}),
    }
  }
  if (message.role === "user") {
    const attachments = message.attachmentSummaries ?? message.attachments
    return {
      role: "user",
      content: redactNexumSensitiveValue(message.content) as string,
      ...(message.source ? { source: message.source } : {}),
      ...(message.sourceID ? { sourceID: message.sourceID } : {}),
      ...(message.skills ? { skills: message.skills } : {}),
      ...(attachments ? { attachments: publicAttachmentSummaries(attachments) } : {}),
    }
  }
  if (message.role === "tool") {
    return {
      role: "tool",
      toolCallID: message.toolCallID,
      content: redactNexumSensitiveValue(message.content) as string,
    }
  }
  return {
    role: "assistant",
    ...(message.content !== undefined ? { content: redactNexumSensitiveValue(message.content) as string } : {}),
    ...(message.reasoningContent !== undefined
      ? { reasoningContent: redactNexumSensitiveValue(message.reasoningContent) as string }
      : {}),
    ...(message.toolCalls
      ? {
          toolCalls: message.toolCalls.map((toolCall) => ({
            id: toolCall.id,
            name: toolCall.name,
            input: redactPublicRecord(toolCall.input),
          })),
        }
      : {}),
  }
}

/** 只向公共历史返回附件元数据，绝不透传模型输入中的 Base64。 */
function publicAttachmentSummaries(
  attachments: readonly (ModelImageAttachment | NexumAttachmentSummary)[],
): readonly NexumAttachmentSummary[] {
  return attachments.map((attachment) => {
    const mime = attachment.mime.toLowerCase()
    if ("base64" in attachment) {
      return {
        name: attachment.name,
        mime,
        kind: isSupportedImageMime(mime) ? "image" : "document",
        status: "parsed" as const,
      }
    }
    return {
      name: attachment.name,
      mime,
      kind: attachment.kind,
      status: attachment.status,
    }
  })
}

/** 对消息中的结构化值按字段名和文本规则做展示层脱敏。 */
function redactPublicRecord(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      isSensitiveMessageKey(key) ? "[REDACTED]" : redactPublicValue(item),
    ]),
  )
}

/** 递归处理消息中的数组、对象和凭据形状文本。 */
function redactPublicValue(value: unknown): unknown {
  if (typeof value === "string") return redactNexumSensitiveValue(value)
  if (Array.isArray(value)) return value.map(redactPublicValue)
  if (isRecord(value)) return redactPublicRecord(value)
  return value
}

/** 判断结构化消息字段是否可能直接承载凭据。 */
function isSensitiveMessageKey(key: string): boolean {
  return /(?:authorization|api[_-]?key|access[_-]?token|refresh[_-]?token|bearer[_-]?token|client[_-]?secret|private[_-]?key|token|password|secret|credential)/i.test(
    key,
  )
}

/** 执行安全模型能力 Probe，只返回能力状态。 */
async function probeModel(
  request: Request,
  modelProbe: NexumModelProbePort | undefined,
  traceId: string,
): Promise<Response> {
  if (!modelProbe) return errorResponse(503, "NEXUM_MODEL_PROBE_NOT_CONFIGURED", "模型 Probe 尚未配置", traceId)
  const payload = await readJsonRequest(request)
  const mode = isRecord(payload) && payload.mode !== undefined ? payload.mode : "both"
  if (mode !== "text" && mode !== "function_calling" && mode !== "both") {
    return errorResponse(400, "NEXUM_INVALID_MODEL_PROBE", "模型 Probe 模式无效", traceId)
  }

  try {
    const data = await modelProbe.probe({
      mode: mode as NexumModelProbeMode,
      signal: request.signal,
      timeoutMs: MODEL_PROBE_TIMEOUT_MS,
    })
    return jsonResponse({ data }, traceId)
  } catch (error) {
    if (error instanceof NexumModelError && error.code === "authentication_failed") {
      return errorResponse(401, "NEXUM_MODEL_AUTH_FAILED", "模型认证失败", traceId)
    }
    if (error instanceof NexumModelProbeError && error.code === "timeout") {
      return errorResponse(504, "NEXUM_MODEL_PROBE_TIMEOUT", "模型 Probe 超时", traceId)
    }
    if (error instanceof NexumModelProbeError || error instanceof NexumModelError) {
      return errorResponse(503, "NEXUM_MODEL_PROBE_FAILED", "模型 Probe 失败", traceId)
    }
    return errorResponse(503, "NEXUM_MODEL_PROBE_FAILED", "模型 Probe 失败", traceId)
  }
}

/**
 * 接受 Prompt 并异步启动 Nexum Coding Loop。
 *
 * @param request - 标准 Web 请求
 * @param sessionID - 目标 Session ID
 * @param sessionService - Session 查询服务
 * @param codingLoop - 可选的 Coding Loop 适配器
 * @param traceId - 当前请求链路标识
 * @returns accepted 响应或 caller-safe 错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
async function createPrompt(
  request: Request,
  sessionID: string,
  sessionService: NexumSessionService,
  messageStore: MessageStore,
  eventHub: NexumEventHub,
  sessionTitleGenerator: NexumSessionTitleGenerator | undefined,
  codingLoop: NexumCodingLoop | undefined,
  modelSnapshotPort: NexumModelSnapshotPort | undefined,
  executionStore: NexumExecutionStore | undefined,
  idempotencyStore: NexumIdempotencyStore | undefined,
  traceId: string,
  requestId?: string,
  logger?: NexumLogger,
  attachmentResourceStore?: AttachmentResourceStore,
  attachmentLimits: NexumAttachmentLimits = DEFAULT_ATTACHMENT_LIMITS,
): Promise<Response> {
  const session = await sessionService.get(sessionID)
  if (!session) {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  if (!codingLoop) {
    return errorResponse(503, "NEXUM_RUNTIME_NOT_CONFIGURED", "Nexum Runtime 尚未配置", traceId)
  }

  const payload = await readJsonRequest(request, MAX_PROMPT_JSON_BODY_BYTES)
  if (!isRecord(payload) || typeof payload.text !== "string" || payload.text.trim() === "") {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "text 必须是非空字符串", traceId)
  }

  const attachments = parseAttachments(payload.attachments, traceId, attachmentLimits)
  if (attachments instanceof Response) return attachments
  const attachmentResources = await parseAttachmentResourceReferences(payload.attachmentResources, sessionID, attachmentResourceStore, traceId, attachmentLimits)
  if (attachmentResources instanceof Response) return attachmentResources
  const attachmentBatchError = validatePromptAttachmentBatch(attachments, attachmentResources, traceId, attachmentLimits)
  if (attachmentBatchError) return attachmentBatchError
  const skills = parseSkillReferences(payload.text, payload.skills, traceId)
  if (skills instanceof Response) return skills
  const toolCatalog = parseWorkflowToolCatalog(payload.toolCatalog, traceId)
  if (toolCatalog instanceof Response) return toolCatalog
  const workflowId = parseCorrelationValue(payload.workflowId)
  if (payload.workflowId !== undefined && !workflowId) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "workflowId 无效", traceId)
  }

  const idempotencyKey = parseIdempotencyKey(request, payload, traceId)
  if (idempotencyKey instanceof Response) return idempotencyKey
  const idempotency = idempotencyKey
    ? await claimPromptIdempotency({
        idempotencyStore,
        sessionID,
        key: idempotencyKey,
        requestHash: promptRequestHash({ sessionID, text: payload.text, skills, attachments, attachmentResources, workflowId, toolCatalog }),
      }, traceId)
    : undefined
  if (idempotency instanceof Response) return idempotency
  if (idempotency && "replayed" in idempotency) return replayPromptIdempotency(idempotency.record, traceId)

  const latestSession = await sessionService.get(sessionID)
  if (!latestSession) {
    if (idempotency) await settlePromptIdempotency(idempotency, "failed", undefined, "NEXUM_SESSION_NOT_FOUND")
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  if (latestSession.status === "running" && !codingLoop.start) {
    if (idempotency) await settlePromptIdempotency(idempotency, "failed", undefined, "NEXUM_SESSION_RUN_CONFLICT")
    return errorResponse(409, "NEXUM_SESSION_RUN_CONFLICT", "Session 当前正在运行，请等待本轮完成后再提交", traceId)
  }
  const compatibleSession = await migrateLegacySessionModels(latestSession, sessionID, sessionService, modelSnapshotPort, eventHub)

  const shouldGenerateTitle = sessionTitleGenerator && sessionService.updateGeneratedName
    ? await canGenerateSessionTitle(compatibleSession, messageStore)
    : false
  const promptID = randomUUID()
  const executionID = idempotency?.executionID ?? randomUUID()

  const input = {
    sessionID,
    promptID,
    text: payload.text,
    executionID,
    ...(skills ? { skills } : {}),
    ...(attachments ? { attachments } : {}),
    ...(attachmentResources ? { attachmentResources } : {}),
    ...(requestId ? { requestId } : {}),
    ...(traceId ? { traceId } : {}),
    ...(workflowId ? { workflowId } : {}),
    ...(toolCatalog ? { toolCatalog: { ...toolCatalog, traceId } } : {}),
  }
  let started: NexumCodingLoopStart | undefined
  try {
    started = codingLoop.start?.(input)
  } catch (error) {
    if (error instanceof NexumModelResolutionError || error instanceof NexumAttachmentInterpretationError) {
      await sessionService.setStatus(sessionID, "idle").catch(() => undefined)
    }
    if (!(error instanceof NexumSessionError)) logRequestFailure(logger, request, requestId ?? requestIdFrom(request.headers.get(REQUEST_ID_HEADER)), traceId, error, {
      sessionID,
      executionID,
    })
    if (idempotency) await settlePromptIdempotency(idempotency, "failed", undefined, promptErrorCode(error))
    return promptAdmissionError(error, traceId)
  }
  if (started) {
    if (!started.accepted) {
      if (idempotency) await settlePromptIdempotency(idempotency, "failed", undefined, "NEXUM_SESSION_RUN_CONFLICT")
      return errorResponse(409, "NEXUM_SESSION_RUN_CONFLICT", "Session 当前正在运行，请等待本轮完成后再提交", traceId)
    }
    if (!started.admission) {
      if (idempotency) await settlePromptIdempotency(idempotency, "failed", undefined, "NEXUM_INTERNAL_ERROR")
      return errorResponse(500, "NEXUM_INTERNAL_ERROR", "Nexum Service 暂时不可用", traceId)
    }
    try {
      await started.admission
    } catch (error) {
      void started.promise.catch(() => undefined)
      if (error instanceof NexumModelResolutionError || error instanceof NexumAttachmentInterpretationError) {
        await sessionService.setStatus(sessionID, "idle").catch(() => undefined)
      }
      if (!(error instanceof NexumSessionError)) logRequestFailure(logger, request, requestId ?? requestIdFrom(request.headers.get(REQUEST_ID_HEADER)), traceId, error, {
        sessionID,
        executionID,
      })
      if (idempotency) await settlePromptIdempotency(idempotency, "failed", undefined, promptErrorCode(error))
      return promptAdmissionError(error, traceId)
    }
    const task = idempotency
      ? taskTimingFromExecution(await executionStore?.get(idempotency.executionID))
      : await latestTaskTiming(sessionID, executionStore)
    const accepted = {
      status: started.queued ? "queued" as const : "accepted" as const,
      promptID: started.promptID ?? promptID,
      executionID,
      ...(task ? { task } : {}),
    }
    if (started.queued) {
      const queued = (await codingLoop.listPrompts?.(sessionID))?.find((item) => item.promptID === started.promptID)
      if (queued) {
        await publishPromptLifecycleEvent(eventHub, { ...queued }, "prompt.submitted", traceId, requestId)
        await publishPromptQueueEvent(eventHub, queued, "prompt.queued", traceId, requestId)
      } else {
        await publishPromptLifecycleEvent(eventHub, {
          promptID: accepted.promptID,
          executionID,
          sessionID,
          status: "queued",
        }, "prompt.submitted", traceId, requestId)
      }
    } else {
      await publishPromptLifecycleEvent(eventHub, {
        promptID: accepted.promptID,
        executionID,
        sessionID,
        status: "delivering",
      }, "prompt.submitted", traceId, requestId)
    }
    if (shouldGenerateTitle) startSessionTitleGeneration({ sessionID, text: payload.text, sessionService, eventHub, sessionTitleGenerator, logger })
    if (idempotency) {
      await settlePromptIdempotency(idempotency, "accepted", accepted)
      observePromptExecution({
        promise: started.promise,
        idempotency,
        sessionID,
        executionID,
        request,
        requestId: requestId ?? requestIdFrom(request.headers.get(REQUEST_ID_HEADER)),
        traceId,
        logger,
      })
      return jsonResponse({ data: accepted }, traceId)
    }
    observePromptExecution({
      promise: started.promise,
      sessionID,
      executionID,
      request,
      requestId: requestId ?? requestIdFrom(request.headers.get(REQUEST_ID_HEADER)),
      traceId,
      logger,
    })
    return jsonResponse({ data: accepted }, traceId)
  }

  try {
    await sessionService.setStatus(sessionID, "running")
  } catch (error) {
    if (!(error instanceof NexumSessionError)) logRequestFailure(logger, request, requestId ?? requestIdFrom(request.headers.get(REQUEST_ID_HEADER)), traceId, error)
    if (idempotency) await settlePromptIdempotency(idempotency, "failed", undefined, promptErrorCode(error))
    return promptAdmissionError(error, traceId)
  }
  if (shouldGenerateTitle) startSessionTitleGeneration({ sessionID, text: payload.text, sessionService, eventHub, sessionTitleGenerator, logger })
  const promise = codingLoop.run(input)
  await publishPromptLifecycleEvent(eventHub, {
    promptID,
    executionID,
    sessionID,
    status: "delivering",
  }, "prompt.submitted", traceId, requestId)
  if (idempotency) {
    await settlePromptIdempotency(idempotency, "accepted", { status: "accepted", executionID, promptID })
    observePromptExecution({
      promise,
      idempotency,
      sessionID,
      executionID,
      request,
      requestId: requestId ?? requestIdFrom(request.headers.get(REQUEST_ID_HEADER)),
      traceId,
      logger,
    })
    return jsonResponse({ data: { status: "accepted", executionID: idempotency.executionID, promptID } }, traceId)
  }
  void promise.catch((error) => {
    if (!(error instanceof NexumSessionError)) logRequestFailure(logger, request, requestId ?? requestIdFrom(request.headers.get(REQUEST_ID_HEADER)), traceId, error, {
      sessionID,
      executionID,
    })
    void sessionService.setStatus(sessionID, "failed").catch(() => undefined)
  })
  return jsonResponse({ data: { status: "accepted", promptID } }, traceId)
}

type PromptIdempotency = {
  readonly idempotencyStore: NexumIdempotencyStore
  readonly sessionID: string
  readonly key: string
  readonly requestHash: string
  readonly executionID: string
}

async function claimPromptIdempotency(
  input: {
    readonly idempotencyStore: NexumIdempotencyStore | undefined
    readonly sessionID: string
    readonly key: string
    readonly requestHash: string
  },
  traceId: string,
): Promise<PromptIdempotency | { readonly replayed: true; readonly record: NexumIdempotencyRecord } | Response | undefined> {
  if (!input.idempotencyStore) return errorResponse(503, "NEXUM_IDEMPOTENCY_NOT_CONFIGURED", "Prompt 幂等能力尚未配置", traceId)
  const executionID = randomUUID()
  const claim = await input.idempotencyStore.claim({
    operation: "prompt",
    scope: `session:${input.sessionID}`,
    key: input.key,
    requestHash: input.requestHash,
    executionID,
  })
  if ("conflict" in claim && claim.conflict) return errorResponse(409, "NEXUM_IDEMPOTENCY_CONFLICT", "幂等键已被不同 Prompt 使用", traceId)
  if (!claim.created) return { replayed: true, record: claim.record }
  return { idempotencyStore: input.idempotencyStore, sessionID: input.sessionID, key: input.key, requestHash: input.requestHash, executionID }
}

async function settlePromptIdempotency(
  input: PromptIdempotency,
  status: "accepted" | "completed" | "failed" | "cancelled",
  response?: Record<string, unknown>,
  errorCode?: string,
): Promise<void> {
  await input.idempotencyStore.settle({
    operation: "prompt",
    scope: `session:${input.sessionID}`,
    key: input.key,
    requestHash: input.requestHash,
    executionID: input.executionID,
    status,
    ...(response ? { response } : {}),
    ...(errorCode ? { errorCode } : {}),
  }).catch(() => undefined)
}

type PromptExecutionObservation = {
  readonly promise: Promise<SessionRecord>
  readonly idempotency?: PromptIdempotency
  readonly sessionID: string
  readonly executionID: string
  readonly request: Request
  readonly requestId: string
  readonly traceId: string
  readonly logger?: NexumLogger
}

function observePromptExecution(input: PromptExecutionObservation): void {
  void input.promise.then(
    (session) => {
      if (!input.idempotency) return
      return settlePromptIdempotency(
        input.idempotency,
        session.status === "cancelled" ? "cancelled" : session.status === "failed" ? "failed" : "completed",
        { status: session.status === "cancelled" ? "cancelled" : session.status === "failed" ? "failed" : "completed", executionID: input.executionID },
        session.status === "failed" ? "NEXUM_PROMPT_FAILED" : undefined,
      )
    },
    (error) => {
      if (!(error instanceof NexumSessionError)) logRequestFailure(input.logger, input.request, input.requestId, input.traceId, error, {
        sessionID: input.sessionID,
        executionID: input.executionID,
      })
      if (input.idempotency) return settlePromptIdempotency(input.idempotency, "failed", { status: "failed", executionID: input.executionID }, promptErrorCode(error))
    },
  )
}

function replayPromptIdempotency(record: NexumIdempotencyRecord, traceId: string): Response {
  if (record.status === "failed") return errorResponse(503, record.errorCode ?? "NEXUM_PROMPT_FAILED", "Prompt 执行失败", traceId)
  if (record.status === "cancelled") return errorResponse(409, "NEXUM_RUN_CANCELLED", "Prompt 已取消", traceId)
  return jsonResponse({ data: { ...(record.response ?? { status: "accepted", executionID: record.executionID }), idempotent: true } }, traceId)
}

type ControlIdempotency = {
  readonly idempotencyStore: NexumIdempotencyStore
  readonly operation: "prompt_queue" | "goal" | "interaction"
  readonly scope: string
  readonly key: string
  readonly requestHash: string
}

async function claimInteractionReplyIdempotency(
  input: {
    readonly idempotencyStore: NexumIdempotencyStore | undefined
    readonly sessionID: string
    readonly requestID: string
    readonly key: string
    readonly requestHash: string
  },
  traceId: string,
): Promise<ControlIdempotency | { readonly replayed: true; readonly record: NexumIdempotencyRecord } | Response | undefined> {
  if (!input.idempotencyStore && input.key !== input.requestID) {
    return errorResponse(503, "NEXUM_IDEMPOTENCY_NOT_CONFIGURED", "交互回复幂等能力尚未配置", traceId)
  }
  if (!input.idempotencyStore) return undefined
  return claimControlIdempotency({
    idempotencyStore: input.idempotencyStore,
    operation: "interaction",
    scope: `session:${input.sessionID}:interaction:${input.requestID}`,
    key: input.key,
    requestHash: input.requestHash,
  }, traceId)
}

/**
 * 原子领取一个 Prompt/Goal 控制幂等键。
 *
 * @param input - 控制操作的作用域、请求指纹和持久化 Store
 * @param traceId - 当前请求链路标识
 * @returns 新建的控制记录、可直接回放的旧记录或稳定错误响应
 * @author lvdaxianer@yeah.net
 */
async function claimControlIdempotency(
  input: Omit<ControlIdempotency, "idempotencyStore"> & { readonly idempotencyStore: NexumIdempotencyStore | undefined },
  traceId: string,
): Promise<ControlIdempotency | { readonly replayed: true; readonly record: NexumIdempotencyRecord } | Response | undefined> {
  if (!input.idempotencyStore) return errorResponse(503, "NEXUM_IDEMPOTENCY_NOT_CONFIGURED", "控制操作幂等能力尚未配置", traceId)
  const claim = await input.idempotencyStore.claim({
    operation: input.operation,
    scope: input.scope,
    key: input.key,
    requestHash: input.requestHash,
  })
  if ("conflict" in claim && claim.conflict) return errorResponse(409, "NEXUM_IDEMPOTENCY_CONFLICT", "幂等键已被不同控制操作使用", traceId)
  if (!claim.created) return { replayed: true, record: claim.record }
  return { idempotencyStore: input.idempotencyStore, operation: input.operation, scope: input.scope, key: input.key, requestHash: input.requestHash }
}

/**
 * 持久化控制操作的最终结果；Store 故障不覆盖本次已经完成的控制操作。
 *
 * @param input - 已领取的幂等控制记录
 * @param status - 控制操作结果
 * @param response - 可安全回放的响应数据
 * @param errorCode - 失败时的稳定错误码
 * @returns 持久化完成的 Promise
 * @author lvdaxianer@yeah.net
 */
async function settleControlIdempotency(
  input: ControlIdempotency,
  status: "completed" | "failed",
  response?: Record<string, unknown>,
  errorCode?: string,
): Promise<void> {
  await input.idempotencyStore.settle({
    operation: input.operation,
    scope: input.scope,
    key: input.key,
    requestHash: input.requestHash,
    status,
    ...(response ? { response } : {}),
    ...(errorCode ? { errorCode } : {}),
  }).catch(() => undefined)
}

/**
 * 将已完成或失败的控制请求转换为稳定的重试响应。
 *
 * @param record - Store 中保存的幂等记录
 * @param traceId - 当前请求链路标识
 * @returns 原始结果、失败结果或处理中响应
 * @author lvdaxianer@yeah.net
 */
function replayControlIdempotency(record: NexumIdempotencyRecord, traceId: string): Response {
  if (record.status === "failed") return errorResponse(409, record.errorCode ?? "NEXUM_CONTROL_OPERATION_FAILED", "控制操作失败", traceId)
  if (record.response) return jsonResponse({ data: { ...record.response, idempotent: true } }, traceId)
  return errorResponse(409, "NEXUM_IDEMPOTENCY_IN_PROGRESS", "控制操作正在处理中，请稍后重试", traceId)
}

function promptErrorCode(error: unknown): string {
  if (error instanceof NexumModelResolutionError && (error.code === "file_unsupported" || error.code === "multimodal_unsupported")) {
    return NEXUM_MULTIMODAL_UNSUPPORTED
  }
  if (error instanceof NexumModelError && error.code === "multimodal_unsupported") {
    return NEXUM_MULTIMODAL_UNSUPPORTED
  }
  if (error instanceof NexumRunError) {
    if (error.code === "timeout") return "NEXUM_RUN_TIMEOUT"
    if (error.code === "cancelled") return "NEXUM_RUN_CANCELLED"
    if (error.code === "not_continuable") return "NEXUM_SESSION_NOT_CONTINUABLE"
  }
  if (error instanceof NexumSessionError) return `NEXUM_SESSION_${error.code.toUpperCase()}`
  return "NEXUM_PROMPT_FAILED"
}

function parseIdempotencyKey(request: Request, payload: Record<string, unknown>, traceId: string): string | Response | undefined {
  const bodyKey = payload.idempotencyKey === undefined ? undefined : parseCorrelationValue(payload.idempotencyKey)
  if (payload.idempotencyKey !== undefined && !bodyKey) return errorResponse(400, "NEXUM_INVALID_REQUEST", "idempotencyKey 无效", traceId)
  const headerValue = request.headers.get(IDEMPOTENCY_KEY_HEADER)
  const headerKey = headerValue === null ? undefined : parseCorrelationValue(headerValue)
  if (headerValue !== null && !headerKey) return errorResponse(400, "NEXUM_INVALID_REQUEST", "Idempotency-Key 无效", traceId)
  if (bodyKey && headerKey && bodyKey !== headerKey) return errorResponse(400, "NEXUM_INVALID_REQUEST", "请求体和 Header 的幂等键不一致", traceId)
  return bodyKey ?? headerKey
}

function promptRequestHash(input: {
  readonly sessionID: string
  readonly text: string
  readonly skills: readonly NexumSkillReference[] | undefined
  readonly attachments: readonly ModelImageAttachment[] | undefined
  readonly attachmentResources: readonly NexumAttachmentResourceRef[] | undefined
  readonly workflowId: string | undefined
  readonly toolCatalog: NexumWorkflowToolCatalog | undefined
}): string {
  return requestHash(input)
}

function requestHash(input: unknown): string {
  return `sha256:${createHash("sha256").update(stableJson(input)).digest("hex")}`
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`
  if (typeof value === "object" && value !== null) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`).join(",")}}`
  }
  return JSON.stringify(value) ?? "null"
}

/**
 * 判断当前 Prompt 是否仍满足一次性自动命名条件。
 *
 * @param session - 当前 Session
 * @param messageStore - canonical 消息存储
 * @returns 是否允许启动自动命名
 */
async function canGenerateSessionTitle(session: SessionRecord, messageStore: MessageStore): Promise<boolean> {
  if (sessionNameSource(session) !== "default") return false
  const history = await messageStore.load(session.sessionID).catch(() => undefined)
  return history ? !history.some((message) => message.role === "user") : false
}

/**
 * 异步生成标题并在成功持久化后发布名称事件。
 *
 * @param input - 标题生成所需的运行时端口
 */
function startSessionTitleGeneration(input: {
  readonly sessionID: string
  readonly text: string
  readonly sessionService: NexumSessionService
  readonly eventHub: NexumEventHub
  readonly sessionTitleGenerator: NexumSessionTitleGenerator | undefined
  readonly logger?: NexumLogger
}): void {
  const updateGeneratedName = input.sessionService.updateGeneratedName
  const sessionTitleGenerator = input.sessionTitleGenerator
  if (!updateGeneratedName || !sessionTitleGenerator) return
  void sessionTitleGenerator
    .generate({ sessionID: input.sessionID, text: input.text })
    .then((name) => name ? updateGeneratedName(input.sessionID, name) : undefined)
    .then((updated) => updated ? publishSessionNameEvent(input.eventHub, input.sessionID, updated.name, updated.updatedAt) : undefined)
    .catch((error: unknown) => {
      input.logger?.error("nexum.session_title_generation_failed", { sessionID: input.sessionID }, error)
    })
}

/**
 * 发布已持久化的 Session 名称更新事件。
 *
 * @param eventHub - Session 事件 Hub
 * @param sessionID - 目标 Session ID
 * @param name - 已保存的名称
 * @param updatedAt - 名称更新时间
 */
async function publishSessionNameEvent(eventHub: NexumEventHub, sessionID: string, name: string, updatedAt: string): Promise<void> {
  await eventHub.publish({
    eventID: randomUUID(),
    runID: `session-name:${sessionID}`,
    type: "session.name.updated",
    sessionID,
    sequence: await eventHub.nextSequence(sessionID),
    occurredAt: updatedAt,
    data: { name, updatedAt },
  })
}

/**
 * 读取 Session 名称来源，兼容缺失新字段的旧记录。
 *
 * @param session - 当前 Session
 * @returns 名称来源
 */
function sessionNameSource(session: SessionRecord): "default" | "manual" | "generated" {
  if (session.nameSource) return session.nameSource
  return session.name === basename(session.directory) ? "default" : "manual"
}

function parseAttachments(
  value: unknown,
  traceId: string,
  attachmentLimits: NexumAttachmentLimits,
): readonly ModelImageAttachment[] | undefined | Response {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > attachmentLimits.maxAttachments) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", `attachments 最多支持 ${attachmentLimits.maxAttachments} 个附件`, traceId)
  }
  const attachments = value.map((item) => parseAttachment(item, attachmentLimits, traceId))
  const attachmentError = attachments.find((attachment): attachment is Response => attachment instanceof Response)
  if (attachmentError) return attachmentError
  if (attachments.some((attachment) => attachment === undefined)) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "attachments 包含无效的附件", traceId)
  }
  const validAttachments = attachments.filter((attachment): attachment is NexumAttachment => attachment !== undefined)
  return validAttachments
}

/** 在 Prompt admission 边界解析、收敛并校验 Session 附件资源引用。 */
async function parseAttachmentResourceReferences(
  value: unknown,
  sessionID: string,
  store: AttachmentResourceStore | undefined,
  traceId: string,
  attachmentLimits: NexumAttachmentLimits,
): Promise<readonly NexumAttachmentResourceRef[] | undefined | Response> {
  if (value === undefined) return undefined
  if (!store) return errorResponse(503, "NEXUM_RUNTIME_NOT_CONFIGURED", "附件资源能力尚未配置", traceId)
  if (!Array.isArray(value) || value.length > attachmentLimits.maxAttachments) return errorResponse(400, "NEXUM_ATTACHMENT_RESOURCE_INVALID", `attachmentResources 最多支持 ${attachmentLimits.maxAttachments} 个资源`, traceId)
  const attachmentIDs = value.map(readAttachmentResourceID)
  if (attachmentIDs.some((attachmentID) => !attachmentID)) return errorResponse(400, "NEXUM_ATTACHMENT_RESOURCE_INVALID", "attachmentResources 包含无效引用", traceId)
  const resources = await Promise.all(attachmentIDs.map((attachmentID) => store.get(sessionID, attachmentID!)))
  if (resources.some((resource) => !resource)) return errorResponse(404, "NEXUM_ATTACHMENT_RESOURCE_NOT_FOUND", "附件资源不存在或不属于当前 Session", traceId)
  if (resources.some((resource) => resource?.status !== "ready")) return errorResponse(409, "NEXUM_ATTACHMENT_RESOURCE_NOT_READY", "附件资源尚未解析完成", traceId)
  const validResources = resources.filter((resource): resource is NexumAttachmentResourceRef => resource !== undefined)
  if (validResources.some((resource) => resource.sizeBytes > attachmentLimits.maxFileBytes)) return errorResponse(413, "NEXUM_ATTACHMENT_RESOURCE_TOO_LARGE", `附件资源不能超过 ${formatBytes(attachmentLimits.maxFileBytes)}`, traceId)
  if (validResources.reduce((sum, resource) => sum + resource.sizeBytes, 0) > attachmentLimits.maxBatchBytes) return errorResponse(400, "NEXUM_ATTACHMENT_RESOURCE_TOO_LARGE", `附件总大小不能超过 ${formatBytes(attachmentLimits.maxBatchBytes)}`, traceId)
  return validResources
}

function validatePromptAttachmentBatch(
  attachments: readonly ModelImageAttachment[] | undefined,
  attachmentResources: readonly NexumAttachmentResourceRef[] | undefined,
  traceId: string,
  attachmentLimits: NexumAttachmentLimits,
): Response | undefined {
  const count = (attachments?.length ?? 0) + (attachmentResources?.length ?? 0)
  if (count > attachmentLimits.maxAttachments) return errorResponse(400, "NEXUM_INVALID_REQUEST", `一次最多支持 ${attachmentLimits.maxAttachments} 个附件`, traceId)
  const totalBytes = (attachments?.reduce((sum, attachment) => sum + decodedBase64Bytes(attachment.base64), 0) ?? 0) + (attachmentResources?.reduce((sum, resource) => sum + resource.sizeBytes, 0) ?? 0)
  if (totalBytes > attachmentLimits.maxBatchBytes) return errorResponse(400, "NEXUM_ATTACHMENT_RESOURCE_TOO_LARGE", `附件总大小不能超过 ${formatBytes(attachmentLimits.maxBatchBytes)}`, traceId)
}

function readAttachmentResourceID(value: unknown): string | undefined {
  if (!isRecord(value) || typeof value.attachmentID !== "string" || value.attachmentID.length === 0 || value.attachmentID.length > 128) return undefined
  return value.attachmentID
}

function parseAttachment(value: unknown, attachmentLimits: NexumAttachmentLimits, traceId: string): NexumAttachment | Response | undefined {
  if (!isRecord(value)) return undefined
  const keys = Object.keys(value).sort()
  if (keys.join(",") !== "base64,mime,name") return undefined
  if (typeof value.name !== "string" || value.name.trim() === "" || value.name.length > 255) return undefined
  if (value.name.includes("/") || value.name.includes("\\")) return undefined
  if (typeof value.mime !== "string") return undefined
  const mime = value.mime.toLowerCase()
  if (!/^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+$/.test(mime)) return undefined
  if (typeof value.base64 !== "string" || !isBase64(value.base64)) return undefined
  const maxBytes = mime.startsWith("image/") ? Math.min(attachmentLimits.maxFileBytes, attachmentLimits.maxInlineImageBytes) : attachmentLimits.maxFileBytes
  if (decodedBase64Bytes(value.base64) > maxBytes) return errorResponse(413, "NEXUM_ATTACHMENT_RESOURCE_TOO_LARGE", `附件不能超过 ${formatBytes(maxBytes)}`, traceId)
  return { name: value.name, mime, base64: value.base64 }
}

function isSupportedImageMime(mime: string): mime is NexumImageAttachment["mime"] {
  return mime === "image/png" || mime === "image/jpeg" || mime === "image/gif" || mime === "image/webp"
}

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

function isBase64(value: string) {
  if (value.length === 0 || value.length % 4 !== 0) return false
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) return false
  if (value.endsWith("==")) return (BASE64_ALPHABET.indexOf(value.charAt(value.length - 3)) & 0b1111) === 0
  if (value.endsWith("=")) return (BASE64_ALPHABET.indexOf(value.charAt(value.length - 2)) & 0b11) === 0
  return true
}

function decodedBase64Bytes(value: string) {
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0
  return Math.floor(value.length * 3 / 4) - padding
}

/**
 * 在 HTTP 边界校验调用方提交的结构化 Skill 引用。
 * @param text 用户原始输入
 * @param value 未解析的请求字段
 * @param traceId 当前请求追踪 ID
 * @returns 校验后的引用、未提供时的 undefined，或稳定的错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-29
 */
function parseSkillReferences(text: string, value: unknown, traceId: string): readonly NexumSkillReference[] | undefined | Response {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) return errorResponse(400, "NEXUM_INVALID_REQUEST", "skills 必须是数组", traceId)
  const references = value.map((item) => parseSkillReference(text, item))
  if (references.some((reference) => reference === undefined)) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "skills 包含无效的 Skill 引用", traceId)
  }
  return references.filter((reference): reference is NexumSkillReference => reference !== undefined)
}

function parseWorkflowToolCatalog(value: unknown, traceId: string): NexumWorkflowToolCatalog | undefined | Response {
  if (value === undefined) return undefined
  if (!isRecord(value) || typeof value.version !== "string" || value.version.length === 0 || value.version.length > 128) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "toolCatalog.version 无效", traceId)
  }
  if (value.mode !== "default" && value.mode !== "explicit" && value.mode !== "dix-only") {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "toolCatalog.mode 无效", traceId)
  }
  if (!Array.isArray(value.definitions) || value.definitions.length > 128) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "toolCatalog.definitions 无效", traceId)
  }
  const definitions = value.definitions
  if (!definitions.every(isValidWorkflowToolDefinition)) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "toolCatalog.definitions 包含无效 Tool", traceId)
  }
  return {
    version: value.version,
    mode: value.mode,
    definitions,
  }
}

function isValidWorkflowToolDefinition(value: unknown): value is NexumWorkflowToolCatalog["definitions"][number] {
  return isRecord(value) &&
    typeof value.name === "string" && value.name.length > 0 && value.name.length <= 128 &&
    typeof value.description === "string" && value.description.length <= 4_096 &&
    isRecord(value.parameters)
}

/**
 * 校验单个 Skill 引用的结构、文本范围和 ID 文本一致性。
 * @param text 用户原始输入
 * @param value 未解析的引用对象
 * @returns 合法的结构化引用或 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-11-29
 */
function parseSkillReference(text: string, value: unknown): NexumSkillReference | undefined {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.name !== "string" || !isRecord(value.mention)) return undefined
  const namespace = value.namespace
  if (namespace !== undefined && namespace !== "global" && namespace !== "session") return undefined
  const mention = value.mention
  if (typeof mention.start !== "number" || !Number.isInteger(mention.start) || mention.start < 0) return undefined
  if (typeof mention.end !== "number" || !Number.isInteger(mention.end) || mention.end < mention.start) return undefined
  if (typeof mention.text !== "string" || mention.text !== `@${value.id}` || text.slice(mention.start, mention.end) !== mention.text) return undefined
  return { id: value.id, name: value.name, ...(namespace ? { namespace } : {}), mention: { start: mention.start, end: mention.end, text: mention.text } }
}

/**
 * 将 Prompt admission 异常转换为稳定的公共 HTTP 响应。
 *
 * @param error - admission 阶段捕获的异常
 * @param traceId - 当前请求链路标识
 * @returns caller-safe HTTP 错误响应
 * @author lvdaxianer@yeah.net
 */
function promptAdmissionError(error: unknown, traceId: string): Response {
  if (error instanceof NexumModelResolutionError && error.code === "file_unsupported") {
    return errorResponse(422, NEXUM_MULTIMODAL_UNSUPPORTED, "当前模型不支持通用文件附件", traceId)
  }
  if (error instanceof NexumModelResolutionError && error.code === "multimodal_unsupported") {
    return errorResponse(422, NEXUM_MULTIMODAL_UNSUPPORTED, "当前未配置可用的多模态模型，无法处理图片输入。请在模型设置中配置并选择支持图片输入的多模态模型后再重试。", traceId)
  }
  if (error instanceof NexumModelError && error.code === "multimodal_unsupported") {
    return errorResponse(422, NEXUM_MULTIMODAL_UNSUPPORTED, "当前未配置可用的多模态模型，无法处理图片输入。请在模型设置中配置并选择支持图片输入的多模态模型后再重试。", traceId)
  }
  if (error instanceof NexumModelResolutionError) {
    return errorResponse(503, "NEXUM_MODEL_UNAVAILABLE", "当前没有可用的模型", traceId)
  }
  if (error instanceof NexumAttachmentInterpretationError) {
    return errorResponse(422, NEXUM_ATTACHMENT_INTERPRETATION_FAILED, "图片附件解析失败，请稍后重试", traceId)
  }
  if (error instanceof NexumSessionError && error.code === "session_not_found") {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  if (error instanceof NexumSessionError && error.code === "session_busy") {
    return errorResponse(409, "NEXUM_SESSION_RUN_CONFLICT", "Session 当前正在运行，请等待本轮完成后再提交", traceId)
  }
  return errorResponse(500, "NEXUM_INTERNAL_ERROR", "Nexum Service 暂时不可用", traceId)
}

/**
 * 接受从既有 User 或 Tool 上下文继续运行的实验性请求。
 *
 * @param request - 标准 Web 请求
 * @param sessionID - 目标 Session ID
 * @param sessionService - Session 查询服务
 * @param codingLoop - 可选的 Coding Loop 继续适配器
 * @param traceId - 当前请求链路标识
 * @returns accepted 响应或 caller-safe 错误响应
 */
async function continueSession(
  request: Request,
  sessionID: string,
  sessionService: NexumSessionService,
  codingLoop: NexumCodingLoop | undefined,
  modelSnapshotPort: NexumModelSnapshotPort | undefined,
  eventHub: NexumEventHub,
  idempotencyStore: NexumIdempotencyStore | undefined,
  traceId: string,
  requestId: string | undefined,
  logger?: NexumLogger,
): Promise<Response> {
  const session = await sessionService.get(sessionID)
  if (!session) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  if (!codingLoop?.continueStart) {
    return errorResponse(503, "NEXUM_CONTINUE_NOT_CONFIGURED", "Nexum Continue 尚未配置", traceId)
  }

  const payload = await readJsonRequest(request)
  if (!isRecord(payload)) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "请求体必须是 JSON 对象", traceId)
  }

  const workflowId = parseCorrelationValue(payload.workflowId)
  if (payload.workflowId !== undefined && !workflowId) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "workflowId 无效", traceId)
  }

  const idempotencyKey = parseIdempotencyKey(request, payload, traceId)
  if (idempotencyKey instanceof Response) return idempotencyKey
  const idempotency = idempotencyKey
    ? await claimContinueIdempotency({
        idempotencyStore,
        sessionID,
        key: idempotencyKey,
        requestHash: requestHash({ operation: "continue", sessionID, workflowId }),
      }, traceId)
    : undefined
  if (idempotency instanceof Response) return idempotency
  if (idempotency && "replayed" in idempotency) return replayContinueIdempotency(idempotency.record, traceId)

  const latestSession = await sessionService.get(sessionID)
  if (!latestSession) {
    if (idempotency) await settleContinueIdempotency(idempotency, "failed", undefined, "NEXUM_SESSION_NOT_FOUND")
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  if (latestSession.status === "running") {
    if (idempotency) await settleContinueIdempotency(idempotency, "failed", undefined, "NEXUM_SESSION_RUN_CONFLICT")
    return errorResponse(409, "NEXUM_SESSION_RUN_CONFLICT", "Session 当前正在运行，请等待本轮完成后再继续", traceId)
  }
  await migrateLegacySessionModels(latestSession, sessionID, sessionService, modelSnapshotPort, eventHub)
  if (codingLoop.canContinue && !(await codingLoop.canContinue(sessionID))) {
    if (idempotency) await settleContinueIdempotency(idempotency, "failed", undefined, "NEXUM_SESSION_NOT_CONTINUABLE")
    return errorResponse(409, "NEXUM_SESSION_NOT_CONTINUABLE", "Session 没有可继续的上下文", traceId)
  }

  return startContinue(request, codingLoop, sessionID, traceId, requestId, workflowId, logger, idempotency)
}

/**
 * 兼容旧版同 ID 覆盖模型配置留下的 Session 快照，并保持缺失模型继续失败。
 *
 * @param session - 当前 Session
 * @param sessionID - Session ID
 * @param sessionService - Session 持久化服务
 * @param modelSnapshotPort - 模型快照解析端口
 * @param eventHub - Session 事件总线
 * @returns 迁移后的 Session，未发生迁移时返回原 Session
 * @author lvdaxianer@yeah.net
 */
async function migrateLegacySessionModels(
  session: SessionRecord,
  sessionID: string,
  sessionService: NexumSessionService,
  modelSnapshotPort: NexumModelSnapshotPort | undefined,
  eventHub: NexumEventHub,
): Promise<SessionRecord> {
  const previous = session.modelBindings ?? (session.modelSnapshot ? { llm: session.modelSnapshot } : undefined)
  if (!previous || !modelSnapshotPort || !sessionService.updateModelBindings) return session

  const llm = await migrateLegacySessionSnapshot(previous.llm, modelSnapshotPort)
  const multimodal = previous.multimodal
    ? await migrateLegacySessionSnapshot(previous.multimodal, modelSnapshotPort)
    : undefined
  if (!llm && !multimodal) return session

  const next = await sessionService.updateModelBindings(sessionID, {
    ...(llm ? { llm } : {}),
    ...(multimodal ? { multimodal } : {}),
  })
  const current = next.modelBindings ?? (next.modelSnapshot ? { llm: next.modelSnapshot } : previous)
  const changedRoles = [
    ...(previous.llm.configDigest !== current.llm.configDigest || previous.llm.modelID !== current.llm.modelID ? ["llm" as const] : []),
    ...(previous.multimodal?.configDigest !== current.multimodal?.configDigest || previous.multimodal?.modelID !== current.multimodal?.modelID ? ["multimodal" as const] : []),
  ]
  const sequence = eventHub.nextSequence ? await eventHub.nextSequence(sessionID) : eventHub.lastSequence(sessionID) + 1
  await eventHub.publish({
    eventID: randomUUID(),
    type: "session.model.changed",
    sessionID,
    sequence,
    occurredAt: new Date().toISOString(),
    data: {
      previous,
      current,
      changedRoles,
      previousModelID: previous.llm.modelID,
      modelID: current.llm.modelID,
      configDigest: current.llm.configDigest,
    },
  })
  return next
}

/**
 * 按原模型 ID 捕获当前配置；模型不存在时返回 undefined，交由执行阶段报告不可用。
 *
 * @param snapshot - Session 中保存的模型快照
 * @param modelSnapshotPort - 模型快照解析端口
 * @returns 需要替换的当前快照，或 undefined
 * @author lvdaxianer@yeah.net
 */
async function migrateLegacySessionSnapshot(
  snapshot: NexumModelSnapshot,
  modelSnapshotPort: NexumModelSnapshotPort,
): Promise<NexumModelSnapshot | undefined> {
  const resolved = await modelSnapshotPort.resolve(snapshot)
  if (resolved.available) return undefined
  const current = await modelSnapshotPort.capture(snapshot.modelID)
  if (!current || current.configDigest === snapshot.configDigest) return undefined
  return current
}

/**
 * 启动 Continue 并返回异步受理结果。
 *
 * @param codingLoop - Coding Loop 继续适配器
 * @param sessionID - 目标 Session ID
 * @param traceId - 当前请求链路标识
 * @returns accepted 响应或同步启动错误响应
 * @author lvdaxianer@yeah.net
 */
async function startContinue(
  request: Request,
  codingLoop: NexumCodingLoop,
  sessionID: string,
  traceId: string,
  requestId: string | undefined,
  workflowId: string | undefined,
  logger?: NexumLogger,
  idempotency?: ContinueIdempotency,
): Promise<Response> {
  try {
    const started = await codingLoop.continueStart!(sessionID, {
      ...(requestId ? { requestId } : {}),
      traceId,
      ...(workflowId ? { workflowId } : {}),
      ...(idempotency ? { executionID: idempotency.executionID } : {}),
    })
    if (!started.accepted) {
      if (idempotency) await settleContinueIdempotency(idempotency, "failed", undefined, continueErrorCode(started.reason))
      return continueAdmissionResponse(started.reason, traceId)
    }
    if (!started.admission) {
      if (idempotency) await settleContinueIdempotency(idempotency, "failed", undefined, "NEXUM_CONTINUE_FAILED")
      return errorResponse(503, "NEXUM_CONTINUE_FAILED", "Nexum Continue 暂时不可用", traceId)
    }
    try {
      await started.admission
    } catch (error) {
      void started.promise.catch(() => undefined)
      if (!(error instanceof NexumSessionError) && !(error instanceof NexumRunError))
        logRequestFailure(logger, request, requestId ?? requestIdFrom(request.headers.get(REQUEST_ID_HEADER)), traceId, error)
      if (idempotency) await settleContinueIdempotency(idempotency, "failed", undefined, continueErrorCode(error))
      return continueErrorResponse(error, traceId)
    }
    if (idempotency) {
      await settleContinueIdempotency(idempotency, "accepted", { status: "accepted", executionID: idempotency.executionID })
      observeContinueExecution(started.promise, idempotency)
      return jsonResponse({ data: { status: "accepted", executionID: idempotency.executionID } }, traceId)
    }
    void started.promise.catch(() => undefined)
    return jsonResponse({ data: { status: "accepted" } }, traceId)
  } catch (error) {
    if (!(error instanceof NexumSessionError) && !(error instanceof NexumRunError))
      logRequestFailure(logger, request, requestId ?? requestIdFrom(request.headers.get(REQUEST_ID_HEADER)), traceId, error)
    if (idempotency) await settleContinueIdempotency(idempotency, "failed", undefined, continueErrorCode(error))
    return continueErrorResponse(error, traceId)
  }
}

type ContinueIdempotency = {
  readonly idempotencyStore: NexumIdempotencyStore
  readonly sessionID: string
  readonly key: string
  readonly requestHash: string
  readonly executionID: string
}

async function claimContinueIdempotency(
  input: {
    readonly idempotencyStore: NexumIdempotencyStore | undefined
    readonly sessionID: string
    readonly key: string
    readonly requestHash: string
  },
  traceId: string,
): Promise<ContinueIdempotency | { readonly replayed: true; readonly record: NexumIdempotencyRecord } | Response | undefined> {
  if (!input.idempotencyStore) return errorResponse(503, "NEXUM_IDEMPOTENCY_NOT_CONFIGURED", "Continue 幂等能力尚未配置", traceId)
  const executionID = randomUUID()
  const claim = await input.idempotencyStore.claim({
    operation: "continue",
    scope: `session:${input.sessionID}`,
    key: input.key,
    requestHash: input.requestHash,
    executionID,
  })
  if ("conflict" in claim && claim.conflict) return errorResponse(409, "NEXUM_IDEMPOTENCY_CONFLICT", "幂等键已被不同 Continue 使用", traceId)
  if (!claim.created) return { replayed: true, record: claim.record }
  return { idempotencyStore: input.idempotencyStore, sessionID: input.sessionID, key: input.key, requestHash: input.requestHash, executionID }
}

async function settleContinueIdempotency(
  input: ContinueIdempotency,
  status: "accepted" | "completed" | "failed" | "cancelled",
  response?: Record<string, unknown>,
  errorCode?: string,
): Promise<void> {
  await input.idempotencyStore.settle({
    operation: "continue",
    scope: `session:${input.sessionID}`,
    key: input.key,
    requestHash: input.requestHash,
    executionID: input.executionID,
    status,
    ...(response ? { response } : {}),
    ...(errorCode ? { errorCode } : {}),
  }).catch(() => undefined)
}

function observeContinueExecution(promise: Promise<SessionRecord>, input: ContinueIdempotency): void {
  void promise.then(
    (session) => settleContinueIdempotency(
      input,
      session.status === "cancelled" ? "cancelled" : session.status === "failed" ? "failed" : "completed",
      { status: session.status === "cancelled" ? "cancelled" : session.status === "failed" ? "failed" : "completed", executionID: input.executionID },
      session.status === "failed" ? "NEXUM_CONTINUE_FAILED" : undefined,
    ),
    (error) => settleContinueIdempotency(input, "failed", { status: "failed", executionID: input.executionID }, continueErrorCode(error)),
  )
}

function replayContinueIdempotency(record: NexumIdempotencyRecord, traceId: string): Response {
  if (record.status === "failed") return errorResponse(503, record.errorCode ?? "NEXUM_CONTINUE_FAILED", "Continue 执行失败", traceId)
  if (record.status === "cancelled") return errorResponse(409, "NEXUM_RUN_CANCELLED", "Continue 已取消", traceId)
  return jsonResponse({ data: { ...(record.response ?? { status: "accepted", executionID: record.executionID }), idempotent: true } }, traceId)
}

function continueErrorCode(error: unknown): string {
  if (typeof error === "string") return error === "not_continuable" ? "NEXUM_SESSION_NOT_CONTINUABLE" : "NEXUM_SESSION_RUN_CONFLICT"
  if (error instanceof NexumRunError && error.code === "not_continuable") return "NEXUM_SESSION_NOT_CONTINUABLE"
  if (error instanceof NexumSessionError && error.code === "session_not_found") return "NEXUM_SESSION_NOT_FOUND"
  if (error instanceof NexumSessionError && error.code === "session_busy") return "NEXUM_SESSION_RUN_CONFLICT"
  return "NEXUM_CONTINUE_FAILED"
}

/**
 * 将 Core Continue admission 结果转换为稳定 HTTP 响应。
 *
 * @param reason - Core 返回的受理失败原因
 * @param traceId - 当前请求链路标识
 * @returns caller-safe 错误响应
 * @author lvdaxianer@yeah.net
 */
function continueAdmissionResponse(reason: "session_busy" | "not_continuable", traceId: string): Response {
  if (reason === "not_continuable") {
    return errorResponse(409, "NEXUM_SESSION_NOT_CONTINUABLE", "Session 没有可继续的上下文", traceId)
  }
  return errorResponse(409, "NEXUM_SESSION_RUN_CONFLICT", "Session 当前正在运行，请等待本轮完成后再继续", traceId)
}

/**
 * 将 Continue 同步启动异常转换为稳定 HTTP 错误。
 *
 * @param error - Continue 启动异常
 * @param traceId - 当前请求链路标识
 * @returns caller-safe 错误响应
 * @author lvdaxianer@yeah.net
 */
function continueErrorResponse(error: unknown, traceId: string): Response {
  if (error instanceof NexumSessionError && error.code === "session_not_found") {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  if (error instanceof NexumSessionError && error.code === "session_busy") {
    return errorResponse(409, "NEXUM_SESSION_RUN_CONFLICT", "Session 当前正在运行，请等待本轮完成后再继续", traceId)
  }
  if (error instanceof NexumRunError && error.code === "not_continuable") {
    return errorResponse(409, "NEXUM_SESSION_NOT_CONTINUABLE", "Session 没有可继续的上下文", traceId)
  }
  return errorResponse(503, "NEXUM_CONTINUE_FAILED", "Nexum Continue 暂时不可用", traceId)
}

/**
 * 请求取消指定 Session 的当前运行。
 *
 * @param sessionID - 目标 Session ID
 * @param sessionService - Session 查询与状态服务
 * @param codingLoop - 可选的 Coding Loop 取消适配器
 * @param traceId - 当前请求链路标识
 * @returns 取消结果或 caller-safe 错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
async function cancelSession(
  sessionID: string,
  sessionService: NexumSessionService,
  codingLoop: NexumCodingLoop | undefined,
  traceId: string,
  _requestId?: string,
): Promise<Response> {
  const session = await sessionService.get(sessionID)
  if (!session) {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }

  if (session.status === "completed" || session.status === "failed" || session.status === "cancelled") {
    return jsonResponse({ data: { status: "cancelled", idempotent: true } }, traceId)
  }

  try {
    // 服务端先复用 Core 能力判断，避免空闲请求被误报为取消成功。
    if (!canCancelSessionStatus(session.status)) {
      return errorResponse(409, "NEXUM_SESSION_CANCEL_CONFLICT", "Session 当前状态不允许取消", traceId)
    }
    if (codingLoop) {
      await codingLoop.cancel(sessionID)
    } else {
      await sessionService.setStatus(sessionID, "cancelled")
    }
    return jsonResponse({ data: { status: "cancelled" } }, traceId)
  } catch (error) {
    if (error instanceof NexumSessionError && error.code === "session_not_found") {
      return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
    }
    if (error instanceof NexumRunError) return cancelRunErrorResponse(error, traceId)
    return errorResponse(409, "NEXUM_SESSION_CANCEL_CONFLICT", "Session 当前状态不允许取消", traceId)
  }
}

function cancelRunErrorResponse(error: NexumRunError, traceId: string): Response {
  if (error.code === "timeout") return errorResponse(504, "NEXUM_RUN_TIMEOUT", "Agent run 超时", traceId)
  if (error.code === "cancelled") return jsonResponse({ data: { status: "cancelled" } }, traceId)
  if (error.code === "session_disconnected") {
    return errorResponse(503, "NEXUM_SESSION_DISCONNECTED", "Session 连接已断开", traceId)
  }
  if (error.code === "transport") return errorResponse(503, "NEXUM_TRANSPORT_ERROR", "Nexum 传输失败", traceId)
  return errorResponse(409, "NEXUM_SESSION_CANCEL_CONFLICT", "Session 当前状态不允许取消", traceId)
}

/** 通过稳定 sequence cursor 返回有限事件页，供 Web、CLI、ACP 在 SSE 之外做快照同步。 */
async function replaySessionEvents(
  sessionID: string,
  url: URL,
  sessionService: NexumSessionService,
  eventHub: NexumEventHub,
  traceId: string,
): Promise<Response> {
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  const afterSequence = parseMessagePageParameter(url.searchParams.get("afterSequence"), undefined)
  const limit = parseMessagePageParameter(url.searchParams.get("limit"), 100)
  if (url.searchParams.has("afterSequence") && afterSequence === undefined) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "afterSequence 必须是非负整数", traceId)
  }
  if (url.searchParams.has("limit") && (limit === undefined || limit < 1)) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "limit 必须是正整数", traceId)
  }
  const oldestSequence = await eventHub.oldestSequence?.(sessionID)
  const latestSequence = eventHub.lastSequence(sessionID)
  if (afterSequence !== undefined && oldestSequence !== undefined && afterSequence < oldestSequence - 1) {
    return errorResponse(410, "NEXUM_EVENT_CURSOR_EXPIRED", "事件游标已过期，请通过 authoritative snapshot 重建状态", traceId, {
      cursor: { oldestSequence, latestSequence },
      snapshot: {
        state: `/api/nexum/session/${encodeURIComponent(sessionID)}/state`,
        messages: `/api/experimental/nexum/session/${encodeURIComponent(sessionID)}/messages`,
      },
    })
  }
  const events = (await eventHub.replay(sessionID, afterSequence === undefined ? undefined : { afterSequence })).slice(0, limit)
  const nextSequence = (events.at(-1)?.sequence ?? afterSequence ?? 0) + 1
  return jsonResponse({
    data: {
      events: events.map(sanitizeRuntimeEvent),
      cursor: { oldestSequence: oldestSequence ?? 0, latestSequence },
      nextSequence,
      hasMore: nextSequence <= latestSequence,
    },
  }, traceId)
}

/** 返回 Session 的统一交互快照，保留稳定 requestID 供 Permission/Question reply 复用。 */
async function listSessionInteractions(
  sessionID: string,
  sessionService: NexumSessionService,
  interactionStore: NexumInteractionStore | undefined,
  traceId: string,
): Promise<Response> {
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  const interactions = (await interactionStore?.list() ?? [])
    .filter((record) => record.sessionID === sessionID)
    .map(toProtocolInteraction)
  return jsonResponse({ data: interactions }, traceId)
}

function toProtocolInteraction(record: NexumInteractionRecord): NexumProtocolInteraction {
  if (record.kind === "permission") {
    return {
      requestID: record.requestID,
      sessionID: record.sessionID,
      kind: record.kind,
      status: record.status,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      action: record.action,
      resource: record.resource,
      ...(record.reason === undefined ? {} : { reason: record.reason }),
    }
  }
  return {
    requestID: record.requestID,
    sessionID: record.sessionID,
    kind: record.kind,
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    toolCallID: record.toolCallID,
    questions: record.questions,
  }
}

/** 将指定 Session 的运行事件转换为 SSE 响应。 */
async function streamEvents(
  sessionID: string,
  sessionService: NexumSessionService | undefined,
  eventHub: NexumEventHub,
  afterEventID: string | null,
  afterSequence: number | undefined,
  traceId: string,
  requestId: string | undefined,
  executionStore: NexumExecutionStore | undefined,
  heartbeatMs = 15_000,
): Promise<Response> {
  if (sessionService && !(await sessionService.get(sessionID))) {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }

  const cursor = afterSequence ?? sequenceFromEventID(afterEventID, sessionID)
  const oldestSequence = await eventHub.oldestSequence?.(sessionID)
  if (cursor !== undefined && oldestSequence !== undefined && cursor < oldestSequence - 1) {
    return errorResponse(410, "NEXUM_EVENT_CURSOR_EXPIRED", "事件游标已过期，请通过 authoritative snapshot 重建状态", traceId, {
      cursor: { oldestSequence, latestSequence: eventHub.lastSequence(sessionID) },
      snapshot: {
        state: `/api/nexum/session/${encodeURIComponent(sessionID)}/state`,
        messages: `/api/experimental/nexum/session/${encodeURIComponent(sessionID)}/messages`,
      },
    })
  }

  const encoder = new TextEncoder()
  const iterator = eventHub
    .subscribe(
      sessionID,
      afterEventID || afterSequence !== undefined
        ? {
            ...(afterEventID ? { afterEventID } : {}),
            ...(afterSequence !== undefined ? { afterSequence } : {}),
          }
        : undefined,
    )
    [Symbol.asyncIterator]()
  let closed = false
  const taskSnapshots = new Map<string, NexumTaskTimingSummary>()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(": nexum-events-connected\n\n"))
      controller.enqueue(encoder.encode(formatSseEvent(createTransportEvent("transport.connected", { status: "connected" }))))
      void (async () => {
        let nextPromise = iterator.next()
        try {
          while (true) {
            if (closed) return
            let heartbeatTimer: ReturnType<typeof setTimeout> | undefined
            const heartbeat = new Promise<{ readonly kind: "heartbeat" }>((resolve) => {
              heartbeatTimer = setTimeout(() => resolve({ kind: "heartbeat" }), Math.max(1, heartbeatMs))
            })
            const next = await Promise.race([
              nextPromise.then((value) => ({ kind: "event" as const, value })),
              heartbeat,
            ])
            if (heartbeatTimer) clearTimeout(heartbeatTimer)
            if (next.kind === "heartbeat") {
              controller.enqueue(encoder.encode(formatSseEvent(createTransportEvent("transport.heartbeat", { status: "alive" }))))
              continue
            }
            const iteratorResult = next.value
            if (iteratorResult.done || closed) {
              if (!closed) controller.enqueue(encoder.encode(formatSseEvent(createTransportEvent("transport.disconnected", { reason: "stream_closed" }))))
              controller.close()
              return
            }
            const event = iteratorResult.value
            const eventID = event.eventID ?? `${event.sessionID}:${event.sequence}`
            controller.enqueue(encoder.encode(formatSseEvent(sanitizeRuntimeEvent(await decorateRuntimeEvent({
              ...event,
              eventID,
              runID: event.runID ?? "unknown",
              occurredAt: event.occurredAt ?? new Date().toISOString(),
              ...(event.requestId ?? requestId ? { requestId: event.requestId ?? requestId } : {}),
              traceId: event.traceId ?? traceId,
            }, executionStore, taskSnapshots)))))
            nextPromise = iterator.next()
          }
        } catch {
          if (!closed) {
            closed = true
            controller.enqueue(encoder.encode(formatSseEvent(createTransportEvent("transport.disconnected", {
              reason: "iterator_error",
              failureCode: "NEXUM_TRANSPORT_ERROR",
            }))))
            controller.close()
          }
        }
      })()
    },
    cancel() {
      closed = true
      void iterator.return?.()
    },
  })
  return new Response(stream, {
    headers: {
      "cache-control": "no-store",
      "content-type": "text/event-stream; charset=utf-8",
      connection: "keep-alive",
      [TRACE_ID_HEADER]: traceId,
    },
  })

  function createTransportEvent(type: string, data: Record<string, unknown>): RuntimeEvent {
    return {
      eventID: `transport:${randomUUID()}`,
      runID: "transport",
      type,
      sessionID,
      sequence: 0,
      occurredAt: new Date().toISOString(),
      ...(requestId ? { requestId } : {}),
      traceId,
      data: { ...data, transport: true },
    }
  }
}

function formatSseEvent(event: RuntimeEvent): string {
  return `event: ${event.type}\nid: ${event.eventID ?? `${event.sessionID}:${event.sequence}`}\ndata: ${JSON.stringify(event)}\n\n`
}

/**
 * 将运行事件限制为可公开序列化的字段。
 */
function sanitizeRuntimeEvent(event: RuntimeEvent): RuntimeEvent {
  return event.data === undefined ? event : { ...event, data: sanitizeRuntimeEventData(event.data, event.traceId, event.runID) }
}

/**
 * 删除事件中的原始请求、凭据、堆栈，并把错误转换为统一契约。
 */
function sanitizeRuntimeEventData(data: Record<string, unknown>, traceId?: string, runID?: string, depth = 0): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data).flatMap(([key, value]) => {
    if (EVENT_SENSITIVE_KEY_PATTERN.test(key)) return []
    if (key === "error") return [[key, toNexumErrorInfo(value, { traceId, runID })]]
    const sanitized = sanitizeRuntimeValue(value, depth + 1)
    return sanitized === undefined ? [] : [[key, sanitized]]
  }))
}

/**
 * 递归限制事件中的公开值，避免嵌套对象绕过敏感字段过滤。
 */
function sanitizeRuntimeValue(value: unknown, depth: number): unknown {
  if (depth > 4) return undefined
  if (typeof value === "string") return EVENT_SENSITIVE_VALUE_PATTERN.test(value) ? "[REDACTED]" : value.slice(0, 512)
  if (typeof value === "number" || typeof value === "boolean" || value === null) return value
  if (Array.isArray(value)) return value.slice(0, 32).map((item) => sanitizeRuntimeValue(item, depth + 1)).filter((item) => item !== undefined)
  if (!isRecord(value)) return undefined
  return sanitizeRuntimeEventData(value, undefined, undefined, depth)
}

function sequenceFromEventID(eventID: string | null, sessionID: string): number | undefined {
  if (!eventID) return undefined
  const prefix = `${sessionID}:`
  if (!eventID.startsWith(prefix)) return undefined
  const sequence = Number(eventID.slice(prefix.length))
  return Number.isSafeInteger(sequence) && sequence >= 0 ? sequence : undefined
}

const taskTerminalEventTypes = new Set(["run.completed", "run.failed", "run.cancelled", "run.timeout", "run.settled"])
const taskFinalExecutionStatuses = new Set(["completed", "failed", "cancelled", "recovery_exhausted"])

/** 将内部执行记录投影为不包含 Prompt、工具输入或错误详情的公开摘要。 */
function taskTimingFromExecution(record: NexumExecutionRecord | undefined, terminalAt?: string): NexumTaskTimingSummary | undefined {
  if (!record?.taskStartedAt) return undefined
  const waiting = terminalAt === undefined && record.status === "recovery_waiting"
  const final = terminalAt !== undefined || (!waiting && taskFinalExecutionStatuses.has(record.status))
  const taskCompletedAt = record.taskCompletedAt ?? (final ? terminalAt : undefined)
  const taskElapsedMs = record.taskElapsedMs ?? elapsedBetween(record.taskStartedAt, taskCompletedAt)
  return {
    executionID: record.executionID,
    status: waiting ? "waiting" : final ? "final" : "running",
    taskStartedAt: record.taskStartedAt,
    ...(taskCompletedAt ? { taskCompletedAt } : {}),
    ...(taskElapsedMs !== undefined ? { taskElapsedMs } : {}),
  }
}

/** 计算两个服务端 UTC 时间之间的非负毫秒差。 */
function elapsedBetween(startedAt: string, completedAt: string | undefined): number | undefined {
  if (!completedAt) return undefined
  const elapsedMs = Date.parse(completedAt) - Date.parse(startedAt)
  return Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : undefined
}

/** 读取指定 Session 最近更新的任务摘要，供刷新和 Prompt 响应恢复使用。 */
async function latestTaskTiming(sessionID: string, executionStore: NexumExecutionStore | undefined, terminalAt?: string): Promise<NexumTaskTimingSummary | undefined> {
  if (!executionStore) return undefined
  const records = await executionStore.list()
  const latest = records
    .filter((record) => record.sessionID === sessionID)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || right.executionID.localeCompare(left.executionID))[0]
  return taskTimingFromExecution(latest, terminalAt)
}

const NEXUM_SERVER_RUN_PHASES = ["preparing", "compacting", "waiting_model", "streaming_reasoning", "streaming_text", "waiting_tool", "running_tool", "waiting_permission", "waiting_question", "retrying", "settling"] as const
type NexumRunPhase = (typeof NEXUM_SERVER_RUN_PHASES)[number]
const nexumRunPhaseSet = new Set<NexumRunPhase>(NEXUM_SERVER_RUN_PHASES)
type NexumRunActivity = {
  readonly executionID: string
  readonly phase: NexumRunPhase
  readonly updatedAt: string
  readonly step?: number
}

function isNexumRunPhase(value: unknown): value is NexumRunPhase {
  return typeof value === "string" && nexumRunPhaseSet.has(value as NexumRunPhase)
}

/** 从有序事件历史恢复当前运行阶段；仅对仍处于 running 的执行返回活动快照。 */
async function latestRunActivity(
  sessionID: string,
  sessionStatus: SessionRecord["status"],
  executionStore: NexumExecutionStore | undefined,
  eventHub: NexumEventHub,
): Promise<NexumRunActivity | undefined> {
  if (sessionStatus !== "running" || !executionStore) return undefined
  const active = (await executionStore.list())
    .filter((record) => record.sessionID === sessionID && record.status === "running")
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || right.executionID.localeCompare(left.executionID))[0]
  if (!active) return undefined
  const event = (await eventHub.replay(sessionID)).findLast((candidate) => candidate.runID === active.executionID && candidate.type === "run.phase")
  const phase = event?.data?.phase
  if (!event || !isNexumRunPhase(phase) || event.data?.executionID !== active.executionID) return undefined
  return {
    executionID: active.executionID,
    phase,
    updatedAt: event.occurredAt ?? active.updatedAt,
    ...(typeof event.data.step === "number" ? { step: event.data.step } : {}),
  }
}

/** 在既有 lifecycle SSE 事件上附加任务摘要，不改变事件类型或旧 elapsedMs。 */
async function decorateRuntimeEvent(
  event: RuntimeEvent,
  executionStore: NexumExecutionStore | undefined,
  taskSnapshots: Map<string, NexumTaskTimingSummary>,
): Promise<RuntimeEvent> {
  if (!executionStore || !event.runID || !isTaskTimingEvent(event.type)) return event
  const cached = taskSnapshots.get(event.runID)
  if (cached?.status === "final" && taskTerminalEventTypes.has(event.type)) return withTaskTiming(event, cached)
  const record = await executionStore.get(event.runID).catch(() => undefined)
  const task = event.type === "run.started"
    ? taskTimingForRunStarted(record)
    : taskTimingForTerminalEvent(record, cached, event.occurredAt ?? new Date().toISOString())
  if (task?.status === "final") taskSnapshots.set(event.runID, task)
  return task ? withTaskTiming(event, task) : event
}

/** 为 run.started 固定运行中状态，避免重放已完成记录时提前冻结计时。 */
function taskTimingForRunStarted(record: NexumExecutionRecord | undefined): NexumTaskTimingSummary | undefined {
  if (!record?.taskStartedAt) return undefined
  return { executionID: record.executionID, status: "running", taskStartedAt: record.taskStartedAt }
}

/** 为同一 SSE 连接的所有终态事件复用不可变任务摘要。 */
function taskTimingForTerminalEvent(
  record: NexumExecutionRecord | undefined,
  cached: NexumTaskTimingSummary | undefined,
  occurredAt: string,
): NexumTaskTimingSummary | undefined {
  const persisted = taskTimingFromExecution(record)
  if (persisted?.status === "final") return persisted
  if (persisted?.status === "waiting") return persisted
  const started = cached ?? taskTimingFromExecution(record)
  if (!started?.taskStartedAt) return undefined
  const taskCompletedAt = record?.taskCompletedAt ?? occurredAt
  return {
    ...started,
    status: "final",
    taskCompletedAt,
    ...(record?.taskElapsedMs !== undefined
      ? { taskElapsedMs: record.taskElapsedMs }
      : { taskElapsedMs: elapsedBetween(started.taskStartedAt!, taskCompletedAt) }),
  }
}

/** 在既有事件 data 上附加任务摘要，保留原有 run elapsedMs 等字段。 */
function withTaskTiming(event: RuntimeEvent, task: NexumTaskTimingSummary): RuntimeEvent {
  return { ...event, data: { ...(event.data ?? {}), task } }
}

/** 判断事件是否属于任务计时需要装饰的既有 lifecycle 事件。 */
function isTaskTimingEvent(type: string): boolean {
  return type === "run.started" || taskTerminalEventTypes.has(type)
}

/** 返回页面刷新和断线恢复所需的安全 Session 快照。 */
async function getSessionState(
  sessionID: string,
  sessionService: NexumSessionService,
  codingLoop: NexumCodingLoop | undefined,
  executionStore: NexumExecutionStore | undefined,
  permissionBroker: NexumPermissionBroker | undefined,
  questionPort: NexumQuestionPort | undefined,
  eventHub: NexumEventHub,
  traceId: string,
  interactionStore: NexumInteractionStore | undefined,
  goalStore: NexumGoalStore | undefined,
  capabilityManifestStore: NexumCapabilityManifestStore | undefined,
  orchestrationExecutor: NexumOrchestrationExecutor | undefined,
): Promise<Response> {
  const session = await sessionService.get(sessionID)
  if (!session) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  const [pendingPermissions, pendingQuestions] = await Promise.all([
    permissionBroker?.list(sessionID) ?? [],
    questionPort?.list(sessionID) ?? [],
  ])
  const recoveryRequired = (await interactionStore?.list() ?? [])
    .filter((record) => record.sessionID === sessionID && (record.status === "recovery_required" || record.status === "orphaned"))
    .map((record) => ({
      requestID: record.requestID,
      sessionID: record.sessionID,
      kind: record.kind,
      status: record.status,
      updatedAt: record.updatedAt,
    }))
  const terminalAt = session.status === "completed" || session.status === "failed" || session.status === "cancelled" ? session.updatedAt : undefined
  const task = await latestTaskTiming(sessionID, executionStore, terminalAt)
  const activity = await latestRunActivity(sessionID, session.status, executionStore, eventHub)
  const orchestrations = orchestrationExecutor
    ? (await orchestrationExecutor.list(sessionID)).map(toPublicOrchestrationState)
    : []
  return jsonResponse(
    {
      data: {
        session: {
          ...toPublicSession(session),
        },
        canContinue: session.status !== "running" && codingLoop?.canContinue ? await codingLoop.canContinue(sessionID) : false,
        canCancel: canCancelSessionStatus(session.status),
        pendingPermissions,
        pendingQuestions,
        goals: goalStore ? (await goalStore.list(sessionID)).map(toPublicGoal) : [],
        capabilityPins: capabilityManifestStore ? await listReconciledCapabilityPins(sessionID, capabilityManifestStore) : [],
        recoveryRequired,
        queuedPrompts: codingLoop?.listPrompts ? (await codingLoop.listPrompts(sessionID)).map(toPublicPromptQueueItem) : [],
        ...(task ? { task } : {}),
        ...(activity ? { activity } : {}),
        ...(orchestrations.length > 0 ? { orchestrations } : {}),
        lastSequence: eventHub.lastSequence(sessionID),
      },
    },
    traceId,
  )
}

/** 将内部编排快照压缩为可安全刷新和展示的完成屏障摘要。 */
function toPublicOrchestrationState(execution: Awaited<ReturnType<NexumOrchestrationExecutor["list"]>>[number]): NexumOrchestrationState {
  const completedTaskIDs = new Set(
    execution.delegations
      .filter((delegation) => delegation.state === "completed")
      .flatMap((delegation) => execution.plan.delegations.find((item) => item.id === delegation.id)?.taskIDs ?? []),
  )
  return {
    planID: execution.planID,
    state: execution.state,
    totalTasks: execution.plan.tasks.length,
    verifiedTasks: completedTaskIDs.size,
    activeChildren: execution.delegations.filter((delegation) => delegation.state === "running").length,
    queuedChildren: execution.delegations.filter((delegation) => delegation.state === "queued").length,
    failedChildren: execution.delegations.filter((delegation) => delegation.state === "failed").length,
    updatedAt: execution.updatedAt,
  }
}

/** 返回 Session 的安全执行恢复状态，不暴露内部路径、锁或原始异常。 */
async function getSessionRecovery(
  sessionID: string,
  sessionService: NexumSessionService,
  executionStore: NexumExecutionStore | undefined,
  traceId: string,
): Promise<Response> {
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  if (!executionStore) return jsonResponse({ data: [] }, traceId)
  const records = await executionStore.list()
  return jsonResponse(
    {
      data: records
        .filter((record) => record.sessionID === sessionID)
        .map(toPublicExecutionRecovery),
    },
    traceId,
  )
}

/** 返回指定执行的 append-only journal，供客户端在重启后重建执行状态。 */
async function getExecutionJournal(
  sessionID: string,
  executionID: string,
  sessionService: NexumSessionService,
  executionJournal: NexumExecutionJournalStore | undefined,
  traceId: string,
): Promise<Response> {
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  const entries = executionJournal
    ? await executionJournal.list({ sessionID, executionID })
    : []
  return jsonResponse({ data: { executionID, sessionID, entries } satisfies NexumExecutionJournal }, traceId)
}

async function handleGoalRequest(
  request: Request,
  sessionID: string,
  goalID: string | undefined,
  operation: string | undefined,
  sessionService: NexumSessionService,
  goalStore: NexumGoalStore | undefined,
  idempotencyStore: NexumIdempotencyStore | undefined,
  traceId: string,
): Promise<Response> {
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  if (!goalStore) return errorResponse(503, "NEXUM_GOAL_NOT_CONFIGURED", "Goal Runtime 尚未配置", traceId)
  if (!goalID && request.method === "GET") return jsonResponse({ data: (await goalStore.list(sessionID)).map(toPublicGoal) }, traceId)
  if (!goalID && request.method === "POST") {
    const payload = await readJsonRequest(request)
    if (!isRecord(payload) || typeof payload.objective !== "string" || !Array.isArray(payload.successCriteria) || payload.successCriteria.some((item) => typeof item !== "string")) {
      return errorResponse(400, "NEXUM_INVALID_REQUEST", "objective 和 successCriteria 必须有效", traceId)
    }
    try {
      const goal = await goalStore.create({ sessionID, objective: payload.objective.trim(), successCriteria: payload.successCriteria.map((item) => item.trim()).filter(Boolean) })
      return jsonResponse({ data: toPublicGoal(goal) }, traceId)
    } catch (error) {
      return errorResponse(409, "NEXUM_GOAL_CONFLICT", error instanceof Error ? error.message : "Session 已有未完成 Goal", traceId)
    }
  }
  if (!goalID) return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "Goal 路径方法不匹配", traceId)
  const current = await goalStore.get(goalID)
  if (!current || current.sessionID !== sessionID) return errorResponse(404, "NEXUM_GOAL_NOT_FOUND", "Goal 不存在", traceId)
  if (!operation && request.method === "GET") return jsonResponse({ data: toPublicGoal(current) }, traceId)
  if (!operation && request.method === "PATCH") {
    const payload = await readJsonRequest(request)
    if (!isRecord(payload) || (payload.progress !== undefined && typeof payload.progress !== "string")) return errorResponse(400, "NEXUM_INVALID_REQUEST", "progress 必须是字符串", traceId)
    const updated = { ...current, ...(payload.progress === undefined ? {} : { progress: payload.progress }), updatedAt: new Date().toISOString() }
    return jsonResponse({ data: toPublicGoal(await goalStore.update(goalID, updated)) }, traceId)
  }
  if (request.method !== "POST" || !operation) return errorResponse(405, "NEXUM_METHOD_NOT_ALLOWED", "Goal 操作方法不匹配", traceId)
  const payload = await readJsonRequest(request)
  const control = operation === "pause" || operation === "resume" || operation === "replace" || operation === "cancel"
  const idempotencyKey = control ? parseIdempotencyKey(request, isRecord(payload) ? payload : {}, traceId) : undefined
  if (idempotencyKey instanceof Response) return idempotencyKey
  const idempotency = idempotencyKey
    ? await claimControlIdempotency({
        idempotencyStore,
        operation: "goal",
        scope: `session:${sessionID}:goal:${goalID}`,
        key: idempotencyKey,
        requestHash: requestHash({ operation, sessionID, goalID, payload: isRecord(payload) ? Object.fromEntries(Object.entries(payload).filter(([key]) => key !== "idempotencyKey")) : {} }),
      }, traceId)
    : undefined
  if (idempotency instanceof Response) return idempotency
  if (idempotency && "replayed" in idempotency) return replayControlIdempotency(idempotency.record, traceId)
  const reject = async (status: number, code: string, message: string): Promise<Response> => {
    if (idempotency) await settleControlIdempotency(idempotency, "failed", undefined, code)
    return errorResponse(status, code, message, traceId)
  }
  const respond = async (goal: NexumGoal): Promise<Response> => {
    const response = toPublicGoal(goal)
    if (idempotency) await settleControlIdempotency(idempotency, "completed", response)
    return jsonResponse({ data: response }, traceId)
  }
  const now = new Date().toISOString()
  if (operation === "pause") {
    if (current.status !== "active" && current.status !== "created" && current.status !== "blocked") return reject(409, "NEXUM_GOAL_INVALID_TRANSITION", "Goal 当前状态不能暂停")
    return respond(await goalStore.update(goalID, { ...current, status: "paused", updatedAt: now }))
  }
  if (operation === "resume") {
    if (current.status === "active") return respond(current)
    if (current.status !== "paused" && current.status !== "created" && current.status !== "blocked") return reject(409, "NEXUM_GOAL_INVALID_TRANSITION", "Goal 当前状态不能恢复")
    const executionID = isRecord(payload) && typeof payload.executionID === "string" ? payload.executionID : randomUUID()
    return respond(await goalStore.update(goalID, { ...current, status: "active", executionID, startedAt: current.startedAt ?? now, updatedAt: now }))
  }
  if (operation === "replace") {
    if (current.status === "active") return reject(409, "NEXUM_GOAL_INVALID_TRANSITION", "Active Goal 不能直接替换")
    if (!isRecord(payload) || typeof payload.objective !== "string" || !Array.isArray(payload.successCriteria) || payload.successCriteria.some((item) => typeof item !== "string")) return reject(400, "NEXUM_INVALID_REQUEST", "objective 和 successCriteria 必须有效")
    return respond(await goalStore.update(goalID, { ...current, objective: payload.objective.trim(), successCriteria: payload.successCriteria.map((item) => item.trim()).filter(Boolean), status: "created", progress: undefined, executionID: undefined, verification: undefined, failureCode: undefined, completedAt: undefined, updatedAt: now }))
  }
  if (operation === "verify") {
    if (!isRecord(payload) || typeof payload.passed !== "boolean" || typeof payload.summary !== "string") return errorResponse(400, "NEXUM_INVALID_REQUEST", "passed 和 summary 必须有效", traceId)
    if (current.status !== "active" && current.status !== "blocked") return errorResponse(409, "NEXUM_GOAL_INVALID_TRANSITION", "Goal 当前状态不能验证", traceId)
    const verification = { status: payload.passed ? "passed" as const : "failed" as const, summary: payload.summary, ...(Array.isArray(payload.evidence) && payload.evidence.every((item) => typeof item === "string") ? { evidence: payload.evidence } : {}), verifiedAt: now }
    return jsonResponse({ data: toPublicGoal(await goalStore.update(goalID, { ...current, status: payload.passed ? "completed" : "blocked", ...(payload.passed ? { completedAt: now } : {}), verification, updatedAt: now })) }, traceId)
  }
  if (operation === "cancel") {
    if (["completed", "failed", "cancelled"].includes(current.status)) return respond(current)
    return respond(await goalStore.update(goalID, { ...current, status: "cancelled", completedAt: now, updatedAt: now }))
  }
  return errorResponse(404, "NEXUM_GOAL_OPERATION_NOT_FOUND", "Goal 操作不存在", traceId)
}

function toPublicGoal(goal: NexumGoal): NexumProtocolGoal {
  return goal
}

async function listCapabilityManifests(store: NexumCapabilityManifestStore | undefined, traceId: string): Promise<Response> {
  if (!store) return errorResponse(503, "NEXUM_CAPABILITY_MANIFEST_NOT_CONFIGURED", "Capability manifest Runtime 尚未配置", traceId)
  return jsonResponse({ data: (await store.list()).map(toPublicCapabilityManifest) }, traceId)
}

async function registerCapabilityManifest(request: Request, sessionService: NexumSessionService, eventHub: NexumEventHub, store: NexumCapabilityManifestStore | undefined, traceId: string): Promise<Response> {
  if (!store) return errorResponse(503, "NEXUM_CAPABILITY_MANIFEST_NOT_CONFIGURED", "Capability manifest Runtime 尚未配置", traceId)
  const payload = await readJsonRequest(request)
  if (!isRecord(payload)) return errorResponse(400, "NEXUM_INVALID_REQUEST", "Capability manifest 字段不完整", traceId)
  const capabilityID = typeof payload.capabilityID === "string" && payload.capabilityID.trim().length > 0 ? payload.capabilityID.trim() : undefined
  const name = typeof payload.name === "string" && payload.name.trim().length > 0 ? payload.name.trim() : undefined
  const version = typeof payload.version === "string" && payload.version.trim().length > 0 ? payload.version.trim() : undefined
  const source = typeof payload.source === "string" && payload.source.trim().length > 0 ? payload.source.trim() : undefined
  const digest = typeof payload.digest === "string" && payload.digest.trim().length > 0 ? payload.digest.trim() : undefined
  const capabilities = Array.isArray(payload.capabilities) && payload.capabilities.every((item) => typeof item === "string" && item.trim().length > 0) ? payload.capabilities.map((item) => item.trim()) : undefined
  const declaredPermissions = Array.isArray(payload.declaredPermissions) && payload.declaredPermissions.every((item) => typeof item === "string" && item.trim().length > 0) ? payload.declaredPermissions.map((item) => item.trim()) : undefined
  if (![capabilityID, name, version, source, digest, capabilities, declaredPermissions].every(Boolean) || !["skill", "plugin", "mcp"].includes(String(payload.kind))) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "Capability manifest 字段不完整", traceId)
  }
  const now = new Date().toISOString()
  const trust = payload.trust === "builtin" || payload.trust === "verified" || payload.trust === "local" || payload.trust === "blocked" ? payload.trust : "unknown"
  const requestedStatus = payload.status === "ready" || payload.status === "blocked" || payload.status === "unavailable" ? payload.status : "review_required"
  const manifest: NexumCapabilityManifest = {
    capabilityID: capabilityID!,
    kind: payload.kind as NexumCapabilityManifest["kind"],
    name: name!,
    version: version!,
    source: source!,
    digest: digest!,
    capabilities: capabilities!,
    declaredPermissions: declaredPermissions!,
    trust,
    status: trust === "blocked" || requestedStatus === "blocked" ? "blocked" : trust === "unknown" ? "review_required" : requestedStatus,
    createdAt: now,
    updatedAt: now,
  }
  const saved = await store.upsert(manifest)
  await publishCapabilityManifestUpdate(sessionService, eventHub, saved)
  return jsonResponse({ data: toPublicCapabilityManifest(saved) }, traceId)
}

async function listSessionCapabilityPins(sessionID: string, sessionService: NexumSessionService, store: NexumCapabilityManifestStore | undefined, traceId: string): Promise<Response> {
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  if (!store) return errorResponse(503, "NEXUM_CAPABILITY_MANIFEST_NOT_CONFIGURED", "Capability manifest Runtime 尚未配置", traceId)
  return jsonResponse({ data: await listReconciledCapabilityPins(sessionID, store) }, traceId)
}

async function pinSessionCapability(sessionID: string, capabilityID: string, sessionService: NexumSessionService, eventHub: NexumEventHub, store: NexumCapabilityManifestStore | undefined, traceId: string): Promise<Response> {
  if (!(await sessionService.get(sessionID))) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  if (!store) return errorResponse(503, "NEXUM_CAPABILITY_MANIFEST_NOT_CONFIGURED", "Capability manifest Runtime 尚未配置", traceId)
  const manifest = await store.get(capabilityID)
  if (!manifest) {
    await publishCapabilityActivation(eventHub, sessionID, { capabilityID, status: "rejected", reason: "manifest_not_found" })
    return errorResponse(404, "NEXUM_CAPABILITY_NOT_FOUND", "Capability manifest 不存在", traceId)
  }
  const previous = (await store.listPins(sessionID)).find((pin) => pin.capabilityID === capabilityID)
  const status = manifest.trust === "blocked" || manifest.status === "blocked" || previous?.status === "unavailable" ? "unavailable" : previous && previous.manifestDigest !== manifest.digest ? "review_required" : manifest.trust === "unknown" || manifest.status !== "ready" ? "review_required" : "active"
  await publishCapabilityActivation(eventHub, sessionID, {
    capabilityID,
    manifestDigest: manifest.digest,
    status: "accepted",
    activationStatus: status,
    reason: status === "active" ? "trusted_manifest" : status === "unavailable" ? "blocked_or_missing_policy" : previous && previous.manifestDigest !== manifest.digest ? "digest_changed" : "review_required",
  })
  const pin: NexumSessionCapabilityPin = {
    sessionID,
    capabilityID,
    manifestDigest: manifest.digest,
    status,
    updatedAt: new Date().toISOString(),
  }
  return jsonResponse({ data: toPublicSessionCapabilityPin(await store.pin(pin)) }, traceId)
}

function toPublicCapabilityManifest(manifest: NexumCapabilityManifest): NexumProtocolCapabilityManifest { return manifest }
function toPublicSessionCapabilityPin(pin: NexumSessionCapabilityPin): NexumProtocolSessionCapabilityPin { return pin }

async function listReconciledCapabilityPins(sessionID: string, store: NexumCapabilityManifestStore): Promise<readonly NexumProtocolSessionCapabilityPin[]> {
  const pins = await store.listPins(sessionID)
  return Promise.all(pins.map(async (pin) => {
    const manifest = await store.get(pin.capabilityID)
    if (!manifest) {
      const unavailable = { ...pin, status: "unavailable" as const, updatedAt: new Date().toISOString() }
      await store.pin(unavailable)
      return toPublicSessionCapabilityPin(unavailable)
    }
    if (manifest.digest !== pin.manifestDigest && pin.status !== "unavailable") {
      const reviewRequired = { ...pin, status: "review_required" as const, updatedAt: new Date().toISOString() }
      await store.pin(reviewRequired)
      return toPublicSessionCapabilityPin(reviewRequired)
    }
    return toPublicSessionCapabilityPin(pin)
  }))
}

async function publishCapabilityActivation(eventHub: NexumEventHub, sessionID: string, data: Record<string, string>): Promise<void> {
  await eventHub.publish({
    eventID: randomUUID(),
    runID: `capability:${randomUUID()}`,
    type: "capability.activation",
    sessionID,
    sequence: await eventHub.nextSequence(sessionID),
    occurredAt: new Date().toISOString(),
    data,
  })
}

async function publishCapabilityManifestUpdate(sessionService: NexumSessionService, eventHub: NexumEventHub, manifest: NexumCapabilityManifest): Promise<void> {
  await Promise.all((await sessionService.list()).map((session) => publishCapabilityActivation(eventHub, session.sessionID, {
    capabilityID: manifest.capabilityID,
    kind: manifest.kind,
    manifestDigest: manifest.digest,
    trust: manifest.trust,
    manifestStatus: manifest.status,
    status: "discovered",
  })))
}

/** 将执行记录映射为恢复端点的 caller-safe 响应。 */
function toPublicExecutionRecovery(record: NexumExecutionRecord) {
  const task = taskTimingFromExecution(record)
  return {
    executionID: record.executionID,
    sessionID: record.sessionID,
    mode: record.mode,
    status: record.status,
    attempt: record.attempt,
    maxAttempts: record.maxAttempts,
    recoverable: record.recoverable,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    ...(record.errorCode ? { errorCode: record.errorCode } : {}),
    ...(task ? { task } : {}),
  }
}

/** 返回指定 Session 的待审批权限请求。 */
async function listPermissions(
  sessionID: string,
  sessionService: NexumSessionService,
  permissionBroker: NexumPermissionBroker | undefined,
  traceId: string,
): Promise<Response> {
  if (!permissionBroker) {
    return errorResponse(503, "NEXUM_PERMISSION_NOT_CONFIGURED", "Nexum Permission 尚未配置", traceId)
  }
  if (!(await sessionService.get(sessionID))) {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  return jsonResponse({ data: await permissionBroker.list(sessionID) }, traceId)
}

/**
 * 处理权限审批回复。
 *
 * @param request - 标准 Web 请求
 * @param sessionID - 目标 Session ID
 * @param requestID - 待审批权限请求 ID
 * @param sessionService - Session 查询服务
 * @param permissionBroker - 权限审批 Broker
 * @param traceId - 当前请求链路标识
 * @returns 审批结果或 caller-safe 错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
async function replyPermission(
  request: Request,
  sessionID: string,
  requestID: string,
  sessionService: NexumSessionService,
  permissionBroker: NexumPermissionBroker | undefined,
  interactionStore: NexumInteractionStore | undefined,
  idempotencyStore: NexumIdempotencyStore | undefined,
  traceId: string,
): Promise<Response> {
  if (!permissionBroker) {
    return errorResponse(503, "NEXUM_PERMISSION_NOT_CONFIGURED", "Nexum Permission 尚未配置", traceId)
  }
  if (!(await sessionService.get(sessionID))) {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || typeof payload.decision !== "string") {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "decision 必须是有效的权限决策", traceId)
  }
  const idempotencyKey = parseIdempotencyKey(request, payload, traceId)
  if (idempotencyKey instanceof Response) return idempotencyKey
  const idempotency = await claimInteractionReplyIdempotency({
    idempotencyStore,
    sessionID,
    requestID,
    key: idempotencyKey ?? requestID,
    requestHash: requestHash({ kind: "permission", sessionID, requestID, decision: payload.decision }),
  }, traceId)
  if (idempotency instanceof Response) return idempotency
  if (idempotency && "replayed" in idempotency) return replayControlIdempotency(idempotency.record, traceId)
  const recovery = await interactionRecoveryResponse(interactionStore, sessionID, requestID, traceId)
  if (recovery) {
    if (idempotency) await settleControlIdempotency(idempotency, "failed", undefined, "NEXUM_INTERACTION_RECOVERY_REQUIRED")
    return recovery
  }

  try {
    const decision = await permissionBroker.reply({
      sessionID,
      requestID,
      decision: payload.decision as "allow_once" | "allow_always" | "deny",
    })
    const response = { status: decision === "deny" ? "denied" as const : "approved" as const }
    if (idempotency) await settleControlIdempotency(idempotency, "completed", response)
    return jsonResponse({ data: response }, traceId)
  } catch (error) {
    if (error instanceof NexumPermissionError && error.code === "not_found") {
      if (idempotency) await settleControlIdempotency(idempotency, "failed", undefined, "NEXUM_PERMISSION_NOT_FOUND")
      return errorResponse(404, "NEXUM_PERMISSION_NOT_FOUND", "权限请求不存在", traceId)
    }
    if (error instanceof NexumPermissionError && error.code === "session_mismatch") {
      if (idempotency) await settleControlIdempotency(idempotency, "failed", undefined, "NEXUM_PERMISSION_SESSION_MISMATCH")
      return errorResponse(409, "NEXUM_PERMISSION_SESSION_MISMATCH", "权限请求不属于当前 Session", traceId)
    }
    if (error instanceof NexumPermissionError && error.code === "invalid_decision") {
      if (idempotency) await settleControlIdempotency(idempotency, "failed", undefined, "NEXUM_INVALID_REQUEST")
      return errorResponse(400, "NEXUM_INVALID_REQUEST", "无效的权限决策", traceId)
    }
    if (idempotency) await settleControlIdempotency(idempotency, "failed", undefined, "NEXUM_PERMISSION_REPLY_FAILED")
    return errorResponse(500, "NEXUM_PERMISSION_REPLY_FAILED", "权限审批失败", traceId)
  }
}

/**
 * 策略接口允许的 action 白名单。
 *
 * `*` 表示 action-agnostic 规则，只按 resource 匹配所有工具调用；其余只接受具体工具名，
 * 不接受 `s*` 这类部分通配，避免一条规则顺带放行意料之外的工具。
 */
const PERMISSION_POLICY_ACTIONS = [nexumAnyToolAction, "shell", "read", "write", "edit", "external_directory"] as const

/**
 * 返回全局默认策略和指定 Session 的覆盖策略。
 *
 * @param url - 携带可选 sessionID 查询参数的请求地址
 * @param sessionService - Session 查询服务
 * @param permissionBroker - 权限审批 Broker
 * @param traceId - 当前请求链路标识
 * @returns 策略规则列表或稳定错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-22
 */
async function listPermissionPolicy(
  url: URL,
  sessionService: NexumSessionService,
  permissionBroker: NexumPermissionBroker | undefined,
  traceId: string,
): Promise<Response> {
  if (!permissionBroker) return permissionUnavailable(traceId)
  const sessionID = url.searchParams.get("sessionID")?.trim() || undefined
  if (sessionID && !(await sessionService.get(sessionID))) {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  try {
    const rules = await permissionBroker.policy.list(sessionID ? { sessionID } : undefined)
    return jsonResponse({ data: { rules, defaultEffect: "ask", ...(sessionID ? { sessionID } : {}) } }, traceId)
  } catch (error) {
    return permissionPolicyErrorResponse(error, traceId)
  }
}

/**
 * 新建一条全局或 Session 覆盖权限策略。
 *
 * @param request - 包含 action、resource、effect 和可选 scope 的 JSON 请求
 * @param sessionService - Session 查询服务
 * @param permissionBroker - 权限审批 Broker
 * @param traceId - 当前请求链路标识
 * @returns 新建的策略规则或稳定错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-22
 */
async function createPermissionPolicyRule(
  request: Request,
  sessionService: NexumSessionService,
  permissionBroker: NexumPermissionBroker | undefined,
  traceId: string,
): Promise<Response> {
  if (!permissionBroker) return permissionUnavailable(traceId)
  const payload = await readJsonRequest(request)
  if (
    !isRecord(payload) ||
    typeof payload.action !== "string" ||
    typeof payload.resource !== "string" ||
    typeof payload.effect !== "string"
  ) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "action、resource 和 effect 必须是字符串", traceId)
  }
  if (!isPermissionPolicyAction(payload.action)) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", PERMISSION_POLICY_ACTION_HINT, traceId)
  }
  const scope = payload.scope ?? "global"
  if (scope !== "global" && scope !== "session") {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "scope 只支持 global 或 session", traceId)
  }
  const sessionID = scope === "session" && typeof payload.sessionID === "string" ? payload.sessionID.trim() : ""
  if (scope === "session") {
    if (!sessionID) {
      return errorResponse(400, "NEXUM_INVALID_REQUEST", "Session 作用域的策略必须提供 sessionID", traceId)
    }
    if (!(await sessionService.get(sessionID))) {
      return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
    }
  }

  try {
    const rule = await permissionBroker.policy.add({
      action: payload.action,
      resource: payload.resource,
      effect: payload.effect,
      scope,
      ...(scope === "session" ? { sessionID } : {}),
    })
    return jsonResponse({ data: rule }, traceId)
  } catch (error) {
    return permissionPolicyErrorResponse(error, traceId)
  }
}

/**
 * 修改已有策略的 action、resource 或 effect。
 *
 * @param request - 包含待修改字段的 JSON 请求
 * @param ruleID - 路径中的策略 ID
 * @param permissionBroker - 权限审批 Broker
 * @param traceId - 当前请求链路标识
 * @returns 修改后的策略规则或稳定错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-22
 */
async function updatePermissionPolicyRule(
  request: Request,
  ruleID: string,
  permissionBroker: NexumPermissionBroker | undefined,
  traceId: string,
): Promise<Response> {
  if (!permissionBroker) return permissionUnavailable(traceId)
  const payload = await readJsonRequest(request)
  if (!isRecord(payload)) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "请求体必须是 JSON 对象", traceId)
  }
  const action = payload.action
  const resource = payload.resource
  const effect = payload.effect
  if (action === undefined && resource === undefined && effect === undefined) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "至少需要提供 action、resource 或 effect", traceId)
  }
  if (action !== undefined && (typeof action !== "string" || !isPermissionPolicyAction(action))) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", PERMISSION_POLICY_ACTION_HINT, traceId)
  }
  if (resource !== undefined && typeof resource !== "string") {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "resource 必须是字符串", traceId)
  }
  if (effect !== undefined && typeof effect !== "string") {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "effect 必须是字符串", traceId)
  }

  try {
    const rule = await permissionBroker.policy.update(ruleID, {
      ...(typeof action === "string" ? { action } : {}),
      ...(typeof resource === "string" ? { resource } : {}),
      ...(typeof effect === "string" ? { effect } : {}),
    })
    return jsonResponse({ data: rule }, traceId)
  } catch (error) {
    return permissionPolicyErrorResponse(error, traceId)
  }
}

/**
 * 删除一条策略，删除后对应请求回落到下一层判定。
 *
 * @param ruleID - 路径中的策略 ID
 * @param permissionBroker - 权限审批 Broker
 * @param traceId - 当前请求链路标识
 * @returns 删除结果或稳定错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-22
 */
async function deletePermissionPolicyRule(
  ruleID: string,
  permissionBroker: NexumPermissionBroker | undefined,
  traceId: string,
): Promise<Response> {
  if (!permissionBroker) return permissionUnavailable(traceId)
  try {
    const rule = await permissionBroker.policy.remove(ruleID)
    return jsonResponse({ data: { id: rule.id, deleted: true } }, traceId)
  } catch (error) {
    return permissionPolicyErrorResponse(error, traceId)
  }
}

/** 策略 action 校验失败时返回的稳定文案。 */
const PERMISSION_POLICY_ACTION_HINT = "action 只支持 shell、read、write、edit、external_directory 或 *（匹配所有工具）"

/** 判断 action 是否是具体工具动作，或表示匹配所有工具的 `*`。 */
function isPermissionPolicyAction(value: string): boolean {
  return PERMISSION_POLICY_ACTIONS.some((action) => action === value)
}

/** 统一返回权限能力未配置的服务错误。 */
function permissionUnavailable(traceId: string): Response {
  return errorResponse(503, "NEXUM_PERMISSION_NOT_CONFIGURED", "Nexum Permission 尚未配置", traceId)
}

/**
 * 把策略存储错误映射为稳定 HTTP 错误码。
 *
 * @param error - 策略存储抛出的错误
 * @param traceId - 当前请求链路标识
 * @returns caller-safe 错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-22
 */
function permissionPolicyErrorResponse(error: unknown, traceId: string): Response {
  if (error instanceof NexumPermissionPolicyError) {
    if (error.code === "not_found") {
      return errorResponse(404, "NEXUM_PERMISSION_POLICY_NOT_FOUND", "权限策略不存在", traceId)
    }
    if (error.code === "duplicate_rule") {
      return errorResponse(409, "NEXUM_PERMISSION_POLICY_CONFLICT", "权限策略规则已存在", traceId)
    }
    if (error.code === "invalid_file") {
      return errorResponse(500, "NEXUM_PERMISSION_POLICY_UNAVAILABLE", "权限策略暂不可用", traceId)
    }
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "权限策略请求无效", traceId)
  }
  return errorResponse(500, "NEXUM_PERMISSION_POLICY_FAILED", "权限策略操作失败", traceId)
}

/** 返回指定 Session 的待回答 Question。 */
async function listQuestions(
  sessionID: string,
  sessionService: NexumSessionService,
  questionPort: NexumQuestionPort | undefined,
  traceId: string,
): Promise<Response> {
  if (!questionPort) {
    return errorResponse(503, "NEXUM_QUESTION_NOT_CONFIGURED", "Nexum Question 尚未配置", traceId)
  }
  if (!(await sessionService.get(sessionID))) {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  return jsonResponse({ data: await questionPort.list(sessionID) }, traceId)
}

/** 接收 Question 的结构化回答并唤醒阻塞的 Coding Loop。 */
async function replyQuestion(
  request: Request,
  sessionID: string,
  requestID: string,
  sessionService: NexumSessionService,
  questionPort: NexumQuestionPort | undefined,
  interactionStore: NexumInteractionStore | undefined,
  idempotencyStore: NexumIdempotencyStore | undefined,
  traceId: string,
): Promise<Response> {
  if (!questionPort) {
    return errorResponse(503, "NEXUM_QUESTION_NOT_CONFIGURED", "Nexum Question 尚未配置", traceId)
  }
  if (!(await sessionService.get(sessionID))) {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  const payload = await readJsonRequest(request)
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.answers) ||
    !payload.answers.every((answers) => Array.isArray(answers) && answers.every((answer) => typeof answer === "string"))
  ) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "answers 必须是二维字符串数组", traceId)
  }
  const idempotencyKey = parseIdempotencyKey(request, payload, traceId)
  if (idempotencyKey instanceof Response) return idempotencyKey
  const idempotency = await claimInteractionReplyIdempotency({
    idempotencyStore,
    sessionID,
    requestID,
    key: idempotencyKey ?? requestID,
    requestHash: requestHash({ kind: "question", sessionID, requestID, answers: payload.answers }),
  }, traceId)
  if (idempotency instanceof Response) return idempotency
  if (idempotency && "replayed" in idempotency) return replayControlIdempotency(idempotency.record, traceId)
  const recovery = await interactionRecoveryResponse(interactionStore, sessionID, requestID, traceId)
  if (recovery) {
    if (idempotency) await settleControlIdempotency(idempotency, "failed", undefined, "NEXUM_INTERACTION_RECOVERY_REQUIRED")
    return recovery
  }

  try {
    const result = await questionPort.reply(sessionID, requestID, payload.answers as string[][])
    if (!result.ok) {
      if (idempotency) await settleControlIdempotency(idempotency, "failed", undefined, "NEXUM_QUESTION_CANCELLED")
      return errorResponse(409, "NEXUM_QUESTION_CANCELLED", result.output, traceId)
    }
    const response = { status: "answered" as const }
    if (idempotency) await settleControlIdempotency(idempotency, "completed", response)
    return jsonResponse({ data: response }, traceId)
  } catch (error) {
    if (idempotency) {
      const code = error instanceof NexumQuestionError && error.code === "not_found"
        ? "NEXUM_QUESTION_NOT_FOUND"
        : error instanceof NexumQuestionError && error.code === "session_mismatch"
          ? "NEXUM_QUESTION_SESSION_MISMATCH"
          : error instanceof NexumQuestionError && error.code === "invalid_answers"
            ? "NEXUM_INVALID_REQUEST"
            : "NEXUM_QUESTION_FAILED"
      await settleControlIdempotency(idempotency, "failed", undefined, code)
    }
    return questionErrorResponse(error, traceId)
  }
}

/** 取消 pending Question，不生成伪造答案。 */
async function cancelQuestion(
  sessionID: string,
  requestID: string,
  sessionService: NexumSessionService,
  questionPort: NexumQuestionPort | undefined,
  traceId: string,
): Promise<Response> {
  if (!questionPort) {
    return errorResponse(503, "NEXUM_QUESTION_NOT_CONFIGURED", "Nexum Question 尚未配置", traceId)
  }
  if (!(await sessionService.get(sessionID))) {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  try {
    await questionPort.cancel(sessionID, requestID)
    return jsonResponse({ data: { status: "cancelled" } }, traceId)
  } catch (error) {
    return questionErrorResponse(error, traceId)
  }
}

async function interactionRecoveryResponse(
  interactionStore: NexumInteractionStore | undefined,
  sessionID: string,
  requestID: string,
  traceId: string,
): Promise<Response | undefined> {
  const record = await interactionStore?.get(requestID)
  if (!record) return undefined
  if (record.sessionID !== sessionID) return errorResponse(404, "NEXUM_INTERACTION_NOT_FOUND", "交互请求不存在", traceId)
  if (record.status === "recovery_required" || record.status === "orphaned") {
    return errorResponse(409, "NEXUM_INTERACTION_RECOVERY_REQUIRED", "Runtime 重启后该交互已无法恢复，请重新继续 Session", traceId)
  }
  return undefined
}

function questionErrorResponse(error: unknown, traceId: string): Response {
  if (error instanceof NexumQuestionError && error.code === "not_found") {
    return errorResponse(404, "NEXUM_QUESTION_NOT_FOUND", "Question 不存在", traceId)
  }
  if (error instanceof NexumQuestionError && error.code === "session_mismatch") {
    return errorResponse(409, "NEXUM_QUESTION_SESSION_MISMATCH", "Question 不属于当前 Session", traceId)
  }
  if (error instanceof NexumQuestionError && error.code === "invalid_answers") {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "Question 回答无效", traceId)
  }
  return errorResponse(500, "NEXUM_QUESTION_FAILED", "Question 操作失败", traceId)
}

/**
 * 处理 Nexum Session 创建请求。
 *
 * @param request - 标准 Web 请求
 * @param sessionService - Session 创建与状态服务
 * @param traceId - 当前请求链路标识
 * @returns Session 数据或 caller-safe 错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
async function createSessionRequest(
  request: Request,
  createSession: NexumDefaultRuntime["createSession"],
  modelSnapshotPort: NexumModelSnapshotPort | undefined,
  traceId: string,
): Promise<Response> {
  const payload = await readJsonRequest(request)
  if (
    !isRecord(payload) ||
    typeof payload.directory !== "string" ||
    payload.directory.trim() === "" ||
    (payload.name !== undefined && typeof payload.name !== "string") ||
    (payload.mode !== undefined && payload.mode !== "plan" && payload.mode !== "build") ||
    (payload.goalMode !== undefined && typeof payload.goalMode !== "boolean") ||
    (payload.sessionPrompt !== undefined && !isSessionPromptInput(payload.sessionPrompt)) ||
    (payload.extensionContext !== undefined && !isRecord(payload.extensionContext)) ||
    (payload.sessionSkills !== undefined && parseSessionSkillSources(payload.sessionSkills) === undefined)
  ) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "directory 必须是非空字符串，mode 必须是 plan 或 build，goalMode 必须是布尔值，sessionPrompt 必须是字符串或 null，extensionContext 必须是对象，sessionSkills 必须是有效数组且 path 必须是绝对路径", traceId)
  }

  try {
    const session = await createSession({
      directory: payload.directory,
      ...(payload.name !== undefined ? { name: payload.name } : {}),
      ...(payload.mode !== undefined ? { mode: payload.mode } : {}),
      ...(payload.goalMode !== undefined ? { goalMode: payload.goalMode } : {}),
      ...(payload.sessionPrompt !== undefined ? { sessionPrompt: payload.sessionPrompt } : {}),
      ...(payload.extensionContext !== undefined ? { extensionContext: payload.extensionContext } : {}),
      ...(payload.sessionSkills !== undefined ? { sessionSkills: parseSessionSkillSources(payload.sessionSkills)! } : {}),
      ...(modelSnapshotPort ? { modelSnapshot: await modelSnapshotPort.capture() } : {}),
    })
    return jsonResponse(
      {
        data: toPublicSession(session),
      },
      traceId,
    )
  } catch (error) {
    if (error instanceof NexumSessionError && error.code === "invalid_directory") {
      return errorResponse(400, "NEXUM_INVALID_DIRECTORY", "工作目录不存在或不可读写", traceId)
    }
    if (error instanceof NexumSessionError && error.code === "invalid_mode") {
      return errorResponse(400, "NEXUM_INVALID_REQUEST", "mode 必须是 plan 或 build", traceId)
    }
    if (error instanceof NexumSessionError && error.code === "invalid_prompt") {
      return errorResponse(400, "NEXUM_INVALID_REQUEST", "Session 提示词必须是字符串且不超过 32000 个字符", traceId)
    }
    return errorResponse(500, "NEXUM_SESSION_CREATE_FAILED", "Session 创建失败", traceId)
  }
}

function parseSessionSkillSources(value: unknown): readonly NexumSessionSkillSourceInput[] | undefined {
  if (!Array.isArray(value) || value.length > 64) return undefined
  const sources: Array<NexumSessionSkillSourceInput | undefined> = value.map((item): NexumSessionSkillSourceInput | undefined => {
    if (!isRecord(item)) return undefined
    const name = typeof item.name === "string" && item.name.trim() ? item.name.trim() : undefined
    const path = typeof item.path === "string" && item.path.trim() ? item.path.trim() : undefined
    if (!name) return undefined
    return path && isAbsolute(path) ? { name, path } : path ? undefined : { name }
  })
  if (!sources.every((source): source is NexumSessionSkillSourceInput => source !== undefined)) return undefined
  return new Set(sources.map((source) => source.name)).size === sources.length ? sources : undefined
}

/**
 * 更新 Nexum Session 的展示名称或会话提示词。
 *
 * @param request - 包含新名称的 JSON 请求
 * @param sessionID - 待更新的 Session ID
 * @param sessionService - Session 创建与状态服务
 * @param traceId - 当前请求链路标识
 * @returns 更新后的 Session 或 caller-safe 错误响应
 */
async function updateSession(
  request: Request,
  sessionID: string,
  sessionService: NexumSessionService,
  traceId: string,
): Promise<Response> {
  const payload = await readJsonRequest(request)
  if (
    !isRecord(payload) ||
    (payload.name === undefined && payload.sessionPrompt === undefined) ||
    (payload.name !== undefined && typeof payload.name !== "string") ||
    (payload.sessionPrompt !== undefined && !isSessionPromptInput(payload.sessionPrompt))
  ) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "至少需要提供 name 或 sessionPrompt，sessionPrompt 必须是字符串或 null", traceId)
  }

  try {
    const session = await sessionService.update(sessionID, {
      ...(payload.name !== undefined ? { name: payload.name } : {}),
      ...(payload.sessionPrompt !== undefined ? { sessionPrompt: payload.sessionPrompt } : {}),
    })
    return jsonResponse(
      {
        data: toPublicSession(session),
      },
      traceId,
    )
  } catch (error) {
    if (error instanceof NexumSessionError && error.code === "session_not_found") {
      return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
    }
    if (error instanceof NexumSessionError && error.code === "invalid_name") {
      return errorResponse(400, "NEXUM_INVALID_REQUEST", "Session 名称不能为空", traceId)
    }
    if (error instanceof NexumSessionError && error.code === "invalid_prompt") {
      return errorResponse(400, "NEXUM_INVALID_REQUEST", "Session 提示词必须是字符串且不超过 32000 个字符", traceId)
    }
    if (error instanceof NexumSessionError && error.code === "invalid_update") {
      return errorResponse(400, "NEXUM_INVALID_REQUEST", "至少需要更新名称或 Session 提示词", traceId)
    }
    return errorResponse(500, "NEXUM_SESSION_UPDATE_FAILED", "Session 更新失败", traceId)
  }
}

/** 更新 Session 的 Agent 模式；运行中的 Session 不允许切换。 */
async function updateSessionMode(
  request: Request,
  sessionID: string,
  sessionService: NexumSessionService,
  traceId: string,
): Promise<Response> {
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || (payload.mode !== "plan" && payload.mode !== "build")) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "mode 必须是 plan 或 build", traceId)
  }

  try {
    const session = await sessionService.setMode(sessionID, payload.mode)
    return jsonResponse({ data: toPublicSession(session) }, traceId)
  } catch (error) {
    if (error instanceof NexumSessionError && error.code === "session_not_found") {
      return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
    }
    if (error instanceof NexumSessionError && error.code === "session_busy") {
      return errorResponse(409, "NEXUM_SESSION_RUN_CONFLICT", "Session 当前正在运行，不能切换 Agent 模式", traceId)
    }
    if (error instanceof NexumSessionError && error.code === "invalid_mode") {
      return errorResponse(400, "NEXUM_INVALID_REQUEST", "mode 必须是 plan 或 build", traceId)
    }
    return errorResponse(500, "NEXUM_SESSION_MODE_UPDATE_FAILED", "Session Agent 模式更新失败", traceId)
  }
}

/**
 * 更新 Session 的目标模式；目标模式切换不改变 Session 生命周期。
 *
 * @param request 包含 enabled 布尔值的 JSON 请求。
 * @param sessionID 要更新的 Session 标识。
 * @param sessionService 提供串行化持久化能力的 Session 服务。
 * @param permissionBroker 用于结算已有 pending Permission 的 Broker。
 * @param questionPort 用于结算已有 pending Question 的端口。
 * @param traceId 当前请求的追踪标识。
 * @returns 成功时返回更新后的公开 Session，失败时返回稳定错误响应。
 */
async function updateSessionGoalMode(
  request: Request,
  sessionID: string,
  sessionService: NexumSessionService,
  permissionBroker: NexumPermissionBroker | undefined,
  questionPort: NexumQuestionPort | undefined,
  traceId: string,
): Promise<Response> {
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || typeof payload.enabled !== "boolean") {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "enabled 必须是布尔值", traceId)
  }

  try {
    const session = await sessionService.setGoalMode(sessionID, payload.enabled)
    if (payload.enabled) {
      await Promise.all([
        permissionBroker?.activateGoalMode?.(sessionID),
        questionPort?.activateGoalMode?.(sessionID),
      ])
    }
    return jsonResponse({ data: toPublicSession(session) }, traceId)
  } catch (error) {
    if (error instanceof NexumSessionError && error.code === "session_not_found") {
      return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
    }
    return errorResponse(500, "NEXUM_SESSION_GOAL_MODE_UPDATE_FAILED", "Session 目标模式更新失败", traceId)
  }
}

/** 更新 Session 固定模型，并发布不含凭据的审计事件。 */
async function updateSessionModel(
  request: Request,
  sessionID: string,
  sessionService: NexumSessionService,
  modelSnapshotPort: NexumModelSnapshotPort | undefined,
  modelPools: NexumApplicationModelCatalog | undefined,
  eventHub: NexumEventHub,
  traceId: string,
): Promise<Response> {
  if ((!modelSnapshotPort && !modelPools) || !sessionService.setModelSnapshot) {
    return errorResponse(503, "NEXUM_MODEL_SNAPSHOT_UNAVAILABLE", "Session 模型快照能力尚未配置", traceId)
  }
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || typeof payload.modelID !== "string" || !payload.modelID.trim()) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "modelID 必须是非空字符串", traceId)
  }
  try {
    const current = await sessionService.get(sessionID)
    if (!current) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
    const snapshot = await captureRoleSnapshot("llm", payload.modelID, modelSnapshotPort, modelPools)
    if (!snapshot) return errorResponse(503, "NEXUM_MODEL_SNAPSHOT_UNAVAILABLE", "请求的模型配置不可用", traceId)
    const session = await sessionService.setModelSnapshot(sessionID, snapshot)
    const sequence = eventHub.nextSequence ? await eventHub.nextSequence(sessionID) : eventHub.lastSequence(sessionID) + 1
    await eventHub.publish({
      eventID: randomUUID(),
      type: "session.model.changed",
      sessionID,
      sequence,
      occurredAt: new Date().toISOString(),
      data: {
        previous: current.modelBindings ?? (current.modelSnapshot ? { llm: current.modelSnapshot } : { llm: snapshot }),
        current: session.modelBindings ?? { llm: snapshot },
        changedRoles: ["llm"],
        previousModelID: current.modelSnapshot?.modelID,
        modelID: snapshot.modelID,
        configDigest: snapshot.configDigest,
      },
    })
    return jsonResponse({ data: toPublicSession(session) }, traceId)
  } catch (error) {
    if (error instanceof NexumSessionError && error.code === "session_not_found") {
      return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
    }
    if (error instanceof NexumSessionError && error.code === "session_busy") {
      return errorResponse(409, "NEXUM_SESSION_RUN_CONFLICT", "Session 当前正在运行，不能切换模型", traceId)
    }
    return errorResponse(503, "NEXUM_MODEL_SNAPSHOT_UNAVAILABLE", "请求的模型配置不可用", traceId)
  }
}

/** 局部更新 Session 的 LLM/多模态模型绑定，并保持一次完整版本提交。 */
async function updateSessionModels(
  request: Request,
  sessionID: string,
  sessionService: NexumSessionService,
  modelSnapshotPort: NexumModelSnapshotPort | undefined,
  modelPools: NexumApplicationModelCatalog | undefined,
  eventHub: NexumEventHub,
  traceId: string,
): Promise<Response> {
  if (!sessionService.updateModelBindings) return errorResponse(503, "NEXUM_MODEL_SNAPSHOT_UNAVAILABLE", "Session 模型绑定能力尚未配置", traceId)
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || !hasModelUpdate(payload)) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "至少需要提供 llm 或 multimodal 模型选择", traceId)
  }
  if (
    (payload.llm !== undefined && (typeof payload.llm !== "string" || !payload.llm.trim()))
    || (payload.multimodal !== undefined && payload.multimodal !== null && (typeof payload.multimodal !== "string" || !payload.multimodal.trim()))
  ) {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "llm 和 multimodal 必须是模型 ID，multimodal 也可以为 null", traceId)
  }
  try {
    const current = await sessionService.get(sessionID)
    if (!current) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
    const llmID = typeof payload.llm === "string" ? payload.llm : undefined
    const multimodalID = typeof payload.multimodal === "string" ? payload.multimodal : undefined
    const llm = llmID === undefined ? undefined : await captureRoleSnapshot("llm", llmID, modelSnapshotPort, modelPools)
    const multimodal = multimodalID === undefined ? undefined : await captureRoleSnapshot("multimodal", multimodalID, modelSnapshotPort, modelPools)
    if (payload.llm !== undefined && !llm) return errorResponse(503, "NEXUM_MODEL_SNAPSHOT_UNAVAILABLE", "请求的 LLM 模型不可用", traceId)
    if (payload.multimodal !== undefined && payload.multimodal !== null && !multimodal) {
      return errorResponse(503, "NEXUM_MODEL_SNAPSHOT_UNAVAILABLE", "请求的多模态模型不可用", traceId)
    }
    const session = await sessionService.updateModelBindings(sessionID, {
      ...(llm ? { llm } : {}),
      ...(payload.multimodal !== undefined ? { multimodal: multimodal ?? null } : {}),
    })
    const previous = current.modelBindings ?? (current.modelSnapshot ? { llm: current.modelSnapshot } : undefined)
    const currentBindings = session.modelBindings ?? (session.modelSnapshot ? { llm: session.modelSnapshot } : undefined)
    if (!previous || !currentBindings) return errorResponse(500, "NEXUM_SESSION_MODEL_UPDATE_FAILED", "Session 模型绑定更新失败", traceId)
    const changedRoles = [
      ...(previous.llm.modelID !== currentBindings.llm.modelID ? ["llm" as const] : []),
      ...(previous.multimodal?.modelID !== currentBindings.multimodal?.modelID ? ["multimodal" as const] : []),
    ]
    const sequence = eventHub.nextSequence ? await eventHub.nextSequence(sessionID) : eventHub.lastSequence(sessionID) + 1
    await eventHub.publish({
      eventID: randomUUID(),
      type: "session.model.changed",
      sessionID,
      sequence,
      occurredAt: new Date().toISOString(),
      data: {
        previous,
        current: currentBindings,
        changedRoles,
        previousModelID: previous.llm.modelID,
        modelID: currentBindings.llm.modelID,
      },
    })
    return jsonResponse({ data: toPublicSession(session) }, traceId)
  } catch (error) {
    if (error instanceof NexumSessionError && error.code === "session_not_found") {
      return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
    }
    if (error instanceof NexumSessionError && error.code === "session_busy") {
      return errorResponse(409, "NEXUM_SESSION_RUN_CONFLICT", "Session 当前正在运行，不能切换模型", traceId)
    }
    if (error instanceof NexumSessionError && error.code === "invalid_update") {
      return errorResponse(400, "NEXUM_INVALID_REQUEST", "Session 必须保留一个 LLM 模型", traceId)
    }
    return errorResponse(503, "NEXUM_MODEL_SNAPSHOT_UNAVAILABLE", "请求的模型配置不可用", traceId)
  }
}

function hasModelUpdate(payload: Record<string, unknown>): boolean {
  return payload.llm !== undefined || payload.multimodal !== undefined
}

async function captureRoleSnapshot(
  role: "llm" | "multimodal",
  modelID: string,
  modelSnapshotPort: NexumModelSnapshotPort | undefined,
  modelPools: NexumApplicationModelCatalog | undefined,
) {
  const snapshot = modelPools
    ? (() => {
        const model = modelPools[role].find((candidate) => candidate.modelID === modelID)
        return model ? createNexumApplicationModelSnapshot(model) : undefined
      })()
    : await modelSnapshotPort?.capture(modelID)
  if (!snapshot) return undefined
  if (role === "llm" && (!snapshot.capabilities.includes("text") || !snapshot.outputModalities?.includes("text"))) return undefined
  if (role === "multimodal" && (!snapshot.capabilities.includes("vision") || !snapshot.inputModalities?.includes("image"))) return undefined
  return snapshot
}

/** Session Fork 处理所需的运行时依赖。 */
type NexumSessionForkRequest = {
  readonly request: Request
  readonly sessionID: string
  readonly sessionService: NexumSessionService
  readonly messageStore: MessageStore
  readonly sessionSkillRuntime?: NexumSessionSkillRuntime
  readonly sessionToolRuntime?: NexumSessionToolRuntime
  readonly idempotencyStore?: NexumIdempotencyStore
  readonly traceId: string
  readonly requestId?: string
  readonly logger?: NexumLogger
}

/**
 * 从已有 Session 创建独立的 Fork，并复制 canonical 消息历史。
 *
 * @param input - Fork 请求和运行时依赖
 * @returns 新 Session 快照或稳定错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-12-02
 */
async function forkSession(input: NexumSessionForkRequest): Promise<Response> {
  const payload = await readJsonRequest(input.request)
  let name: string | undefined
  let forked: SessionRecord | undefined
  let idempotency: ForkIdempotency | undefined
  try {
    name = readForkName(payload)
    const source = await input.sessionService.get(input.sessionID)
    if (!source) return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", input.traceId)
    const body = isRecord(payload) ? payload : {}
    const idempotencyKey = parseIdempotencyKey(input.request, body, input.traceId)
    if (idempotencyKey instanceof Response) return idempotencyKey
    if (idempotencyKey) {
      const claimed = await claimForkIdempotency({
        idempotencyStore: input.idempotencyStore,
        sessionID: source.sessionID,
        key: idempotencyKey,
        requestHash: requestHash({ operation: "fork", sessionID: source.sessionID, name: name ?? null }),
      }, input.traceId)
      if (claimed instanceof Response) return claimed
      if ("replayed" in claimed) {
        const targetSession = claimed.record.targetSessionID
          ? await input.sessionService.get(claimed.record.targetSessionID)
          : undefined
        if (targetSession) return jsonResponse({ data: { ...toPublicSession(targetSession), idempotent: true } }, input.traceId)
        if (claimed.record.status !== "pending" && claimed.record.response) {
          return jsonResponse({ data: { ...claimed.record.response, idempotent: true } }, input.traceId)
        }
        const settled = await waitForForkIdempotency(claimed.record, input.idempotencyStore!)
        if (settled instanceof Response) return settled
        if (settled) return replayForkIdempotency(settled, input.traceId)
        return errorResponse(409, "NEXUM_IDEMPOTENCY_IN_PROGRESS", "Fork 正在处理中，请稍后重试", input.traceId)
      }
      idempotency = claimed
    }
    const history = await input.messageStore.load(source.sessionID)
    forked = await input.sessionService.create({
      ...(idempotency ? { sessionID: idempotency.targetSessionID } : {}),
      directory: source.directory,
      name: name ?? `${source.name} (Fork)`,
      ...(source.mode ? { mode: source.mode } : {}),
      ...(source.sessionPrompt ? { sessionPrompt: source.sessionPrompt } : {}),
      ...(source.promptProfile ? { promptProfile: source.promptProfile } : {}),
      ...(source.extensionContext ? { extensionContext: source.extensionContext } : {}),
    })
    await input.messageStore.save(forked.sessionID, history)
    await input.sessionSkillRuntime?.fork(source.sessionID, forked.sessionID)
    await input.sessionToolRuntime?.fork(source.sessionID, forked.sessionID)
    const response = toPublicSession(forked)
    if (idempotency) {
      await settleForkIdempotency(idempotency, "completed", response)
      return jsonResponse({ data: response }, input.traceId)
    }
    return jsonResponse({ data: response }, input.traceId)
  } catch (error) {
    await cleanupForkSession(forked, input.messageStore, input.sessionService, input.logger, input.request, input.requestId, input.traceId)
    if (!(error instanceof NexumSessionError)) {
      logRequestFailure(input.logger, input.request, input.requestId ?? requestIdFrom(input.request.headers.get(REQUEST_ID_HEADER)), input.traceId, error)
    }
    if (idempotency) await settleForkIdempotency(idempotency, "failed", undefined, forkErrorCode(error))
    return forkSessionError(error, input.traceId)
  }
}

type ForkIdempotency = {
  readonly idempotencyStore: NexumIdempotencyStore
  readonly sessionID: string
  readonly key: string
  readonly requestHash: string
  readonly targetSessionID: string
}

async function claimForkIdempotency(
  input: {
    readonly idempotencyStore: NexumIdempotencyStore | undefined
    readonly sessionID: string
    readonly key: string
    readonly requestHash: string
  },
  traceId: string,
): Promise<ForkIdempotency | { readonly replayed: true; readonly record: NexumIdempotencyRecord } | Response> {
  if (!input.idempotencyStore) return errorResponse(503, "NEXUM_IDEMPOTENCY_NOT_CONFIGURED", "Fork 幂等能力尚未配置", traceId)
  const targetSessionID = randomUUID()
  const claim = await input.idempotencyStore.claim({
    operation: "fork",
    scope: `session:${input.sessionID}`,
    key: input.key,
    requestHash: input.requestHash,
    targetSessionID,
  })
  if ("conflict" in claim && claim.conflict) return errorResponse(409, "NEXUM_IDEMPOTENCY_CONFLICT", "幂等键已被不同 Fork 使用", traceId)
  if (!claim.created) return { replayed: true, record: claim.record }
  return { idempotencyStore: input.idempotencyStore, sessionID: input.sessionID, key: input.key, requestHash: input.requestHash, targetSessionID }
}

async function settleForkIdempotency(
  input: ForkIdempotency,
  status: "completed" | "failed",
  response?: Record<string, unknown>,
  errorCode?: string,
): Promise<void> {
  await input.idempotencyStore.settle({
    operation: "fork",
    scope: `session:${input.sessionID}`,
    key: input.key,
    requestHash: input.requestHash,
    targetSessionID: input.targetSessionID,
    status,
    ...(response ? { response } : {}),
    ...(errorCode ? { errorCode } : {}),
  }).catch(() => undefined)
}

async function waitForForkIdempotency(
  record: NexumIdempotencyRecord,
  store: NexumIdempotencyStore,
): Promise<NexumIdempotencyRecord | Response | undefined> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5))
    const current = await store.get({ operation: "fork", scope: record.scope, key: record.key })
    if (!current || current.status === "pending" || current.status === "accepted") continue
    return current
  }
  return undefined
}

function replayForkIdempotency(record: NexumIdempotencyRecord, traceId: string): Response {
  if (record.status === "failed") return errorResponse(500, record.errorCode ?? "NEXUM_SESSION_FORK_FAILED", "Session Fork 失败", traceId)
  if (record.response) return jsonResponse({ data: { ...record.response, idempotent: true } }, traceId)
  return errorResponse(409, "NEXUM_IDEMPOTENCY_IN_PROGRESS", "Fork 正在处理中，请稍后重试", traceId)
}

function forkErrorCode(error: unknown): string {
  if (error instanceof NexumSessionError && error.code === "session_not_found") return "NEXUM_SESSION_NOT_FOUND"
  if (error instanceof NexumSessionError && error.code === "invalid_directory") return "NEXUM_INVALID_DIRECTORY"
  return "NEXUM_SESSION_FORK_FAILED"
}

/**
 * 解析 Fork 请求中的可选名称。
 *
 * @param payload - 请求 JSON
 * @returns 自定义名称或未提供名称
 * @throws 名称类型非法或为空时抛出 Session 领域错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-02
 */
function readForkName(payload: unknown): string | undefined {
  if (payload === undefined) return undefined
  if (!isRecord(payload)) throw new NexumSessionError("invalid_name", "Fork 请求体必须是对象")
  if (payload.name === undefined) return undefined
  if (typeof payload.name !== "string" || !payload.name.trim()) {
    throw new NexumSessionError("invalid_name", "Session 名称不能为空")
  }
  return payload.name.trim()
}

/** 清理 Fork 失败后已经创建的目标 Session。 */
async function cleanupForkSession(
  forked: SessionRecord | undefined,
  messageStore: MessageStore,
  sessionService: NexumSessionService,
  logger: NexumLogger | undefined,
  request: Request,
  requestId: string | undefined,
  traceId: string,
): Promise<void> {
  if (!forked) return
  const cleanupResults = await Promise.allSettled([
    messageStore.delete(forked.sessionID),
    sessionService.delete(forked.sessionID),
  ])
  for (const result of cleanupResults) {
    if (result.status === "rejected") {
      logRequestFailure(logger, request, requestId ?? requestIdFrom(request.headers.get(REQUEST_ID_HEADER)), traceId, result.reason)
    }
  }
}

/** 将 Fork 异常转换为 caller-safe 的公共响应。 */
function forkSessionError(error: unknown, traceId: string): Response {
  if (error instanceof NexumSessionError && error.code === "session_not_found") {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  if (error instanceof NexumSessionError && error.code === "invalid_name") {
    return errorResponse(400, "NEXUM_INVALID_REQUEST", "Session 名称不能为空", traceId)
  }
  if (error instanceof NexumSessionError && error.code === "invalid_directory") {
    return errorResponse(400, "NEXUM_INVALID_DIRECTORY", "工作目录不存在或不可读写", traceId)
  }
  return errorResponse(500, "NEXUM_SESSION_FORK_FAILED", "Session Fork 失败", traceId)
}

/** Session 删除处理所需的运行时依赖。 */
type NexumSessionDeleteInput = {
  readonly sessionID: string
  readonly messageStore: MessageStore
  readonly interactionStore?: NexumInteractionStore
  readonly eventHub: NexumEventHub
  readonly sessionService: NexumSessionService
  readonly sessionSkillBindingStore?: NexumSessionSkillBindingStore
}

/**
 * 按固定顺序删除 Session 的历史、交互、事件和目录索引记录。
 *
 * @param input - Session 标识与删除依赖
 * @param traceId - 当前请求链路标识
 * @returns 删除结果或 caller-safe 错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-23
 */
async function deleteSession(
  request: Request,
  input: NexumSessionDeleteInput,
  traceId: string,
  requestId?: string,
  logger?: NexumLogger,
): Promise<Response> {
  try {
    await input.sessionService.delete(input.sessionID, async () => {
      await input.messageStore.delete(input.sessionID)
      await input.interactionStore?.deleteSession(input.sessionID)
      await input.eventHub.delete(input.sessionID)
      await input.sessionSkillBindingStore?.delete(input.sessionID)
    })
    return jsonResponse({ data: { id: input.sessionID, deleted: true } }, traceId)
  } catch (error) {
    if (!(error instanceof NexumSessionError)) logRequestFailure(logger, request, requestId ?? requestIdFrom(request.headers.get(REQUEST_ID_HEADER)), traceId, error)
    return deleteSessionError(error, traceId)
  }
}

/** 将 Session 删除异常转换为稳定的公共错误响应。 */
function deleteSessionError(error: unknown, traceId: string): Response {
  if (error instanceof NexumSessionError && error.code === "session_not_found") {
    return errorResponse(404, "NEXUM_SESSION_NOT_FOUND", "Session 不存在", traceId)
  }
  if (error instanceof NexumSessionError && error.code === "session_busy") {
    return errorResponse(409, "NEXUM_SESSION_RUN_CONFLICT", "Session 当前正在运行，请先等待本轮完成后再删除", traceId)
  }
  return errorResponse(500, "NEXUM_SESSION_DELETE_FAILED", "Session 删除失败", traceId)
}

/** 返回当前模型配置的安全视图。 */
function publicModelConfig(config: NexumModelConfig | undefined) {
  if (!config) return null
  return {
    adapterID: safeCatalogText(config.adapterID, "default"),
    presetID: safeCatalogText(config.presetID, "default"),
    protocol: safeCatalogText(config.protocol, "unknown-protocol"),
    modelType: isModelType(config.modelType) ? config.modelType : "text-generation" as const,
    inputModalities: config.inputModalities.filter(isModelInputModality),
    outputModalities: config.outputModalities.filter(isModelOutputModality),
    capabilities: config.capabilities.filter(isModelCapability),
    baseUrl: safeCatalogText(config.baseUrl, ""),
    model: safeCatalogText(config.model, "unknown-model"),
    ...(config.contextWindow !== undefined ? { contextWindow: config.contextWindow } : {}),
    ...(config.maxOutputTokens !== undefined ? { maxOutputTokens: config.maxOutputTokens } : {}),
    credentialConfigured: config.credentialConfigured === true,
    ...(typeof config.credentialRef === "string" ? { credentialRef: safeCatalogText(config.credentialRef, "") } : {}),
  }
}

/** 返回注册表模型的安全视图；未知字段和凭据值永远不会进入 HTTP 响应。 */
function publicModelDefinition(definition: NexumModelDefinition) {
  return {
    id: safeCatalogText(definition.id, "unknown-model"),
    adapterID: safeCatalogText(definition.adapterID, "default"),
    presetID: safeCatalogText(definition.presetID, "default"),
    kind: definition.kind === "multimodal" ? "multimodal" as const : "llm" as const,
    modelType: isModelType(definition.modelType) ? definition.modelType : "text-generation" as const,
    inputModalities: definition.inputModalities.filter(isModelInputModality),
    outputModalities: definition.outputModalities.filter(isModelOutputModality),
    capabilities: definition.capabilities.filter(isModelCapability),
    protocol: safeCatalogText(definition.protocol, "unknown-protocol"),
    baseUrl: safeCatalogText(definition.baseUrl, ""),
    model: safeCatalogText(definition.model, "unknown-model"),
    ...(definition.contextWindow !== undefined ? { contextWindow: definition.contextWindow } : {}),
    ...(definition.maxOutputTokens !== undefined ? { maxOutputTokens: definition.maxOutputTokens } : {}),
    credentialConfigured: definition.credentialConfigured === true,
    ...(typeof definition.credentialRef === "string" ? { credentialRef: safeCatalogText(definition.credentialRef, "") } : {}),
  }
}

async function getModelConfig(modelConfigStore: NexumModelConfigStore | undefined, traceId: string): Promise<Response> {
  if (!modelConfigStore) {
    return errorResponse(503, "NEXUM_MODEL_CONFIG_NOT_CONFIGURED", "Nexum Model Config 尚未配置", traceId)
  }
  return jsonResponse({ data: publicModelConfig(await modelConfigStore.get()) }, traceId)
}

/** 返回注册表中的多模型安全配置。 */
async function listModelDefinitions(modelConfigStore: NexumModelConfigStore | undefined, traceId: string): Promise<Response> {
  if (!modelConfigStore) {
    return errorResponse(503, "NEXUM_MODEL_CONFIG_NOT_CONFIGURED", "Nexum Model Config 尚未配置", traceId)
  }
  return jsonResponse({ data: { models: (await modelConfigStore.list()).map(publicModelDefinition) } }, traceId)
}

/** 新增或更新一个模型注册表条目。 */
async function upsertModelDefinition(
  request: Request,
  modelConfigStore: NexumModelConfigStore | undefined,
  traceId: string,
): Promise<Response> {
  if (!modelConfigStore) {
    return errorResponse(503, "NEXUM_MODEL_CONFIG_NOT_CONFIGURED", "Nexum Model Config 尚未配置", traceId)
  }
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || typeof payload.id !== "string" || typeof payload.kind !== "string" || !Array.isArray(payload.capabilities)) {
    return errorResponse(400, "NEXUM_INVALID_MODEL_CONFIG", "模型注册表字段无效", traceId)
  }
  if (payload.kind !== "llm" && payload.kind !== "multimodal") {
    return errorResponse(400, "NEXUM_INVALID_MODEL_CONFIG", "模型类型必须是 llm 或 multimodal", traceId)
  }
  if (!payload.capabilities.every(isModelCapability)) {
    return errorResponse(400, "NEXUM_INVALID_MODEL_CONFIG", "模型能力字段无效", traceId)
  }
  if (
    typeof payload.baseUrl !== "string" ||
    typeof payload.model !== "string" ||
    (payload.adapterID !== undefined && typeof payload.adapterID !== "string") ||
    (payload.presetID !== undefined && typeof payload.presetID !== "string") ||
    (payload.modelType !== undefined && !isModelType(payload.modelType)) ||
    (payload.inputModalities !== undefined && !isModelModalities(payload.inputModalities)) ||
    (payload.outputModalities !== undefined && !isModelModalities(payload.outputModalities)) ||
    (payload.protocol !== undefined && typeof payload.protocol !== "string") ||
    (payload.contextWindow !== undefined && typeof payload.contextWindow !== "number") ||
    (payload.maxOutputTokens !== undefined && typeof payload.maxOutputTokens !== "number") ||
    (payload.credential !== undefined && typeof payload.credential !== "string") ||
    (payload.credentialRef !== undefined && typeof payload.credentialRef !== "string")
  ) {
    return errorResponse(400, "NEXUM_INVALID_MODEL_CONFIG", "模型注册表字段无效", traceId)
  }
  const capacityIssue = validateNexumModelCapacity({
    contextWindow: payload.contextWindow as number | undefined,
    maxOutputTokens: payload.maxOutputTokens as number | undefined,
  }, (payload.adapterID === undefined && payload.presetID === undefined) || (payload.adapterID === NEXUM_DEFAULT_MODEL_ADAPTER_ID && payload.presetID === NEXUM_DEFAULT_MODEL_PRESET_ID))
  if (capacityIssue) return errorResponse(400, "NEXUM_INVALID_MODEL_CAPACITY", modelCapacityErrorMessage(capacityIssue), traceId)
  try {
    return jsonResponse({
      data: publicModelDefinition(await modelConfigStore.upsert({
        id: payload.id,
        ...(payload.adapterID !== undefined ? { adapterID: payload.adapterID } : {}),
        ...(payload.presetID !== undefined ? { presetID: payload.presetID } : {}),
        kind: payload.kind,
        ...(payload.modelType !== undefined ? { modelType: payload.modelType } : {}),
        ...(payload.inputModalities !== undefined ? { inputModalities: payload.inputModalities } : {}),
        ...(payload.outputModalities !== undefined ? { outputModalities: payload.outputModalities } : {}),
        capabilities: payload.capabilities,
        ...(payload.protocol !== undefined ? { protocol: payload.protocol } : {}),
        baseUrl: payload.baseUrl,
        model: payload.model,
        ...(payload.contextWindow !== undefined ? { contextWindow: payload.contextWindow as number } : {}),
        ...(payload.maxOutputTokens !== undefined ? { maxOutputTokens: payload.maxOutputTokens as number } : {}),
        ...(payload.credential !== undefined ? { credential: payload.credential } : {}),
        ...(payload.credentialRef !== undefined ? { credentialRef: payload.credentialRef } : {}),
      })),
    }, traceId)
  } catch (error) {
    return modelConfigErrorResponse(error, traceId)
  }
}

/** 切换默认任务模型。 */
async function setDefaultModel(
  modelID: string,
  modelConfigStore: NexumModelConfigStore | undefined,
  traceId: string,
): Promise<Response> {
  if (!modelConfigStore) {
    return errorResponse(503, "NEXUM_MODEL_CONFIG_NOT_CONFIGURED", "Nexum Model Config 尚未配置", traceId)
  }
  try {
    return jsonResponse({ data: publicModelDefinition(await modelConfigStore.setDefault(modelID)) }, traceId)
  } catch (error) {
    return modelConfigErrorResponse(error, traceId)
  }
}

function modelConfigErrorResponse(error: unknown, traceId: string): Response {
  if (error instanceof NexumModelConfigError) {
    const messages: Record<string, string> = {
      invalid_id: "模型 ID 无效",
      invalid_kind: "模型类型无效",
      invalid_model_type: "模型生成类型无效",
      invalid_modalities: "模型输入输出模态无效",
      invalid_capabilities: "模型能力无效",
      invalid_url: "模型 Base URL 无效",
      invalid_model: "模型名称无效",
      invalid_credential: "模型凭据无效",
      model_not_found: "模型配置不存在",
    }
    return errorResponse(
      error.code === "model_not_found" ? 404 : 400,
      error.code === "model_not_found" ? "NEXUM_MODEL_NOT_FOUND" : "NEXUM_INVALID_MODEL_CONFIG",
      messages[error.code] ?? "模型配置无效",
      traceId,
    )
  }
  return errorResponse(500, "NEXUM_MODEL_CONFIG_UPDATE_FAILED", "模型配置保存失败", traceId)
}

function isModelCapability(value: unknown): value is NexumModelCapability {
  return value === "text" || value === "reasoning" || value === "tool_calling" || value === "vision" || value === "streaming"
}

function isModelType(value: unknown): value is NexumModelType {
  return value === "text-generation" || value === "multimodal-generation"
}

function isModelInputModality(value: unknown): value is NexumModelInputModality {
  return value === "text" || value === "image" || value === "audio" || value === "file"
}

function isModelOutputModality(value: unknown): value is NexumModelOutputModality {
  return isModelInputModality(value)
}

function isModelModalities(value: unknown): value is readonly NexumModelInputModality[] {
  return Array.isArray(value) && value.every(isModelInputModality)
}

/** 返回只含白名单字段的 Provider/model 目录；适配器失败不影响模型 Prompt。 */
async function getProviderCatalog(providerCatalog: NexumProviderCatalogPort | undefined, modelPools: NexumApplicationModelCatalog | undefined, traceId: string): Promise<Response> {
  if (!providerCatalog) {
    return jsonResponse({ data: unavailableProviderCatalog(modelPools) }, traceId)
  }
  try {
    const catalog = await providerCatalog.list()
    return jsonResponse({ data: publicProviderCatalog(catalog, modelPools) }, traceId)
  } catch {
    return jsonResponse({ data: unavailableProviderCatalog(modelPools) }, traceId)
  }
}

function publicProviderCatalog(catalog: Awaited<ReturnType<NexumProviderCatalogPort["list"]>>, modelPools?: NexumApplicationModelCatalog) {
  const capabilities = new Set(["text", "reasoning", "tool_calling", "vision", "streaming"])
  return {
    providers: catalog.providers.map((provider) => ({
      providerID: safeCatalogText(provider.providerID, "unknown-provider"),
      displayName: safeCatalogText(provider.displayName, "Unknown provider"),
      status: provider.status === "unavailable" ? "unavailable" as const : "available" as const,
      models: provider.models.map((model) => ({
        providerID: safeCatalogText(model.providerID, "unknown-provider"),
        adapterID: safeCatalogText(model.adapterID ?? "default", "default"),
        presetID: safeCatalogText(model.presetID ?? "default", "default"),
        protocol: safeCatalogText(model.protocol, "unknown-protocol"),
        modelID: safeCatalogText(model.modelID, "unknown-model"),
        ...(model.displayName ? { displayName: safeCatalogText(model.displayName, "Unknown model") } : {}),
        ...(model.presetSource === "built-in" || model.presetSource === "user-defined" || model.presetSource === "overridden"
          ? { presetSource: model.presetSource }
          : {}),
        ...(model.kind === "llm" || model.kind === "multimodal" ? { kind: model.kind } : {}),
        modelType: isModelType(model.modelType) ? model.modelType : model.kind === "multimodal" ? "multimodal-generation" as const : "text-generation" as const,
        inputModalities: (model.inputModalities ?? (model.kind === "multimodal" ? ["text", "image"] : ["text"])).filter(isModelInputModality),
        outputModalities: (model.outputModalities ?? ["text"]).filter(isModelOutputModality),
        capabilities: model.capabilities.filter((capability) => capabilities.has(capability)),
        ...(boundedCatalogNumber(model.contextWindow) !== undefined
          ? { contextWindow: boundedCatalogNumber(model.contextWindow) }
          : {}),
        ...(boundedCatalogNumber(model.maxOutputTokens) !== undefined
          ? { maxOutputTokens: boundedCatalogNumber(model.maxOutputTokens) }
          : {}),
        ...(model.pricing ? { pricing: publicModelPricing(model.pricing) } : {}),
      })),
      ...(provider.errorCode === "unavailable" ? { errorCode: "unavailable" as const } : {}),
    })),
    generatedAt: typeof catalog.generatedAt === "string" ? catalog.generatedAt.slice(0, 64) : new Date().toISOString(),
    ...(modelPools ? { modelPools: publicModelPools(modelPools) } : {}),
  }
}

function publicModelPools(modelPools: NexumApplicationModelCatalog) {
  const roles = new Map<string, Set<"llm" | "multimodal">>()
  for (const role of ["llm", "multimodal"] as const) {
    for (const model of modelPools[role]) {
      const current = roles.get(model.modelID) ?? new Set<"llm" | "multimodal">()
      current.add(role)
      roles.set(model.modelID, current)
    }
  }
  const toDefinition = (definition: NexumModelDefinition) => ({
    ...publicModelDefinition(definition),
    roles: [...(roles.get(definition.id) ?? [])],
  })
  return {
    llm: modelPools.llm.map((model) => toDefinition(model.definition)),
    multimodal: modelPools.multimodal.map((model) => toDefinition(model.definition)),
  }
}

function publicModelPricing(pricing: NonNullable<Awaited<ReturnType<NexumProviderCatalogPort["list"]>>["providers"][number]["models"][number]["pricing"]>) {
  return {
    ...(boundedCatalogNumber(pricing.inputPerMillionTokens) !== undefined
      ? { inputPerMillionTokens: boundedCatalogNumber(pricing.inputPerMillionTokens) }
      : {}),
    ...(boundedCatalogNumber(pricing.outputPerMillionTokens) !== undefined
      ? { outputPerMillionTokens: boundedCatalogNumber(pricing.outputPerMillionTokens) }
      : {}),
    ...(typeof pricing.currency === "string" && /^[A-Za-z]{3}$/.test(pricing.currency)
      ? { currency: pricing.currency.toUpperCase() }
      : {}),
    ...(pricing.source ? { source: safeCatalogText(pricing.source, "estimate") } : {}),
    ...(pricing.updatedAt ? { updatedAt: safeCatalogText(pricing.updatedAt, "") } : {}),
  }
}

function unavailableProviderCatalog(modelPools?: NexumApplicationModelCatalog) {
  return {
    providers: [
      {
        providerID: "unavailable",
        displayName: "Provider catalog unavailable",
        status: "unavailable" as const,
        models: [],
        errorCode: "unavailable" as const,
      },
    ],
    generatedAt: new Date().toISOString(),
    ...(modelPools ? { modelPools: publicModelPools(modelPools) } : {}),
  }
}

function safeCatalogText(value: string, fallback: string): string {
  const text = value.trim().slice(0, 128)
  return text || fallback
}

function boundedCatalogNumber(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value < 0 || value > 1_000_000_000) return undefined
  return value
}

/**
 * 将容量校验问题转换为不包含凭据的用户可读错误。
 */
function modelCapacityErrorMessage(issue: NonNullable<ReturnType<typeof validateNexumModelCapacity>>): string {
  if (issue === "missing_context_window") return "自定义模型必须填写总上下文长度"
  if (issue === "missing_max_output_tokens") return "自定义模型必须填写最大输出 token 数"
  if (issue === "invalid_context_window") return "总上下文长度必须是正整数"
  if (issue === "invalid_max_output_tokens") return "最大输出 token 数必须是正整数"
  return "最大输出 token 数不得超过总上下文长度"
}

/** 更新并校验当前模型配置，错误时保留旧配置。 */
async function updateModelConfig(
  request: Request,
  modelConfigStore: NexumModelConfigStore | undefined,
  traceId: string,
): Promise<Response> {
  if (!modelConfigStore) {
    return errorResponse(503, "NEXUM_MODEL_CONFIG_NOT_CONFIGURED", "Nexum Model Config 尚未配置", traceId)
  }
  const payload = await readJsonRequest(request)
  if (
    !isRecord(payload) ||
    (payload.adapterID !== undefined && typeof payload.adapterID !== "string") ||
    (payload.presetID !== undefined && typeof payload.presetID !== "string") ||
    (payload.protocol !== undefined && typeof payload.protocol !== "string") ||
    (payload.modelType !== undefined && !isModelType(payload.modelType)) ||
    (payload.inputModalities !== undefined && !isModelModalities(payload.inputModalities)) ||
    (payload.outputModalities !== undefined && !isModelModalities(payload.outputModalities)) ||
    (payload.capabilities !== undefined && (!Array.isArray(payload.capabilities) || !payload.capabilities.every(isModelCapability))) ||
    typeof payload.baseUrl !== "string" ||
    typeof payload.model !== "string" ||
    (payload.contextWindow !== undefined && typeof payload.contextWindow !== "number") ||
    (payload.maxOutputTokens !== undefined && typeof payload.maxOutputTokens !== "number") ||
    (payload.credential !== undefined && typeof payload.credential !== "string") ||
    (payload.credentialRef !== undefined && typeof payload.credentialRef !== "string")
  ) {
    return errorResponse(400, "NEXUM_INVALID_MODEL_CONFIG", "模型配置字段无效", traceId)
  }
  const capacityIssue = validateNexumModelCapacity({
    contextWindow: payload.contextWindow as number | undefined,
    maxOutputTokens: payload.maxOutputTokens as number | undefined,
  }, (payload.adapterID === undefined && payload.presetID === undefined) || (payload.adapterID === NEXUM_DEFAULT_MODEL_ADAPTER_ID && payload.presetID === NEXUM_DEFAULT_MODEL_PRESET_ID))
  if (capacityIssue) return errorResponse(400, "NEXUM_INVALID_MODEL_CAPACITY", modelCapacityErrorMessage(capacityIssue), traceId)

  try {
    const config = await modelConfigStore.update({
      baseUrl: payload.baseUrl,
      model: payload.model,
      ...(payload.contextWindow !== undefined ? { contextWindow: payload.contextWindow as number } : {}),
      ...(payload.maxOutputTokens !== undefined ? { maxOutputTokens: payload.maxOutputTokens as number } : {}),
      ...(payload.adapterID !== undefined ? { adapterID: payload.adapterID } : {}),
      ...(payload.presetID !== undefined ? { presetID: payload.presetID } : {}),
      ...(payload.protocol !== undefined ? { protocol: payload.protocol } : {}),
      ...(payload.modelType !== undefined ? { modelType: payload.modelType } : {}),
      ...(payload.inputModalities !== undefined ? { inputModalities: payload.inputModalities } : {}),
      ...(payload.outputModalities !== undefined ? { outputModalities: payload.outputModalities } : {}),
      ...(payload.capabilities !== undefined ? { capabilities: payload.capabilities } : {}),
      ...(payload.credential !== undefined ? { credential: payload.credential } : {}),
      ...(payload.credentialRef !== undefined ? { credentialRef: payload.credentialRef } : {}),
    })
    return jsonResponse({ data: publicModelConfig(config) }, traceId)
  } catch (error) {
    return modelConfigErrorResponse(error, traceId)
  }
}

/** 返回当前默认角色提示词。 */
async function getRolePrompt(rolePromptStore: NexumRolePromptStore | undefined, traceId: string): Promise<Response> {
  if (!rolePromptStore) {
    return errorResponse(503, "NEXUM_ROLE_PROMPT_NOT_CONFIGURED", "默认角色提示词尚未配置", traceId)
  }
  return jsonResponse({ data: await rolePromptStore.get() }, traceId)
}

/** 保存默认角色提示词；只保存用户配置，不改变模型输出。 */
async function updateRolePrompt(
  request: Request,
  rolePromptStore: NexumRolePromptStore | undefined,
  traceId: string,
): Promise<Response> {
  if (!rolePromptStore) {
    return errorResponse(503, "NEXUM_ROLE_PROMPT_NOT_CONFIGURED", "默认角色提示词尚未配置", traceId)
  }
  const payload = await readJsonRequest(request)
  if (!isRecord(payload) || typeof payload.prompt !== "string") {
    return errorResponse(400, "NEXUM_INVALID_ROLE_PROMPT", "prompt 必须是字符串", traceId)
  }
  try {
    return jsonResponse({ data: await rolePromptStore.update(payload.prompt) }, traceId)
  } catch (error) {
    if (error instanceof NexumRolePromptError) {
      return errorResponse(400, "NEXUM_INVALID_ROLE_PROMPT", "角色提示词无效", traceId)
    }
    return errorResponse(500, "NEXUM_ROLE_PROMPT_UPDATE_FAILED", "默认角色提示词保存失败", traceId)
  }
}

/** 恢复内置默认角色提示词。 */
async function resetRolePrompt(rolePromptStore: NexumRolePromptStore | undefined, traceId: string): Promise<Response> {
  if (!rolePromptStore) {
    return errorResponse(503, "NEXUM_ROLE_PROMPT_NOT_CONFIGURED", "默认角色提示词尚未配置", traceId)
  }
  try {
    return jsonResponse({ data: await rolePromptStore.reset() }, traceId)
  } catch {
    return errorResponse(500, "NEXUM_ROLE_PROMPT_RESET_FAILED", "默认角色提示词恢复失败", traceId)
  }
}

/** 判断 JSON payload 是否为非数组对象。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isSessionPromptInput(value: unknown): value is string | null {
  return value === null || typeof value === "string"
}

function isRecordOfStrings(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((item) => typeof item === "string")
}

/**
 * 生成带链路标识的 JSON 响应。
 *
 * @param body - 安全的响应数据
 * @param traceId - 当前请求链路标识
 * @returns HTTP JSON 响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
function jsonResponse(body: object, traceId: string, includeMeta = true, status = 200): Response {
  return Response.json(
    {
      ...body,
      ...(includeMeta
        ? {
            meta: {
              protocolVersion: NEXUM_PROTOCOL_VERSION,
              traceId,
            },
          }
        : {}),
    },
    {
      status,
      headers: {
        "cache-control": "no-store",
        [TRACE_ID_HEADER]: traceId,
      },
    },
  )
}

/**
 * HTTP 错误响应的内部数据和异常标记。
 */
type NexumErrorResponseData = Record<string, unknown> & {
  readonly __nexumError?: unknown
  readonly __nexumErrorCode?: string
}

/**
 * 生成稳定且不泄露内部实现的错误响应。
 *
 * @param status - HTTP 状态码
 * @param errorCode - 机器可读错误码
 * @param message - 可直接展示给调用方的中文消息
 * @param traceId - 当前请求链路标识
 * @returns HTTP 错误响应
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
function errorResponse(status: number, errorCode: string, message: string, traceId: string, data?: NexumErrorResponseData): Response {
  const publicData = removeErrorMarkers(data)
  const sanitizedData = publicData ? sanitizeRuntimeEventData(publicData, traceId) : undefined
  const error = createResponseError(errorCode, traceId, data)
  return Response.json(
    {
      errorCode,
      message,
      traceId,
      ...(error ? { error } : {}),
      ...(sanitizedData ? { data: sanitizedData } : {}),
      meta: {
        protocolVersion: NEXUM_PROTOCOL_VERSION,
        traceId,
      },
    },
    {
      status,
      headers: {
        "cache-control": "no-store",
        [TRACE_ID_HEADER]: traceId,
      },
    },
  )
}

/**
 * 将异常转换为可公开的结构化错误。
 */
function createResponseError(errorCode: string, traceId: string, data?: NexumErrorResponseData) {
  const cause = data?.[NEXUM_ERROR_MARKER]
  if (cause === undefined) return undefined
  const candidate = data?.[NEXUM_ERROR_CODE_MARKER] ?? errorCode
  const code = isNexumErrorCode(candidate) ? candidate : "NEXUM_HTTP_ERROR"
  return toNexumErrorInfo(cause, { code, phase: "http", traceId })
}

/**
 * 判断候选值是否为 Core 注册的稳定错误码。
 */
function isNexumErrorCode(value: unknown): value is NexumErrorCode {
  return typeof value === "string" && NEXUM_ERROR_CODES.includes(value as NexumErrorCode)
}

/**
 * 从公开 data 中移除仅供服务端使用的异常标记。
 */
function removeErrorMarkers(data?: NexumErrorResponseData): Record<string, unknown> | undefined {
  if (!data) return undefined
  const publicData = Object.fromEntries(Object.entries(data).filter(([key]) => key !== NEXUM_ERROR_MARKER && key !== NEXUM_ERROR_CODE_MARKER))
  return Object.keys(publicData).length > 0 ? publicData : undefined
}

/**
 * 校验服务端口，避免把无效配置交给底层监听器。
 *
 * @param port - 待校验端口
 * @throws 当端口不满足监听范围时抛出配置错误
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
function assertPort(port: number): void {
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new Error("Nexum Service 端口必须是 0 到 65535 的整数")
  }
}

/**
 * 拒绝没有认证配置的非回环监听，避免服务意外暴露完整主机能力。
 *
 * @param hostname - 服务监听地址
 * @param authToken - 可选的 Bearer token
 * @throws 非回环监听缺少 token 时抛出配置错误
 * @author lvdaxianer@yeah.net
 * @date 2026-11-25
 */
function assertHostSecurity(hostname: string, authToken: string | undefined): void {
  if (isLoopbackHostname(hostname) || authToken) return
  throw new Error("非回环 Nexum Service 必须配置 authToken")
}

/**
 * 判断服务监听地址是否只在本机回环接口上可达。
 *
 * @param hostname - 服务监听地址
 * @returns 是否为回环地址
 */
function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase()
  return (
    normalized === "localhost" ||
    normalized === "::1" ||
    normalized === "0:0:0:0:0:0:0:1" ||
    normalized === "127.0.0.1" ||
    normalized.startsWith("127.")
  )
}

/**
 * 判断路径是否属于允许匿名访问的健康检查。
 *
 * @param path - 请求路径
 * @returns 是否允许匿名访问
 */
function isPublicPath(path: string): boolean {
  return path === "/health/live" || path === "/health/ready"
}

/**
 * 校验 Authorization Bearer token，比较时避免直接暴露 token 内容。
 *
 * @param request - 当前 HTTP 请求
 * @param authToken - 服务端配置的 token
 * @returns token 是否匹配
 */
function isAuthorizedRequest(request: Request, authToken: string | undefined): boolean {
  if (!authToken) return true
  const header = request.headers.get("authorization")?.trim()
  if (!header?.startsWith("Bearer ")) return false
  const candidate = header.slice("Bearer ".length).trim()
  if (!candidate) return false
  const expectedBytes = new TextEncoder().encode(authToken)
  const candidateBytes = new TextEncoder().encode(candidate)
  if (expectedBytes.byteLength !== candidateBytes.byteLength) return false
  return timingSafeEqual(expectedBytes, candidateBytes)
}

/**
 * 校验并复用调用方链路标识，否则生成新的标识。
 *
 * @param value - 请求携带的链路标识
 * @returns 安全的链路标识
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
function traceIdFrom(value: string | null): string {
  const candidate = value?.trim()
  return candidate && TRACE_ID_PATTERN.test(candidate) ? candidate : crypto.randomUUID()
}

function requestIdFrom(value: string | null): string {
  const candidate = value?.trim()
  return candidate && TRACE_ID_PATTERN.test(candidate) ? candidate : crypto.randomUUID()
}

function parseCorrelationValue(value: unknown): string | undefined {
  return typeof value === "string" && TRACE_ID_PATTERN.test(value.trim()) ? value.trim() : undefined
}

/** 记录统一 HTTP 异常边界的安全诊断上下文，同时保持响应 caller-safe。 */
function logRequestFailure(
  logger: NexumLogger | undefined,
  request: Request,
  requestId: string,
  traceId: string,
  error: unknown,
  context?: { readonly sessionID?: string; readonly executionID?: string },
): void {
  const requestLogger = logger ?? createNexumLogger()
  const path = new URL(request.url).pathname
  const expectedCapabilityRejection =
    (error instanceof NexumModelResolutionError && (error.code === "file_unsupported" || error.code === "multimodal_unsupported")) ||
    (error instanceof NexumModelError && error.code === "multimodal_unsupported")
  const failureCode = expectedCapabilityRejection
    ? "NEXUM_MULTIMODAL_UNSUPPORTED"
    : error instanceof NexumRunError
    ? error.code === "timeout"
      ? "NEXUM_RUN_TIMEOUT"
      : error.code === "cancelled"
        ? "NEXUM_RUN_CANCELLED"
        : error.code === "session_disconnected"
          ? "NEXUM_SESSION_DISCONNECTED"
          : error.code === "transport"
            ? "NEXUM_TRANSPORT_ERROR"
            : "NEXUM_SESSION_NOT_CONTINUABLE"
    : error instanceof NexumSessionError
      ? `NEXUM_SESSION_${error.code.toUpperCase()}`
      : "NEXUM_INTERNAL_ERROR"
  const failureFingerprint = `sha256:${createHash("sha256").update(JSON.stringify({ failureCode, method: request.method, path })).digest("hex")}`
  const fields = {
    requestId,
    traceId,
    method: request.method,
    path,
    failureCode,
    failureFingerprint,
    errorName: error instanceof Error ? error.name : "UnknownError",
    ...(context?.sessionID ? { sessionID: context.sessionID } : {}),
    ...(context?.executionID ? { executionID: context.executionID } : {}),
  }
  if (expectedCapabilityRejection) {
    requestLogger.warn("nexum.request_failed", fields)
    return
  }
  requestLogger.error("nexum.request_failed", fields, error)
}

/**
 * 记录统一 HTTP 请求的受控摘要和结果状态。
 *
 * @param logger - 可选日志器
 * @param request - 当前 HTTP 请求
 * @param traceId - 当前链路标识
 * @param startedAt - 请求开始时间戳
 * @param status - 响应状态码
 * @author lvdaxianer@yeah.net
 * @date 2026-11-28
 */
function logRequest(
  logger: NexumLogger | undefined,
  request: Request,
  requestId: string,
  traceId: string,
  startedAt: number,
  status: number,
): void {
  const requestLogger = logger ?? createNexumLogger()
  const endedAt = Date.now()
  requestLogger.info("nexum.request", {
    requestId,
    traceId,
    method: request.method,
    path: new URL(request.url).pathname,
    startedAt: new Date(startedAt).toISOString(),
    endedAt: new Date(endedAt).toISOString(),
    elapsedMs: endedAt - startedAt,
    durationMs: endedAt - startedAt,
    status,
  })
}

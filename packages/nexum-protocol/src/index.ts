export const NEXUM_PROTOCOL_VERSION = "nexum.runtime.v1" as const
export const NEXUM_PLUGIN_MODEL_PROTOCOL = "nexum.plugin-model.v1" as const
export const NEXUM_API_PREFIX = "/api/nexum" as const
export const NEXUM_EXPERIMENTAL_API_PREFIX = "/api/experimental/nexum" as const
export const NEXUM_DEFAULT_LOCALE = "zh-CN" as const
export const NEXUM_SUPPORTED_LOCALES = ["zh-CN", "en-US", "ja-JP"] as const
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

/**
 * 协议层可传输的有限错误类型集合；不依赖 Core 的错误实现。
 */
export const NEXUM_PROTOCOL_ERROR_TYPES = [
  "model",
  "network",
  "authentication",
  "timeout",
  "rate_limit",
  "validation",
  "mcp",
  "tool",
  "permission",
  "session",
  "cancellation",
  "persistence",
  "http",
  "protocol",
  "internal",
] as const
export type NexumProtocolErrorType = (typeof NEXUM_PROTOCOL_ERROR_TYPES)[number]

/**
 * 协议层错误发生阶段。
 */
export const NEXUM_PROTOCOL_ERROR_PHASES = [
  "fetch",
  "response",
  "stream",
  "first-token",
  "reasoning",
  "connect",
  "execute",
  "persist",
  "http",
  "cancel",
  "unknown",
] as const
export type NexumProtocolErrorPhase = (typeof NEXUM_PROTOCOL_ERROR_PHASES)[number]

/**
 * 客户端可执行的错误恢复动作。
 */
export const NEXUM_PROTOCOL_RECOVERY_ACTIONS = [
  "retry",
  "reauthenticate",
  "reconfigure",
  "reduce_input",
  "reconnect",
  "check_permissions",
  "start_new_session",
  "contact_support",
  "none",
] as const
export type NexumProtocolRecoveryAction = (typeof NEXUM_PROTOCOL_RECOVERY_ACTIONS)[number]

/**
 * 允许出现在公共错误中的有界诊断字段。
 */
export type NexumProtocolErrorDiagnostics = {
  readonly errorName?: string
  readonly status?: number
  readonly providerCode?: string
  readonly retryAfterMs?: number
  readonly requestBytes?: number
  readonly providerRequestID?: string
}

/**
 * 不依赖 Core 的协议安全错误 DTO；所有字段均可直接序列化。
 */
export type NexumProtocolError = {
  readonly code: string
  readonly type: NexumProtocolErrorType
  readonly message: string
  readonly retryable: boolean
  readonly recoverable: boolean
  readonly recoveryAction: NexumProtocolRecoveryAction
  readonly phase: NexumProtocolErrorPhase
  readonly fingerprint: string
  readonly diagnostics: NexumProtocolErrorDiagnostics
  readonly traceId?: string
  readonly requestId?: string
  readonly runID?: string
  readonly executionID?: string
}

export const NEXUM_MULTIMODAL_UNSUPPORTED = "NEXUM_MULTIMODAL_UNSUPPORTED" as const
export const NEXUM_ATTACHMENT_INTERPRETATION_FAILED = "NEXUM_ATTACHMENT_INTERPRETATION_FAILED" as const
export const NEXUM_ATTACHMENT_RESOURCE_INVALID = "NEXUM_ATTACHMENT_RESOURCE_INVALID" as const
export const NEXUM_ATTACHMENT_RESOURCE_NOT_FOUND = "NEXUM_ATTACHMENT_RESOURCE_NOT_FOUND" as const
export const NEXUM_ATTACHMENT_RESOURCE_NOT_READY = "NEXUM_ATTACHMENT_RESOURCE_NOT_READY" as const
export const NEXUM_ATTACHMENT_RESOURCE_CONFLICT = "NEXUM_ATTACHMENT_RESOURCE_CONFLICT" as const
export const NEXUM_ATTACHMENT_RESOURCE_TOO_LARGE = "NEXUM_ATTACHMENT_RESOURCE_TOO_LARGE" as const
export const NEXUM_ATTACHMENT_RESOURCE_CHECKSUM_MISMATCH = "NEXUM_ATTACHMENT_RESOURCE_CHECKSUM_MISMATCH" as const
export const NEXUM_ATTACHMENT_RESOURCE_PARSE_FAILED = "NEXUM_ATTACHMENT_RESOURCE_PARSE_FAILED" as const
export const NEXUM_RUN_TIMEOUT = "NEXUM_RUN_TIMEOUT" as const
export const NEXUM_RUN_CANCELLED = "NEXUM_RUN_CANCELLED" as const
export const NEXUM_SESSION_DISCONNECTED = "NEXUM_SESSION_DISCONNECTED" as const
export const NEXUM_TRANSPORT_ERROR = "NEXUM_TRANSPORT_ERROR" as const
export const NEXUM_INVALID_LOCALE = "NEXUM_INVALID_LOCALE" as const
export const NEXUM_IDEMPOTENCY_CONFLICT = "NEXUM_IDEMPOTENCY_CONFLICT" as const
export const NEXUM_IDEMPOTENCY_IN_PROGRESS = "NEXUM_IDEMPOTENCY_IN_PROGRESS" as const
export const NEXUM_EVENT_CURSOR_EXPIRED = "NEXUM_EVENT_CURSOR_EXPIRED" as const
export const NEXUM_EVENT_GAP = "NEXUM_EVENT_GAP" as const
export const NEXUM_INTERACTION_RECOVERY_REQUIRED = "NEXUM_INTERACTION_RECOVERY_REQUIRED" as const
export const NEXUM_INTERACTION_EXPIRED = "NEXUM_INTERACTION_EXPIRED" as const
export const NEXUM_MODEL_SNAPSHOT_UNAVAILABLE = "NEXUM_MODEL_SNAPSHOT_UNAVAILABLE" as const
export const NEXUM_MODEL_CONFIGURATION_INVALID = "NEXUM_MODEL_CONFIGURATION_INVALID" as const
export const NEXUM_SESSION_MODEL_UPDATE_CONFLICT = "NEXUM_SESSION_MODEL_UPDATE_CONFLICT" as const
export const NEXUM_SUBAGENT_NOT_FOUND = "NEXUM_SUBAGENT_NOT_FOUND" as const
export const NEXUM_SUBAGENT_PARENT_MISMATCH = "NEXUM_SUBAGENT_PARENT_MISMATCH" as const
export const NEXUM_SUBAGENT_BUSY = "NEXUM_SUBAGENT_BUSY" as const
export const NEXUM_SUBAGENT_NOT_CONTINUABLE = "NEXUM_SUBAGENT_NOT_CONTINUABLE" as const
export const NEXUM_SUBAGENT_RECOVERY_EXHAUSTED = "NEXUM_SUBAGENT_RECOVERY_EXHAUSTED" as const
export const NEXUM_SUBAGENT_RESULT_PENDING = "NEXUM_SUBAGENT_RESULT_PENDING" as const
export const NEXUM_SUBAGENT_NO_RESPONSE = "NEXUM_SUBAGENT_NO_RESPONSE" as const
export const NEXUM_SUBAGENT_INVALID_TRANSITION = "NEXUM_SUBAGENT_INVALID_TRANSITION" as const
export const NEXUM_WORKSPACE_INVALID_TRANSITION = "NEXUM_WORKSPACE_INVALID_TRANSITION" as const
export const NEXUM_WORKSPACE_CONFLICT = "NEXUM_WORKSPACE_CONFLICT" as const
export const NEXUM_WORKSPACE_DIRTY = "NEXUM_WORKSPACE_DIRTY" as const
export const NEXUM_WORKSPACE_NOT_FOUND = "NEXUM_WORKSPACE_NOT_FOUND" as const
export const NEXUM_NOTIFICATION_NOT_FOUND = "NEXUM_NOTIFICATION_NOT_FOUND" as const
export const NEXUM_NOTIFICATION_FORBIDDEN = "NEXUM_NOTIFICATION_FORBIDDEN" as const
export const NEXUM_NOTIFICATION_PREFERENCE_INVALID = "NEXUM_NOTIFICATION_PREFERENCE_INVALID" as const
export const NEXUM_ERROR_CODES = [
  NEXUM_MULTIMODAL_UNSUPPORTED,
  NEXUM_ATTACHMENT_INTERPRETATION_FAILED,
  NEXUM_RUN_TIMEOUT,
  NEXUM_RUN_CANCELLED,
  NEXUM_SESSION_DISCONNECTED,
  NEXUM_TRANSPORT_ERROR,
  NEXUM_INVALID_LOCALE,
  NEXUM_IDEMPOTENCY_CONFLICT,
  NEXUM_IDEMPOTENCY_IN_PROGRESS,
  NEXUM_EVENT_CURSOR_EXPIRED,
  NEXUM_EVENT_GAP,
  NEXUM_INTERACTION_RECOVERY_REQUIRED,
  NEXUM_INTERACTION_EXPIRED,
  NEXUM_MODEL_SNAPSHOT_UNAVAILABLE,
  NEXUM_MODEL_CONFIGURATION_INVALID,
  NEXUM_SESSION_MODEL_UPDATE_CONFLICT,
  NEXUM_SUBAGENT_NOT_FOUND,
  NEXUM_SUBAGENT_PARENT_MISMATCH,
  NEXUM_SUBAGENT_BUSY,
  NEXUM_SUBAGENT_NOT_CONTINUABLE,
  NEXUM_SUBAGENT_RECOVERY_EXHAUSTED,
  NEXUM_SUBAGENT_RESULT_PENDING,
  NEXUM_SUBAGENT_NO_RESPONSE,
  NEXUM_SUBAGENT_INVALID_TRANSITION,
  NEXUM_WORKSPACE_INVALID_TRANSITION,
  NEXUM_WORKSPACE_CONFLICT,
  NEXUM_WORKSPACE_DIRTY,
  NEXUM_WORKSPACE_NOT_FOUND,
  NEXUM_NOTIFICATION_NOT_FOUND,
  NEXUM_NOTIFICATION_FORBIDDEN,
  NEXUM_NOTIFICATION_PREFERENCE_INVALID,
  NEXUM_ATTACHMENT_RESOURCE_INVALID,
  NEXUM_ATTACHMENT_RESOURCE_NOT_FOUND,
  NEXUM_ATTACHMENT_RESOURCE_NOT_READY,
  NEXUM_ATTACHMENT_RESOURCE_CONFLICT,
  NEXUM_ATTACHMENT_RESOURCE_TOO_LARGE,
  NEXUM_ATTACHMENT_RESOURCE_CHECKSUM_MISMATCH,
  NEXUM_ATTACHMENT_RESOURCE_PARSE_FAILED,
] as const

export type NexumErrorCode = (typeof NEXUM_ERROR_CODES)[number]

export const NEXUM_ATTACHMENT_RESOURCE_STATUSES = [
  "uploading",
  "parsing",
  "ready",
  "failed",
  "cancelled",
  "expired",
] as const

export type NexumAttachmentResourceStatus = (typeof NEXUM_ATTACHMENT_RESOURCE_STATUSES)[number]

export type NexumAttachmentLimits = {
  readonly maxFileBytes: number
  readonly maxBatchBytes: number
  readonly maxAttachments: number
  readonly maxInlineImageBytes: number
}

/** Nexum Server 与兼容客户端共同使用的附件限制默认值。 */
export const NEXUM_DEFAULT_ATTACHMENT_LIMITS = {
  maxFileBytes: 100 * 1024 * 1024,
  maxBatchBytes: 256 * 1024 * 1024,
  maxAttachments: 10,
  maxInlineImageBytes: 20 * 1024 * 1024,
} as const satisfies NexumAttachmentLimits

export type NexumLocale = (typeof NEXUM_SUPPORTED_LOCALES)[number]

export type NexumPromptProfile = {
  readonly version: "1"
  readonly locale: NexumLocale
  readonly displayName: string
  readonly outputLanguage: string
  readonly reasoningLanguage: string
}

export type NexumLocaleInput = {
  readonly locale: NexumLocale
}

export type NexumLocaleResponse = {
  readonly locale: NexumLocale
  readonly promptProfile: NexumPromptProfile
}

export type JsonObject = Record<string, unknown>

export type NexumJsonPrimitive = string | number | boolean | null

export type NexumJsonValue = NexumJsonPrimitive | readonly NexumJsonValue[] | { readonly [key: string]: NexumJsonValue }

export type NexumJsonObject = { readonly [key: string]: NexumJsonValue }

export const NEXUM_TOOL_SAFETY_LEVELS = ["readonly", "write", "execute"] as const

export type NexumToolSafety = (typeof NEXUM_TOOL_SAFETY_LEVELS)[number]

export const NEXUM_TOOL_SOURCES = ["builtin", "local_function", "mcp", "plugin"] as const

export type NexumToolSource = (typeof NEXUM_TOOL_SOURCES)[number]

export const NEXUM_TOOL_ERROR_CODES = [
  "tool_unavailable",
  "tool_invalid_input",
  "tool_failed",
  "tool_forbidden",
  "tool_timeout",
  "tool_cancelled",
  "tool_conflict",
  "tool_configuration",
] as const

export type NexumToolErrorCode = (typeof NEXUM_TOOL_ERROR_CODES)[number]

export type NexumToolCitation = {
  readonly source: {
    readonly kind: "attachment" | "workspace" | "external"
    readonly id: string
  }
  readonly locator?: {
    readonly kind: "row" | "line" | "field" | "range"
    readonly value: string | number
  }
  readonly label?: string
}

export type NexumToolDefinition = {
  readonly id: string
  readonly version: string
  readonly groupID: string
  readonly description: string
  readonly inputSchema: NexumJsonObject
  readonly outputSchema: NexumJsonObject
  readonly safety: NexumToolSafety
  readonly source: NexumToolSource
}

export type NexumToolGroup = {
  readonly id: string
  readonly version: string
  readonly name: string
  readonly description: string
  readonly safety: NexumToolSafety
  readonly tools: readonly NexumToolDefinition[]
  readonly requiredCapabilities?: readonly string[]
}

export type NexumToolInvocation = {
  readonly invocationID: string
  readonly toolID: string
  readonly sessionID?: string
  readonly input: NexumJsonObject
  readonly requestID?: string
  readonly traceID?: string
}

export type NexumToolSuccessResult = {
  readonly status: "succeeded"
  readonly output: NexumJsonObject
  readonly citations?: readonly NexumToolCitation[]
}

export type NexumToolFailureResult = {
  readonly status: "failed"
  readonly error: {
    readonly code: NexumToolErrorCode
    readonly message: string
    readonly retryable?: boolean
  }
  readonly citations?: readonly NexumToolCitation[]
}

export type NexumToolResult = NexumToolSuccessResult | NexumToolFailureResult

export function createNexumToolSuccess(output: NexumJsonObject, citations: readonly NexumToolCitation[] = []): NexumToolSuccessResult {
  if (citations.length === 0) return { status: "succeeded", output }
  return { status: "succeeded", output, citations }
}

export function createNexumToolFailure(
  code: NexumToolErrorCode,
  message: string,
  options: { readonly retryable?: boolean; readonly citations?: readonly NexumToolCitation[] } = {},
): NexumToolFailureResult {
  const error = options.retryable === undefined ? { code, message } : { code, message, retryable: options.retryable }
  if (options.citations === undefined || options.citations.length === 0) return { status: "failed", error }
  return { status: "failed", error, citations: options.citations }
}

export function parseNexumToolDefinition(input: unknown): NexumToolDefinition {
  const value = requireRecord(input, "tool definition")
  const definition = {
    id: requireNonEmptyString(value.id, "tool id"),
    version: requireNonEmptyString(value.version, "tool version"),
    groupID: requireNonEmptyString(value.groupID, "tool group id"),
    description: requireNonEmptyString(value.description, "tool description"),
    inputSchema: requireJsonObject(value.inputSchema, "tool input schema"),
    outputSchema: requireJsonObject(value.outputSchema, "tool output schema"),
    safety: requireEnum(value.safety, NEXUM_TOOL_SAFETY_LEVELS, "tool safety"),
    source: requireEnum(value.source, NEXUM_TOOL_SOURCES, "tool source"),
  } satisfies NexumToolDefinition
  return definition
}

export function parseNexumToolGroup(input: unknown): NexumToolGroup {
  const value = requireRecord(input, "tool group")
  const id = requireNonEmptyString(value.id, "tool group id")
  const tools = requireArray(value.tools, "tool group tools").map(parseNexumToolDefinition)
  if (tools.length === 0) throw new Error("tool group must contain at least one tool")
  if (tools.some((tool) => tool.groupID !== id)) throw new Error("tool group contains a tool from another group")
  const requiredCapabilities = value.requiredCapabilities === undefined
    ? undefined
    : requireStringArray(value.requiredCapabilities, "required capabilities")
  return {
    id,
    version: requireNonEmptyString(value.version, "tool group version"),
    name: requireNonEmptyString(value.name, "tool group name"),
    description: requireNonEmptyString(value.description, "tool group description"),
    safety: requireEnum(value.safety, NEXUM_TOOL_SAFETY_LEVELS, "tool group safety"),
    tools,
    ...(requiredCapabilities === undefined ? {} : { requiredCapabilities }),
  }
}

function requireRecord(input: unknown, label: string): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) throw new Error(`${label} must be an object`)
  return input as Record<string, unknown>
}

function requireNonEmptyString(input: unknown, label: string): string {
  if (typeof input !== "string" || input.length === 0) throw new Error(`${label} is required`)
  return input
}

function requireEnum<const T extends readonly string[]>(input: unknown, values: T, label: string): T[number] {
  if (typeof input !== "string" || !values.includes(input)) throw new Error(`invalid ${label}`)
  return input as T[number]
}

function requireArray(input: unknown, label: string): readonly unknown[] {
  if (!Array.isArray(input)) throw new Error(`${label} must be an array`)
  return input
}

function requireStringArray(input: unknown, label: string): readonly string[] {
  const values = requireArray(input, label)
  if (values.some((value) => typeof value !== "string" || value.length === 0)) throw new Error(`${label} must contain non-empty strings`)
  return values as string[]
}

function requireJsonObject(input: unknown, label: string): NexumJsonObject {
  if (!isJsonObject(input)) throw new Error(`${label} must be JSON serializable`)
  return input
}

function isJsonObject(input: unknown): input is NexumJsonObject {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false
  return Object.values(input).every(isJsonValue)
}

function isJsonValue(input: unknown): input is NexumJsonValue {
  if (input === null || typeof input === "string" || typeof input === "boolean") return true
  if (typeof input === "number") return Number.isFinite(input)
  if (Array.isArray(input)) return input.every(isJsonValue)
  if (typeof input !== "object") return false
  return Object.values(input).every(isJsonValue)
}

/** 产品透传给 Nexum Plugin 的 Session 级对象。 */
export type NexumSessionExtensionContext = JsonObject

export const NEXUM_EVENT_TYPES = [
  "transport.connected",
  "transport.heartbeat",
  "transport.disconnected",
  "session.started",
  "session.name.updated",
  "session.model.changed",
  "prompt.submitted",
  "prompt.queued",
  "prompt.steered",
  "prompt.cancelled",
  "prompt.delivered",
  "prompt.completed",
  "prompt.failed",
  "run.started",
  "run.phase",
  "assistant.thinking",
  "assistant.reasoning",
  "assistant.text",
  "tool.request",
  "tool.result",
  "tool.started",
  "tool.completed",
  "permission.requested",
  "question.request",
  "question.result",
  "question.cancelled",
  "context.compaction.started",
  "context.compaction.completed",
  "context.compaction.failed",
  "context.project.loaded",
  "skill.updated",
  "skill.activated",
  "skill.failed",
  "plugin.updated",
  "plugin.activated",
  "plugin.failed",
  "plugin.deactivated",
  "plugin.model.started",
  "plugin.model.reasoning",
  "plugin.model.text",
  "plugin.model.reasoning.unavailable",
  "plugin.model.completed",
  "plugin.model.failed",
  "model.attempt",
  "model.retry",
  "coding-loop.limit.reached",
  "session.completed",
  "session.failed",
  "session.cancelled",
  "run.completed",
  "run.failed",
  "run.cancelled",
  "run.timeout",
  "run.usage",
  "run.settled",
  "subagent.started",
  "subagent.completed",
  "subagent.failed",
  "subagent.cancelled",
  "subagent.inactive",
  "subagent.result.ready",
  "subagent.review.ready",
  "subagent.workspace.integration.completed",
  "subagent.workspace.integration.conflicted",
  "subagent.workspace.cleanup.completed",
  "subagent.workspace.cleanup.failed",
  "subagent.permission.requested",
  "subagent.permission.resolved",
  "subagent.heartbeat",
  "subagent.progress",
  "subagent.fallback.started",
  "subagent.close.requested",
  "subagent.closed",
  "orchestration.task.updated",
  "work-item.created",
  "work-item.status.changed",
  "mission.created",
  "mission.started",
  "mission.completed",
  "mission.failed",
  "workspace.requested",
  "workspace.provisioning",
  "workspace.ready",
  "workspace.started",
  "workspace.task.completed",
  "workspace.review.requested",
  "workspace.integration.requested",
  "workspace.integration.completed",
  "workspace.integration.conflicted",
  "workspace.cleanup.requested",
  "workspace.cleaned",
  "workspace.failed",
] as const

export type NexumEventType = (typeof NEXUM_EVENT_TYPES)[number]

export type NexumThinkingEventData = {
  readonly message?: string
  readonly elapsedMs?: number
}

export type NexumRunPhaseEventData = {
  readonly executionID: string
  readonly phase: NexumRunPhase
  readonly step?: number
}

export type NexumRunActivity = {
  readonly executionID: string
  readonly phase: NexumRunPhase
  readonly updatedAt: string
  readonly step?: number
}

export type NexumReasoningEventData = {
  readonly content: string
}

export type NexumTextEventData = {
  readonly content: string
}

export type NexumPromptQueueStatus = "queued" | "steered" | "delivering" | "delivered" | "cancelled" | "completed" | "failed"

export type NexumWorkItemCorrelation = {
  readonly workItemID: string
  readonly missionID: string
  readonly attemptID: string
  readonly workspaceID: string
}

export type NexumPromptQueueItem = {
  readonly promptID: string
  readonly executionID: string
  readonly sessionID: string
  readonly text: string
  readonly status: NexumPromptQueueStatus
  readonly createdAt: string
  readonly updatedAt: string
  readonly requestId?: string
  readonly traceId?: string
  readonly workflowId?: string
  readonly errorCode?: string
}

export type NexumPromptQueueEventData = {
  readonly promptID: string
  readonly executionID: string
  readonly status: NexumPromptQueueStatus
  readonly errorCode?: string
  readonly correlation?: NexumWorkItemCorrelation
}

export type NexumPluginModelReasoningUnavailableReason = "not_returned" | "provider_suppressed" | "provider_unsupported"

export type NexumPluginModelEventData = {
  readonly pluginID: string
  readonly invocationID: string
  readonly executionID?: string
  readonly purpose?: string
  readonly delta?: string
  readonly finishReason?: string
  readonly promptTokens?: number
  readonly completionTokens?: number
  readonly reason?: NexumPluginModelReasoningUnavailableReason
  readonly errorCode?: string
}

export type NexumModelErrorCode =
  | "not_configured"
  | "authentication_failed"
  | "network_error"
  | "timeout"
  | "rate_limited"
  | "upstream_error"
  | "invalid_request"
  | "unavailable"
  | "context_overflow"
  | "invalid_response"

export type NexumModelAttemptEventData = {
  readonly attempt: number
  readonly maxRetries: number
  readonly role?: NexumModelRole
  readonly model?: NexumPublicModelRef
}

export type NexumModelRetryEventData = {
  readonly attempt: number
  readonly maxRetries: number
  readonly delayMs: number
  readonly errorCode?: NexumModelErrorCode
  readonly error?: NexumProtocolError
  readonly willRetry: true
  readonly role?: NexumModelRole
  readonly model?: NexumPublicModelRef
}

export type NexumTaskTimingSummary = {
  readonly executionID: string
  readonly status: "running" | "waiting" | "final"
  readonly taskStartedAt?: string
  readonly taskCompletedAt?: string
  readonly taskElapsedMs?: number
  readonly correlation?: NexumWorkItemCorrelation
}

export type NexumRunStartedEventData = {
  readonly task?: NexumTaskTimingSummary
  readonly correlation?: NexumWorkItemCorrelation
  /** 本次 Run admission 时冻结的双模型快照；旧事件可省略。 */
  readonly modelBindings?: NexumRunModelSnapshot
}

export type NexumRunSettledEventData = {
  readonly result: "completed" | "failed" | "cancelled" | "timeout"
  readonly failureCode?: string
  readonly error?: NexumProtocolError
  readonly failureFingerprint?: string
  readonly primaryError?: NexumProtocolError
  readonly recoveryError?: NexumProtocolError
  readonly recoveryAttempt?: number
  readonly recoveryExhausted?: boolean
  /** 终态后是否存在可以安全重放的 user/tool 上下文。 */
  readonly continuationAvailable?: boolean
  readonly timeoutMs?: number
  readonly elapsedMs?: number
  readonly eventCount?: number
  readonly terminalState?: string
  readonly task?: NexumTaskTimingSummary
  readonly correlation?: NexumWorkItemCorrelation
  /** 本次 Run 终结时使用的冻结双模型快照；旧事件可省略。 */
  readonly modelBindings?: NexumRunModelSnapshot
}

export const NEXUM_SUBAGENT_MODES = ["continuable", "one_shot"] as const
export type NexumSubagentMode = (typeof NEXUM_SUBAGENT_MODES)[number]
export const NEXUM_SUBAGENT_STATUSES = ["starting", "running", "completed", "failed", "cancelled", "inactive"] as const
export type NexumSubagentStatus = (typeof NEXUM_SUBAGENT_STATUSES)[number]
export const NEXUM_SUBAGENT_ACTIVITY_STATES = ["queued", "active", "waiting_permission", "waiting_response", "fallback", "closed"] as const
export type NexumSubagentActivityState = (typeof NEXUM_SUBAGENT_ACTIVITY_STATES)[number]

export type NexumSubagentWorkspace = {
  readonly workspaceID: string
  readonly path: string
  readonly reference?: string
  readonly backend?: "git" | "filesystem"
  readonly sourceDirectory?: string
  readonly branch?: string
  readonly baselineRevision?: string
  readonly lifecycleStatus?: NexumWorkspaceStatus
  readonly cleanupStatus: "active" | "cleaned" | "failed"
  readonly cleanedAt?: string
  readonly cleanupFailureCode?: string
}

export type NexumTodoCreateRequest = {
  readonly title: string
  readonly description?: string
  readonly providerRef?: {
    readonly provider: string
    readonly repository?: string
    readonly externalID: string
    readonly url?: string
  }
  readonly sessionID?: string
  readonly requestID?: string
}

export type NexumTodoCreateResponse = {
  readonly workItem: NexumWorkItem
  readonly mission: NexumMission
  readonly attempt: NexumExecutionAttempt
}

export type NexumWorkItemDetail = NexumWorkItem & {
  readonly missions: readonly (NexumMission & { readonly attempts: readonly (NexumExecutionAttempt & { readonly workspaces: readonly NexumWorkspace[] })[] })[]
}

export type NexumWorkspaceDetail = NexumWorkspace & {
  readonly attempt?: NexumExecutionAttempt
  readonly mission?: NexumMission
  readonly workItem?: NexumWorkItem
}

export type NexumSubagentCatalogItem = {
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly name: string
  readonly label?: string
  readonly taskPreview?: string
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
  readonly recoveryAttempts?: number
  readonly requestId?: string
  readonly executionEpoch?: number
  readonly attempt?: number
  readonly missedAttempts?: number
  readonly lastEventAt?: string
  readonly activityState?: NexumSubagentActivityState
  readonly closedAt?: string
  readonly elapsedMs?: number
  readonly resultID?: string
  readonly workspace?: NexumSubagentWorkspace
}

export type NexumSubagentDetail = NexumSubagentCatalogItem & {
  readonly elapsedMs?: number
}

export type NexumSubagentActivationResponse = {
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly name: string
  readonly mode: NexumSubagentMode
  readonly status: "started"
  readonly executionID: string
  readonly idempotent: boolean
}

export type NexumSubagentStartInput = {
  readonly kind?: "spawn" | "fork"
  readonly name: string
  readonly text: string
  readonly label?: string
  readonly mode?: NexumSubagentMode
  readonly idempotencyKey?: string
}

export type NexumSubagentPromptInput = {
  readonly text: string
  readonly idempotencyKey?: string
}

export type NexumSubagentCancelResponse = {
  readonly childSessionID: string
  readonly status: "cancelled" | "completed" | "failed" | "inactive"
}

export type NexumSubagentCloseResponse = {
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly status: "closed"
  readonly closedAt?: string
  readonly idempotent: boolean
}

/** 子代理最终结果；与 child Session 的实时事件流分离，允许断线后幂等重取。 */
export type NexumSubagentResult = {
  readonly resultID: string
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly executionID: string
  readonly status: Extract<NexumSubagentStatus, "completed" | "failed" | "cancelled" | "inactive">
  readonly summary?: string
  readonly failureCode?: string
  readonly executionEpoch?: number
  readonly completedAt: string
  readonly version: 1
}

export type NexumSubagentEventData = {
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly name: string
  readonly label?: string
  readonly mode: NexumSubagentMode
  readonly status: NexumSubagentStatus
  readonly depth: number
  readonly taskPreview?: string
  readonly executionID?: string
  readonly runID?: string
  readonly elapsedMs?: number
  readonly failureCode?: string
  readonly requestId?: string
  readonly traceId?: string
  readonly workflowId?: string
  readonly resultID?: string
  readonly executionEpoch?: number
  readonly attempt?: number
  readonly missedAttempts?: number
  readonly lastEventAt?: string
  readonly activityState?: NexumSubagentActivityState
  readonly closedAt?: string
  readonly correlation?: NexumWorkItemCorrelation
}

export type NexumSubagentClosedEventData = Omit<NexumSubagentEventData, "status"> & {
  readonly status: "closed"
}

export type NexumSubagentResultReadyEventData = {
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly executionID: string
  readonly resultID: string
  readonly status: Extract<NexumSubagentStatus, "completed" | "failed" | "cancelled" | "inactive">
  readonly correlation?: NexumWorkItemCorrelation
}

export type NexumSubagentReviewReadyEventData = {
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly executionID: string
  readonly resultID: string
  readonly workspaceID: string
  readonly workspaceStatus: "awaiting_review"
  readonly correlation?: NexumWorkItemCorrelation
}

export type NexumSubagentWorkspaceEventData = {
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly workspaceID: string
  readonly workspaceStatus: NexumWorkspaceStatus
  readonly cleanupStatus: "active" | "cleaned" | "failed"
  readonly branch?: string
  readonly baselineRevision?: string
  readonly failureCode?: string
  readonly correlation?: NexumWorkItemCorrelation
}

export type NexumSubagentPermissionDecision = "allow_once" | "allow_always" | "deny"

export type NexumSubagentPermissionRequest = NexumPermission & {
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly status: "pending"
}

export type NexumSubagentPermissionRequestedEventData = NexumSubagentPermissionRequest & {
  readonly executionID?: string
  readonly name?: string
  readonly label?: string
}

export type NexumSubagentPermissionResolvedEventData = {
  readonly parentSessionID: string
  readonly childSessionID: string
  readonly requestID: string
  readonly decision: NexumSubagentPermissionDecision
  readonly status: "approved" | "denied"
}

export const NEXUM_WORKSPACE_BACKENDS = ["git", "filesystem"] as const
export type NexumWorkspaceBackend = (typeof NEXUM_WORKSPACE_BACKENDS)[number]

export const NEXUM_WORKSPACE_STATUSES = [
  "requested",
  "provisioning",
  "ready",
  "active",
  "task_completed",
  "awaiting_review",
  "integration_pending",
  "integrated",
  "cleanup_pending",
  "cleaned",
  "failed",
  "conflicted",
  "cancelled",
  "orphaned",
] as const
export type NexumWorkspaceStatus = (typeof NEXUM_WORKSPACE_STATUSES)[number]

export const NEXUM_WORK_ITEM_KINDS = ["todo", "issue"] as const
export type NexumWorkItemKind = (typeof NEXUM_WORK_ITEM_KINDS)[number]

export const NEXUM_WORK_ITEM_STATUSES = ["backlog", "ready", "in_progress", "blocked", "review", "completed", "cancelled"] as const
export type NexumWorkItemStatus = (typeof NEXUM_WORK_ITEM_STATUSES)[number]

export type NexumProviderRef = {
  readonly provider: string
  readonly repository?: string
  readonly externalID: string
  readonly url?: string
}

export type NexumWorkItem = {
  readonly workItemID: string
  readonly requestID?: string
  readonly kind: NexumWorkItemKind
  readonly title: string
  readonly description?: string
  readonly providerRef?: NexumProviderRef
  readonly status: NexumWorkItemStatus
  readonly createdAt: string
  readonly updatedAt: string
}

export type NexumMission = {
  readonly missionID: string
  readonly requestID?: string
  readonly workItemID: string
  readonly objective: string
  readonly status: "pending" | "ready" | "running" | "review" | "completed" | "failed" | "cancelled" | "blocked"
  readonly createdAt: string
  readonly updatedAt: string
}

export type NexumExecutionAttempt = {
  readonly attemptID: string
  readonly requestID?: string
  readonly missionID: string
  readonly workspaceID?: string
  readonly sessionID?: string
  readonly status: "requested" | "provisioning" | "running" | "completed" | "failed" | "cancelled" | "conflicted" | "recovery_waiting"
  readonly createdAt: string
  readonly updatedAt: string
  readonly failureCode?: string
}

export type NexumWorkspace = {
  readonly workspaceID: string
  readonly requestID?: string
  readonly backend: NexumWorkspaceBackend
  readonly path: string
  readonly workItemID: string
  readonly missionID: string
  readonly attemptID: string
  readonly sessionID?: string
  readonly baselineRevision?: string
  readonly branch?: string
  readonly status: NexumWorkspaceStatus
  readonly cleanupStatus: "active" | "blocked" | "cleaned" | "failed"
  readonly integrationRevision?: string
  readonly failureCode?: string
  readonly createdAt: string
  readonly updatedAt: string
}

export type NexumWorkspaceLifecycleEventData = {
  readonly workItemID: string
  readonly missionID: string
  readonly attemptID: string
  readonly workspaceID: string
  readonly sessionID?: string
  readonly childSessionID?: string
  readonly backend: NexumWorkspaceBackend
  readonly status: NexumWorkspaceStatus
  readonly path?: string
  readonly branch?: string
  readonly baselineRevision?: string
  readonly integrationRevision?: string
  readonly failureCode?: string
}

export type NexumWorkItemEventData = {
  readonly workItemID: string
  readonly kind: NexumWorkItemKind
  readonly status: NexumWorkItemStatus
  readonly title?: string
  readonly provider?: string
  readonly externalID?: string
}

export type NexumMissionEventData = {
  readonly workItemID: string
  readonly missionID: string
  readonly attemptID?: string
  readonly status: "pending" | "ready" | "running" | "review" | "completed" | "failed" | "cancelled" | "blocked"
  readonly objective?: string
  readonly failureCode?: string
}

/**
 * Session 名称更新事件数据。
 */
export type NexumSessionNameUpdatedEventData = {
  readonly name: string
  readonly updatedAt: string
}

/** Session 双模型绑定变化事件；旧客户端仍可读取兼容的单模型字段。 */
export type NexumSessionModelChangedEventData = {
  readonly previous: NexumSessionModelBindings
  readonly current: NexumSessionModelBindings
  readonly changedRoles: readonly NexumModelRole[]
  readonly previousModelID?: string
  readonly modelID?: string
}

export type NexumRunTerminalEventData = {
  readonly failureCode?: string
  readonly error?: NexumProtocolError
  readonly failureFingerprint?: string
  readonly primaryError?: NexumProtocolError
  readonly recoveryError?: NexumProtocolError
  readonly recoveryAttempt?: number
  readonly recoveryExhausted?: boolean
  /** 终态后是否存在可以安全重放的 user/tool 上下文。 */
  readonly continuationAvailable?: boolean
  readonly message?: string
  readonly timeoutMs?: number
  readonly elapsedMs?: number
  readonly eventCount?: number
  readonly terminalState?: string
  readonly task?: NexumTaskTimingSummary
}

/** 一轮运行结算前的用量与上下文体量回报。 */
export type NexumRunUsageEventData = {
  /** 本轮所有模型调用的 prompt tokens 合计（provider 未上报时缺省）。 */
  readonly promptTokens?: number
  /** 本轮所有模型调用的 completion tokens 合计（provider 未上报时缺省）。 */
  readonly completionTokens?: number
  /** 本轮模型调用次数。 */
  readonly modelCalls: number
  /** 结算时会话上下文（含系统注入）的估算 token 数（未配置估算器时缺省）。 */
  readonly contextTokens?: number
  /** 结算时本地估算器的来源与置信度；不会包含 prompt 内容。 */
  readonly contextTokenSource?: "provider" | "protocol" | "heuristic"
  readonly contextTokenConfidence?: "exact" | "conservative"
  readonly contextTokenBreakdown?: Readonly<Record<string, number>>
  /** 本轮每次模型调用的本地 prompt 估算合计，用于和 Provider promptTokens 校准。 */
  readonly estimatedPromptTokens?: number
  /** Provider promptTokens 减去本地 estimatedPromptTokens 的安全数值差异。 */
  readonly promptTokenDelta?: number
  /** 本次 Run admission 时冻结的双模型快照；旧事件可省略。 */
  readonly modelBindings?: NexumRunModelSnapshot
}

export type NexumPluginStatus = "registered" | "activating" | "active" | "failed" | "disabled"

export type NexumPluginExportKind = "skill" | "function" | "workflow" | "hook" | "loop-hook"

export type NexumPluginExport = {
  readonly id: string
  readonly kind: NexumPluginExportKind
  readonly description: string
  readonly protocol?: "nexum.plugin-hook.v1"
  readonly scope?: "session"
  readonly events?: readonly string[]
}

export type NexumPluginRouting = {
  readonly intents: readonly string[]
  readonly examples: readonly string[]
  readonly keywords: readonly string[]
}

export type NexumPlugin = {
  readonly id: string
  readonly version: string
  readonly description: string
  readonly routing: NexumPluginRouting
  readonly exports: readonly NexumPluginExport[]
  readonly permissions: readonly string[]
  readonly status: NexumPluginStatus
  readonly diagnostics: readonly string[]
}

export type NexumPluginDetail = NexumPlugin & {
  readonly activeSessions: readonly string[]
}

export type NexumPluginActivationInput = {
  readonly sessionID: string
  readonly source?: "explicit" | "automatic"
}

export type NexumPluginActivationResult = {
  readonly pluginID: string
  readonly sessionID: string
  readonly status: "active"
  readonly source: "explicit" | "automatic"
}

export type NexumPluginDeactivationResult = {
  readonly pluginID: string
  readonly sessionID: string
  readonly status: "deactivated"
}

export type NexumPluginControlErrorCode =
  | "plugin_not_found"
  | "plugin_not_ready"
  | "plugin_permission_denied"
  | "plugin_mount_failed"
  | "plugin_unmount_failed"

export type NexumPluginLifecycleEventData = {
  readonly change: "updated" | "activated" | "failed" | "deactivated"
  readonly pluginID: string
  readonly status?: NexumPluginStatus
  readonly source?: "explicit" | "automatic"
  readonly errorCode?: NexumPluginControlErrorCode
}

export type NexumOrchestrationTaskUpdatedEventData = {
  readonly planID: string
  readonly task: NexumOrchestrationTaskState
  readonly progress: NexumOrchestrationState
}

export type NexumEventDataByType = {
  "prompt.submitted": NexumPromptQueueEventData
  "prompt.queued": NexumPromptQueueEventData
  "prompt.steered": NexumPromptQueueEventData
  "prompt.cancelled": NexumPromptQueueEventData
  "prompt.delivered": NexumPromptQueueEventData
  "prompt.completed": NexumPromptQueueEventData
  "prompt.failed": NexumPromptQueueEventData
  "session.name.updated": NexumSessionNameUpdatedEventData
  "session.model.changed": NexumSessionModelChangedEventData
  "skill.updated": NexumSkillRegistryUpdateEventData
  "plugin.updated": NexumPluginLifecycleEventData
  "plugin.activated": NexumPluginLifecycleEventData
  "plugin.failed": NexumPluginLifecycleEventData
  "plugin.deactivated": NexumPluginLifecycleEventData
  "plugin.model.started": NexumPluginModelEventData
  "plugin.model.reasoning": NexumPluginModelEventData
  "plugin.model.text": NexumPluginModelEventData
  "plugin.model.reasoning.unavailable": NexumPluginModelEventData
  "plugin.model.completed": NexumPluginModelEventData
  "plugin.model.failed": NexumPluginModelEventData
  "model.attempt": NexumModelAttemptEventData
  "model.retry": NexumModelRetryEventData
  "run.started": NexumRunStartedEventData
  "run.phase": NexumRunPhaseEventData
  "run.usage": NexumRunUsageEventData
  "run.settled": NexumRunSettledEventData
  "run.completed": NexumRunTerminalEventData
  "session.failed": NexumRunTerminalEventData
  "run.failed": NexumRunTerminalEventData
  "run.cancelled": NexumRunTerminalEventData
  "run.timeout": NexumRunTerminalEventData
  "subagent.started": NexumSubagentEventData
  "subagent.completed": NexumSubagentEventData
  "subagent.failed": NexumSubagentEventData
  "subagent.cancelled": NexumSubagentEventData
  "subagent.inactive": NexumSubagentEventData
  "subagent.result.ready": NexumSubagentResultReadyEventData
  "subagent.review.ready": NexumSubagentReviewReadyEventData
  "subagent.workspace.integration.completed": NexumSubagentWorkspaceEventData
  "subagent.workspace.integration.conflicted": NexumSubagentWorkspaceEventData
  "subagent.workspace.cleanup.completed": NexumSubagentWorkspaceEventData
  "subagent.workspace.cleanup.failed": NexumSubagentWorkspaceEventData
  "subagent.permission.requested": NexumSubagentPermissionRequestedEventData
  "subagent.permission.resolved": NexumSubagentPermissionResolvedEventData
  "subagent.heartbeat": NexumSubagentEventData
  "subagent.progress": NexumSubagentEventData
  "subagent.fallback.started": NexumSubagentEventData
  "subagent.close.requested": NexumSubagentEventData
  "subagent.closed": NexumSubagentClosedEventData
  "orchestration.task.updated": NexumOrchestrationTaskUpdatedEventData
  "work-item.created": NexumWorkItemEventData
  "work-item.status.changed": NexumWorkItemEventData
  "mission.created": NexumMissionEventData
  "mission.started": NexumMissionEventData
  "mission.completed": NexumMissionEventData
  "mission.failed": NexumMissionEventData
  "workspace.requested": NexumWorkspaceLifecycleEventData
  "workspace.provisioning": NexumWorkspaceLifecycleEventData
  "workspace.ready": NexumWorkspaceLifecycleEventData
  "workspace.started": NexumWorkspaceLifecycleEventData
  "workspace.task.completed": NexumWorkspaceLifecycleEventData
  "workspace.review.requested": NexumWorkspaceLifecycleEventData
  "workspace.integration.requested": NexumWorkspaceLifecycleEventData
  "workspace.integration.completed": NexumWorkspaceLifecycleEventData
  "workspace.integration.conflicted": NexumWorkspaceLifecycleEventData
  "workspace.cleanup.requested": NexumWorkspaceLifecycleEventData
  "workspace.cleaned": NexumWorkspaceLifecycleEventData
  "workspace.failed": NexumWorkspaceLifecycleEventData
}

export type NexumEnvelope<T> = {
  readonly data: T
  readonly meta: {
    readonly protocolVersion: typeof NEXUM_PROTOCOL_VERSION
    readonly traceId: string
  }
}

export type NexumErrorPayload = {
  readonly errorCode: string
  readonly message: string
  readonly traceId: string
  readonly error?: NexumProtocolError
  readonly data?: JsonObject
  readonly meta: {
    readonly protocolVersion: typeof NEXUM_PROTOCOL_VERSION
    readonly traceId: string
  }
}

export type NexumModelSelectionErrorData = {
  readonly errorCode:
    | typeof NEXUM_MODEL_CONFIGURATION_INVALID
    | typeof NEXUM_SESSION_MODEL_UPDATE_CONFLICT
    | typeof NEXUM_MODEL_SNAPSHOT_UNAVAILABLE
  readonly role?: NexumModelRole
  readonly modelID?: string
}

export type NexumCapabilities = {
  readonly protocolVersion: typeof NEXUM_PROTOCOL_VERSION
  readonly transport: { readonly http: "json"; readonly events: "sse" }
  readonly features: readonly string[]
  readonly eventTypes: readonly string[]
  readonly capabilities: readonly NexumCapability[]
}

export type NexumCapability = {
  readonly id: string
  readonly version: string
  readonly status: "enabled" | "disabled"
  readonly operations: readonly string[]
}

export type NexumModelConfig = {
  readonly adapterID: string
  readonly presetID: string
  readonly protocol: string
  readonly modelType: NexumModelType
  readonly inputModalities: readonly NexumModelInputModality[]
  readonly outputModalities: readonly NexumModelOutputModality[]
  readonly capabilities: readonly NexumModelCapability[]
  readonly baseUrl: string
  readonly model: string
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly credentialConfigured: boolean
  readonly credentialRef?: string
}

export type NexumModelCapability = "text" | "reasoning" | "tool_calling" | "vision" | "streaming"
export type NexumModelType = "text-generation" | "multimodal-generation"
export type NexumModelModality = "text" | "image" | "audio" | "file"
export type NexumModelInputModality = NexumModelModality
export type NexumModelOutputModality = NexumModelModality

export type NexumModelConfigInput = {
  readonly adapterID?: string
  readonly presetID?: string
  readonly protocol?: string
  readonly modelType?: NexumModelType
  readonly inputModalities?: readonly NexumModelInputModality[]
  readonly outputModalities?: readonly NexumModelOutputModality[]
  readonly capabilities?: readonly NexumModelCapability[]
  readonly baseUrl: string
  readonly model: string
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly credential?: string
  readonly credentialRef?: string
}

export type NexumModelDefinition = {
  readonly id: string
  readonly adapterID: string
  readonly presetID: string
  readonly kind: NexumModelKind
  readonly modelType: NexumModelType
  readonly inputModalities: readonly NexumModelInputModality[]
  readonly outputModalities: readonly NexumModelOutputModality[]
  readonly capabilities: readonly NexumModelCapability[]
  readonly protocol: string
  readonly baseUrl: string
  readonly model: string
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly credentialConfigured: boolean
  readonly credentialRef?: string
  /** 同一模型可同时属于两个独立选择池。 */
  readonly roles?: readonly NexumModelRole[]
}

export type NexumModelSnapshot = {
  readonly modelID: string
  readonly adapterID?: string
  readonly presetID?: string
  readonly protocol?: string
  readonly kind: NexumModelKind
  readonly modelType?: NexumModelType
  readonly inputModalities?: readonly NexumModelInputModality[]
  readonly outputModalities?: readonly NexumModelOutputModality[]
  readonly capabilities: readonly NexumModelCapability[]
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly configDigest: string
}

export type NexumModelRole = "llm" | "multimodal"

export type NexumModelCatalog = {
  readonly llm: readonly NexumModelDefinition[]
  readonly multimodal: readonly NexumModelDefinition[]
}

export type NexumSessionModelBindings = {
  readonly llm: NexumModelSnapshot
  readonly multimodal?: NexumModelSnapshot
}

export type NexumRunModelSnapshot = {
  readonly llm: NexumModelSnapshot
  readonly multimodal?: NexumModelSnapshot
}

export type NexumSessionModelUpdateInput = {
  readonly llm?: string
  readonly multimodal?: string | null
}

export type NexumPublicModelRef = {
  readonly role: NexumModelRole
  readonly modelID: string
  readonly kind: NexumModelKind
  readonly configDigest: string
}

export type NexumIdempotencyOperation = "prompt" | "continue" | "fork" | "prompt_queue" | "goal" | "interaction"

export type NexumIdempotencyStatus = "pending" | "accepted" | "completed" | "failed" | "cancelled" | "expired"

export type NexumIdempotencyRecord = {
  readonly operation: NexumIdempotencyOperation
  readonly scope: string
  readonly key: string
  readonly requestHash: string
  readonly status: NexumIdempotencyStatus
  readonly executionID?: string
  readonly targetSessionID?: string
  readonly response?: JsonObject
  readonly errorCode?: string
  readonly createdAt: string
  readonly updatedAt: string
}

export type NexumInteractionRecoveryStatus = "pending" | "replied" | "cancelled" | "expired" | "recovery_required"

/** 面向 ChatSurface 的编排 Run 状态摘要，不暴露内部 Prompt 或工具输入。 */
export type NexumOrchestrationState = {
  readonly planID: string
  readonly state: "validated" | "running" | "waiting" | "waiting_children" | "recovering" | "cancelling" | "blocked" | "completed" | "failed" | "cancelled"
  readonly totalTasks: number
  readonly verifiedTasks: number
  readonly completedTasks?: number
  readonly runningTasks?: number
  readonly queuedTasks?: number
  readonly blockedTasks?: number
  readonly failedTasks?: number
  readonly activeChildren: number
  readonly queuedChildren: number
  readonly failedChildren: number
  readonly updatedAt: string
  readonly tasks?: readonly NexumOrchestrationTaskState[]
}

export type NexumOrchestrationTaskStatus = "queued" | "running" | "completed" | "blocked" | "failed" | "cancelled"

export type NexumOrchestrationTaskState = {
  readonly id: string
  readonly title: string
  readonly status: NexumOrchestrationTaskStatus
  readonly dependsOn: readonly string[]
  readonly updatedAt: string
  readonly activity?: string
  readonly failureCode?: string
}

export type NexumEventCursor = {
  readonly oldestSequence: number
  readonly latestSequence: number
}

export type NexumModelDefinitionInput = {
  readonly id: string
  readonly adapterID?: string
  readonly presetID?: string
  readonly kind: NexumModelKind
  readonly modelType?: NexumModelType
  readonly inputModalities?: readonly NexumModelInputModality[]
  readonly outputModalities?: readonly NexumModelOutputModality[]
  readonly capabilities: readonly NexumModelCapability[]
  readonly protocol?: string
  readonly baseUrl: string
  readonly model: string
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly credential?: string
  readonly credentialRef?: string
  readonly roles?: readonly NexumModelRole[]
}

export type NexumModelRegistry = {
  readonly models: readonly NexumModelDefinition[]
}

export type NexumModelPricing = {
  readonly inputPerMillionTokens?: number
  readonly outputPerMillionTokens?: number
  readonly currency?: string
  readonly source?: string
  readonly updatedAt?: string
}

export type NexumProviderModel = {
  readonly providerID: string
  readonly adapterID: string
  readonly presetID: string
  readonly protocol: string
  readonly modelID: string
  readonly displayName?: string
  readonly presetSource?: "built-in" | "user-defined" | "overridden"
  readonly kind?: NexumModelKind
  readonly modelType: NexumModelType
  readonly inputModalities: readonly NexumModelInputModality[]
  readonly outputModalities: readonly NexumModelOutputModality[]
  readonly capabilities: readonly NexumModelCapability[]
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly pricing?: NexumModelPricing
  /** 同一模型可同时属于两个独立选择池。 */
  readonly roles?: readonly NexumModelRole[]
}

export type NexumProvider = {
  readonly providerID: string
  readonly displayName: string
  readonly status: "available" | "unavailable"
  readonly models: readonly NexumProviderModel[]
  readonly errorCode?: "unavailable"
}

export type NexumProviderCatalog = {
  readonly providers: readonly NexumProvider[]
  readonly generatedAt: string
  readonly modelPools?: NexumModelCatalog
}

export type NexumRolePrompt = {
  readonly prompt: string
  readonly source: "default" | "custom"
  readonly updatedAt?: string
}

export type NexumRolePromptInput = {
  readonly prompt: string
}

export type NexumSessionStatus = "idle" | "running" | "completed" | "failed" | "cancelled"

export type NexumAgentMode = "plan" | "build"

export type NexumSessionModeInput = {
  readonly mode: NexumAgentMode
}

export type NexumSessionGoalModeInput = {
  readonly enabled: boolean
}

export type NexumGoalStatus = "created" | "active" | "paused" | "blocked" | "completed" | "failed" | "cancelled"

export type NexumGoal = {
  readonly goalID: string
  readonly sessionID: string
  readonly objective: string
  readonly successCriteria: readonly string[]
  readonly status: NexumGoalStatus
  readonly progress?: string
  readonly executionID?: string
  readonly createdAt: string
  readonly updatedAt: string
  readonly startedAt?: string
  readonly completedAt?: string
  readonly verification?: {
    readonly status: "pending" | "passed" | "failed"
    readonly summary: string
    readonly evidence?: readonly string[]
    readonly verifiedAt: string
  }
  readonly failureCode?: string
}

export type NexumGoalCreateInput = {
  readonly objective: string
  readonly successCriteria: readonly string[]
}

export type NexumCapabilityManifest = {
  readonly capabilityID: string
  readonly kind: "skill" | "plugin" | "mcp"
  readonly name: string
  readonly version: string
  readonly source: string
  readonly digest: string
  readonly capabilities: readonly string[]
  readonly declaredPermissions: readonly string[]
  readonly trust: "builtin" | "verified" | "local" | "unknown" | "blocked"
  readonly status: "ready" | "review_required" | "unavailable" | "blocked"
  readonly createdAt: string
  readonly updatedAt: string
}

export type NexumSessionCapabilityPin = {
  readonly sessionID: string
  readonly capabilityID: string
  readonly manifestDigest: string
  readonly status: "active" | "review_required" | "unavailable"
  readonly updatedAt: string
}

export type NexumSessionModelInput = {
  readonly modelID: string
}

export type NexumSessionCreateInput = {
  readonly directory: string
  readonly name?: string
  readonly mode?: NexumAgentMode
  readonly goalMode?: boolean
  readonly sessionPrompt?: string | null
  readonly modelSnapshot?: NexumModelSnapshot
  readonly modelBindings?: NexumSessionModelBindings
  readonly extensionContext?: NexumSessionExtensionContext
  readonly sessionSkills?: readonly NexumSessionSkillSourceInput[]
}

export type NexumSessionSkillSourceInput =
  | { readonly name: string; readonly path?: never }
  | { readonly name: string; readonly path: string }

export type NexumSessionUpdateInput = {
  readonly name?: string
  readonly sessionPrompt?: string | null
}

export type NexumSessionForkInput = {
  readonly name?: string
  readonly idempotencyKey?: string
}

export type NexumSession = {
  readonly id: string
  readonly name: string
  readonly directory: string
  readonly status: NexumSessionStatus
  readonly mode: NexumAgentMode
  readonly goalMode?: boolean
  readonly createdAt: string
  readonly updatedAt: string
  readonly promptProfile?: NexumPromptProfile
  readonly sessionPrompt?: string
  readonly modelSnapshot?: NexumModelSnapshot
  readonly modelBindings?: NexumSessionModelBindings
  readonly extensionContext?: NexumSessionExtensionContext
}

export type NexumSessionDeleteResult = {
  readonly id: string
  readonly deleted: true
}

export type NexumMessageToolCall = {
  readonly id: string
  readonly name: string
  readonly input: JsonObject
}

export type NexumSkillMention = {
  readonly start: number
  readonly end: number
  readonly text: string
}

export type NexumSkillReference = {
  readonly id: string
  readonly name: string
  readonly namespace?: "global" | "session"
  readonly mention: NexumSkillMention
}

export type NexumModelKind = "llm" | "multimodal"

export type NexumAttachmentSummary = {
  readonly name: string
  readonly mime: string
  readonly kind: "image" | "document"
  readonly status: "parsed" | "failed"
}

export type NexumImageAttachmentSummary = NexumAttachmentSummary & { readonly kind: "image" }

export type NexumAttachmentInterpretationResult =
  | {
      readonly status: "parsed"
      readonly attachment: NexumAttachmentSummary & { readonly status: "parsed" }
      readonly text: string
    }
  | {
      readonly status: "failed"
      readonly attachment: NexumAttachmentSummary & { readonly status: "failed" }
      readonly errorCode: typeof NEXUM_ATTACHMENT_INTERPRETATION_FAILED
      readonly message: string
    }

export type NexumImageInterpretationResult =
  | {
      readonly status: "parsed"
      readonly attachment: NexumImageAttachmentSummary & { readonly status: "parsed" }
      readonly text: string
    }
  | {
      readonly status: "failed"
      readonly attachment: NexumImageAttachmentSummary & { readonly status: "failed" }
      readonly errorCode: typeof NEXUM_ATTACHMENT_INTERPRETATION_FAILED
      readonly message: string
    }

export type NexumAttachment = {
  readonly name: string
  readonly mime: string
  readonly base64: string
}

export type NexumAttachmentResourceRef = {
  readonly attachmentID: string
  readonly name: string
  readonly mime: string
  readonly sizeBytes: number
  readonly status: NexumAttachmentResourceStatus
  readonly summary?: string
  readonly entryCount?: number
  readonly receivedBytes?: number
  readonly errorCode?: NexumErrorCode
}

export type NexumAttachmentResourceReference = {
  readonly attachmentID: string
}

export type NexumAttachmentResourceCreateInput = {
  readonly name: string
  readonly mime: string
  readonly sizeBytes: number
  readonly sha256?: string
}

export type NexumAttachmentResourceChunkResult = {
  readonly attachmentID: string
  readonly chunkIndex: number
  readonly acceptedBytes: number
  readonly receivedBytes: number
  readonly totalBytes: number
  readonly status: NexumAttachmentResourceStatus
}

export type NexumAttachmentResourceSearchResult = {
  readonly attachmentID: string
  readonly path: string
  readonly content: string
  readonly startLine?: number
  readonly endLine?: number
  readonly startPage?: number
  readonly endPage?: number
  readonly score: number
}

export type NexumAttachmentResourceReadResult = {
  readonly attachmentID: string
  readonly path: string
  readonly content: string
  readonly startLine?: number
  readonly endLine?: number
  readonly startPage?: number
}

export type NexumImageAttachment = NexumAttachment & {
  readonly mime: "image/png" | "image/jpeg" | "image/gif" | "image/webp"
}

export type NexumAttachmentRead = NexumImageAttachment

export type NexumSessionPromptInput = {
  readonly text: string
  readonly idempotencyKey?: string
  readonly skills?: readonly NexumSkillReference[]
  readonly attachments?: readonly NexumAttachment[]
  readonly attachmentResources?: readonly NexumAttachmentResourceReference[]
  readonly workflowId?: string
  readonly toolCatalog?: NexumWorkflowToolCatalog
}

export type NexumSessionPromptResponse = {
  readonly status: "accepted" | "queued" | "completed" | "failed" | "cancelled"
  readonly promptID?: string
  readonly executionID?: string
  readonly idempotent?: boolean
  readonly task?: NexumTaskTimingSummary
}

export type NexumSessionContinueInput = {
  readonly idempotencyKey?: string
  readonly workflowId?: string
}

export type NexumWorkflowToolCatalog = {
  readonly version: string
  readonly mode: "default" | "explicit" | "dix-only"
  readonly definitions: readonly {
    readonly name: string
    readonly description: string
    readonly parameters: JsonObject
  }[]
}

export type NexumMessage =
  | { readonly role: "system"; readonly content: string; readonly sourceID?: string }
  | {
      readonly role: "user"
      readonly content: string
      readonly source?: "runtime"
      readonly sourceID?: string
      readonly skills?: readonly NexumSkillReference[]
      readonly attachments?: readonly NexumAttachmentSummary[]
      readonly attachmentResources?: readonly NexumAttachmentResourceRef[]
    }
  | {
      readonly role: "assistant"
      readonly content?: string
      readonly reasoningContent?: string
      readonly toolCalls?: readonly NexumMessageToolCall[]
    }
  | { readonly role: "tool"; readonly toolCallID: string; readonly content: string }

export type NexumSessionMessages = {
  readonly messages: readonly { readonly index: number; readonly message: NexumMessage }[]
  readonly total: number
  readonly hasMore: boolean
  readonly nextBefore?: number
  readonly snapshotID: string
  /** 消息快照建立时对应的事件游标；用于刷新后从正确位置继续回放。 */
  readonly lastSequence?: number
}

export type NexumPermission = {
  readonly id: string
  readonly sessionID: string
  readonly action: string
  readonly resource: string
  readonly reason?: string
}

export type NexumPermissionPolicyEffect = "allow" | "ask" | "deny"

export type NexumPermissionPolicyScope = "global" | "session"

export type NexumPermissionPolicyRule = {
  readonly id: string
  readonly action: string
  readonly resource: string
  readonly effect: NexumPermissionPolicyEffect
  readonly scope: NexumPermissionPolicyScope
  readonly sessionID?: string
  readonly createdAt: string
  readonly updatedAt: string
}

export type NexumPermissionPolicyList = {
  readonly rules: readonly NexumPermissionPolicyRule[]
  readonly defaultEffect: NexumPermissionPolicyEffect
  readonly sessionID?: string
}

export type NexumPermissionPolicyRuleInput = {
  readonly action: string
  readonly resource: string
  readonly effect: NexumPermissionPolicyEffect
  readonly scope?: NexumPermissionPolicyScope
  readonly sessionID?: string
}

export type NexumPermissionPolicyRuleUpdate = {
  readonly action?: string
  readonly resource?: string
  readonly effect?: NexumPermissionPolicyEffect
}

export type NexumPermissionPolicyDeleteResult = {
  readonly id: string
  readonly deleted: true
}

export type NexumQuestion = {
  readonly id: string
  readonly sessionID: string
  readonly toolCallID: string
  readonly questions: readonly {
    readonly header: string
    readonly question: string
    readonly options: readonly { readonly label: string; readonly description: string }[]
    readonly multiple?: boolean
  }[]
}

export type NexumInteractionRecovery = {
  readonly requestID: string
  readonly sessionID: string
  readonly kind: "permission" | "question"
  readonly status: "recovery_required" | "orphaned" | "expired"
  readonly updatedAt: string
}

/** 跨 Web、CLI、ACP 复用的交互请求快照。 */
export type NexumInteraction =
  | {
      readonly requestID: string
      readonly sessionID: string
      readonly kind: "permission"
      readonly status: "pending" | "recovery_required" | "orphaned"
      readonly createdAt: string
      readonly updatedAt: string
      readonly action: string
      readonly resource: string
      readonly reason?: string
    }
  | {
      readonly requestID: string
      readonly sessionID: string
      readonly kind: "question"
      readonly status: "pending" | "recovery_required" | "orphaned"
      readonly createdAt: string
      readonly updatedAt: string
      readonly toolCallID: string
      readonly questions: readonly {
        readonly header: string
        readonly question: string
        readonly options: readonly { readonly label: string; readonly description: string }[]
        readonly multiple?: boolean
      }[]
    }

export type NexumSkill = {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly version?: string
  readonly digest: string
  readonly fileCount: number
  readonly files: readonly string[]
  readonly status: "ready" | "invalid" | "conflict"
  readonly diagnostics: readonly string[]
  readonly toolDeclarations?: readonly { readonly providerID: string; readonly names: readonly string[] }[]
  readonly sourceType?: "local-directory"
  readonly sourceKind?: "builtin" | "registered"
  readonly namespace?: "global" | "session"
  readonly sessionID?: string
  readonly registeredAt?: string
  readonly updatedAt?: string
}

export type NexumSessionSkillStatus = "enabled" | "unavailable"

export type NexumSessionSkill = {
  readonly skillID: string
  readonly skillDigest: string
  readonly status: NexumSessionSkillStatus
  readonly updatedAt: string
  readonly skill?: NexumSkill
}

export type NexumSessionSkillDisableResult = {
  readonly skillID: string
  readonly disabled: true
}

export type NexumMcpServerScope =
  | { readonly kind: "global" }
  | { readonly kind: "session"; readonly sessionID: string }

export type NexumMcpTransport = "http" | "stdio"

export type NexumMcpErrorSummary = {
  readonly code: string
  readonly message: string
}

export type NexumMcpServer = {
  readonly id: string
  readonly name: string
  readonly transport?: NexumMcpTransport
  readonly scope?: NexumMcpServerScope
  readonly status: "disabled" | "pending" | "retrying" | "connected" | "failed" | "needs_auth" | "credential_missing" | "auth_failed" | "available" | "unavailable"
  readonly url?: string
  readonly retryAttempt?: number
  readonly nextRetryAt?: number
  readonly error?: NexumMcpErrorSummary
}

export type NexumMcpCredentialStatus = {
  readonly status: "missing" | "configured" | "expired" | "needs_authorization"
  readonly kind?: "oauth" | "api_key" | "bearer"
  readonly expiresAt?: number
  readonly needsAuthorization?: boolean
}

export type NexumMcpTool = {
  readonly name: string
  readonly description?: string
  readonly inputSchema?: JsonObject
}

export type NexumMcpResource = {
  readonly uri: string
  readonly name: string
  readonly description?: string
  readonly mimeType?: string
}

export type NexumMcpPrompt = {
  readonly name: string
  readonly description?: string
  readonly arguments?: readonly string[]
}

export type NexumMcpOAuthAttempt = {
  readonly id: string
  readonly serverID: string
  readonly serverScope?: NexumMcpServerScope
  readonly status: "starting" | "awaiting_user" | "authorized" | "failed" | "cancelled" | "expired"
  readonly authorizationUrl?: string
  readonly redirectUrl?: string
  readonly expiresAt: number
  readonly error?: { readonly code: string; readonly message: string }
}

export type NexumMcpOAuthStartInput = {
  readonly id: string
  readonly url?: string
  readonly scope?: NexumMcpServerScope
}

export type NexumMcpOAuthCompleteInput = {
  readonly redirectUrl: string
}

type NexumMcpServerInputBase = {
  readonly id: string
  readonly name: string
  readonly scope?: NexumMcpServerScope
  readonly disabled?: boolean
  readonly timeoutMs?: number
  readonly credentialRef?: string
}

export type NexumMcpServerInput =
  | (NexumMcpServerInputBase & {
      readonly transport?: "http"
      readonly url: string
      readonly headers?: Readonly<Record<string, string>>
      readonly protocol?: "legacy" | "auto" | "2026-07-28"
    })
  | (NexumMcpServerInputBase & {
      readonly transport: "stdio"
      readonly command: string
      readonly args: readonly string[]
      readonly cwd?: string
      readonly env?: Readonly<Record<string, string>>
    })

export type NexumMcpServerUpdateInput = {
  readonly disabled: boolean
}

export type NexumSkillRegistryUpdateEventData = {
  readonly change: "registered" | "refreshed" | "validated" | "unregistered" | "removed"
  readonly skillID: string
  readonly status?: NexumSkill["status"]
  readonly sourceKind?: NexumSkill["sourceKind"]
}

export type NexumSkillRegisterInput = {
  readonly name: string
  readonly path: string
}

export type NexumSkillUpdateInput = {
  readonly name: string
  readonly path: string
}

export type NexumSkillRefreshInput = {
  readonly name?: string
}

export type NexumSkillDeleteResult = {
  readonly id: string
  readonly deleted: true
}

export type NexumSkillSourceDeleteResult = {
  readonly id: string
  readonly deleted: true
  readonly sourceDeleted: true
}

export type NexumSessionState = {
  readonly session: NexumSession
  readonly canContinue: boolean
  readonly canCancel: boolean
  readonly pendingPermissions: readonly NexumPermission[]
  readonly pendingQuestions: readonly NexumQuestion[]
  readonly queuedPrompts?: readonly NexumPromptQueueItem[]
  /** 当前 Session 的持久化 Goal；旧服务可省略该字段。 */
  readonly goals?: readonly NexumGoal[]
  /** 当前 Session 的 capability digest pin 状态；旧服务可省略该字段。 */
  readonly capabilityPins?: readonly NexumSessionCapabilityPin[]
  /** Older clients may omit this field; current Runtime always returns it. */
  readonly recoveryRequired?: readonly NexumInteractionRecovery[]
  /** 当前活动执行阶段；旧服务或空闲 Session 可省略。 */
  readonly activity?: NexumRunActivity
  readonly task?: NexumTaskTimingSummary
  /** 当前 Session 的持久化编排摘要；父回合结束但子任务未完成时仍会保留。 */
  readonly orchestrations?: readonly NexumOrchestrationState[]
  readonly lastSequence: number
}

export type NexumExecutionRecovery = {
  readonly executionID: string
  readonly sessionID: string
  readonly mode: "prompt" | "continue" | "recovery"
  readonly status: "running" | "completed" | "failed" | "cancelled" | "recovery_waiting" | "recovery_exhausted"
  readonly attempt: number
  readonly maxAttempts: number
  readonly recoverable: boolean
  readonly createdAt: string
  readonly updatedAt: string
  readonly errorCode?: "not_continuable" | "attempt_limit" | "session_not_found" | "timeout"
  readonly task?: NexumTaskTimingSummary
}

export type NexumExecutionJournalEntry = {
  readonly journalID: string
  readonly sessionID: string
  readonly executionID: string
  readonly sequence: number
  readonly type:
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
  readonly occurredAt: string
  readonly data?: JsonObject
}

export type NexumExecutionJournal = {
  readonly executionID: string
  readonly sessionID: string
  readonly entries: readonly NexumExecutionJournalEntry[]
}

export type NexumEvent<T extends NexumEventType = NexumEventType> = {
  readonly eventID: string
  readonly runID: string
  readonly type: T
  readonly sessionID: string
  readonly sequence: number
  readonly occurredAt: string
  readonly requestId?: string
  readonly traceId?: string
  readonly workflowId?: string
  readonly data?: T extends keyof NexumEventDataByType ? NexumEventDataByType[T] : JsonObject
}

export type NexumModelProbe = {
  readonly text: "pass" | "skipped"
  readonly functionCalling: "pass" | "skipped"
}

export type NexumResponse<T> = NexumEnvelope<T>

/** 通知中心（Notification Center）协议契约；见 docs/superpowers/plans/2026-12-21-notification-center.md 第 2.3 节。 */
export const NEXUM_NOTIFICATION_CATEGORIES = ["session", "subagent", "workspace", "plugin", "system"] as const
export type NexumNotificationCategory = (typeof NEXUM_NOTIFICATION_CATEGORIES)[number]
export const NEXUM_NOTIFICATION_SEVERITIES = ["info", "success", "warning", "error"] as const
export type NexumNotificationSeverity = (typeof NEXUM_NOTIFICATION_SEVERITIES)[number]
export const NEXUM_NOTIFICATION_STATUSES = ["unread", "read"] as const
export type NexumNotificationStatus = (typeof NEXUM_NOTIFICATION_STATUSES)[number]
export const NEXUM_NOTIFICATION_DEFAULT_RECIPIENT = "local" as const
export const NEXUM_NOTIFICATION_RECIPIENT_HEADER = "x-nexum-recipient" as const
export const NEXUM_NOTIFICATION_DEFAULT_LIMIT = 20 as const
export const NEXUM_NOTIFICATION_MAX_LIMIT = 100 as const
/** 通知 SSE 端点的事件类型；与 NEXUM_EVENT_TYPES 相互独立，不并入运行时事件枚举。 */
export const NEXUM_NOTIFICATION_EVENT_TYPES = [
  "notification.created",
  "notification.updated",
  "notification.deleted",
  "notification.read_all",
] as const
export type NexumNotificationEventType = (typeof NEXUM_NOTIFICATION_EVENT_TYPES)[number]

export type NexumNotification = {
  readonly notificationID: string
  readonly recipientID: string
  readonly category: NexumNotificationCategory
  readonly severity: NexumNotificationSeverity
  readonly title: string
  readonly body: string
  readonly sessionID?: string
  readonly sourceType?: string
  readonly sourceID?: string
  readonly dedupeKey?: string
  readonly createdAt: string
  readonly updatedAt: string
  readonly readAt?: string
}

export type NexumNotificationCreateInput = {
  readonly recipientID?: string
  readonly category: NexumNotificationCategory
  readonly severity: NexumNotificationSeverity
  readonly title: string
  readonly body: string
  readonly sessionID?: string
  readonly sourceType?: string
  readonly sourceID?: string
  readonly dedupeKey?: string
}

export type NexumNotificationCreateResult = {
  /** 偏好抑制（mutedCategories/mutedSeverities）时为 null。 */
  readonly notification: NexumNotification | null
  readonly suppressed: boolean
}

export type NexumNotificationListQuery = {
  readonly status?: NexumNotificationStatus
  readonly category?: NexumNotificationCategory
  readonly severity?: NexumNotificationSeverity
  readonly sessionID?: string
  readonly cursor?: string
  readonly limit?: number
}

export type NexumNotificationPage = {
  readonly items: readonly NexumNotification[]
  readonly nextCursor?: string
  readonly unreadCount: number
  /** 满足筛选条件的记录总数，不受 cursor/limit 影响。 */
  readonly total: number
}

export type NexumNotificationUnreadCount = {
  readonly unreadCount: number
}

export type NexumNotificationPreference = {
  readonly recipientID: string
  readonly mutedCategories: readonly NexumNotificationCategory[]
  readonly mutedSeverities: readonly NexumNotificationSeverity[]
  readonly realtimeEnabled: boolean
  readonly updatedAt: string
}

export type NexumNotificationPreferenceUpdate = {
  readonly mutedCategories?: readonly NexumNotificationCategory[]
  readonly mutedSeverities?: readonly NexumNotificationSeverity[]
  readonly realtimeEnabled?: boolean
}

export type NexumNotificationMarkAllInput = {
  readonly category?: NexumNotificationCategory
  readonly severity?: NexumNotificationSeverity
  readonly sessionID?: string
}

export type NexumNotificationMarkAllResponse = {
  readonly updated: number
  readonly unreadCount: number
}

export type NexumNotificationDeleteResponse = {
  readonly notificationID: string
  readonly deleted: boolean
}

/** 通知 SSE 事件 data；4 类事件共用，未使用的字段省略。 */
export type NexumNotificationEventData = {
  readonly recipientID?: string
  readonly notification?: NexumNotification
  readonly notificationID?: string
  readonly updated?: number
  readonly unreadCount: number
  readonly occurredAt: string
}
export {
  NEXUM_AGENT_ADAPTER_ERROR_CODES,
  NEXUM_AGENT_AVAILABILITY_STATUSES,
  NEXUM_AGENT_BINDING_STATUSES,
  NEXUM_AGENT_CAPABILITIES,
  NEXUM_AGENT_DISPATCH_STATUSES,
  NEXUM_AGENT_DISPATCH_STRATEGIES,
  NEXUM_AGENT_EVENT_TYPES,
  NEXUM_AGENT_INBOX_MESSAGE_STATUSES,
  NEXUM_AGENT_INBOX_MESSAGE_TYPES,
  NEXUM_AGENT_RECOVERY_ACTIONS,
  NEXUM_AGENT_TRIGGER_KINDS,
  NEXUM_REVIEW_FEEDBACK_DELIVERY_STATUSES,
  NEXUM_REVIEW_FEEDBACK_SIDES,
  NEXUM_REVIEW_FEEDBACK_STATUSES,
  NEXUM_REVIEW_FEEDBACK_EVENT_TYPES,
  NEXUM_REVIEW_FEEDBACK_MAPPING_STATUSES,
  NEXUM_AGENT_PROTOCOL_VERSION,
  NEXUM_AGENT_ROLES,
  NEXUM_AGENT_TASK_STATUSES,
  NEXUM_AGENT_SELECTION_FALLBACK_POLICIES,
  NEXUM_AGENT_TRANSPORTS,
} from "./agent-runtime.ts"

export type {
  AgentAdapterError,
  AgentAdapterErrorCode,
  AgentArtifact,
  AgentArtifactCreatedEvent,
  AgentAvailabilityStatus,
  AgentBinding,
  AgentBindingStatus,
  AgentCancelledEvent,
  AgentCapability,
  AgentCheckpoint,
  AgentCompletedEvent,
  AgentDescriptor,
  AgentDispatch,
  AgentDispatchStatus,
  AgentDispatchStrategy,
  AgentDescriptorUpdate,
  AgentEvent,
  AgentEventBase,
  AgentEventInput,
  AgentExecutionInput,
  AgentEventType,
  AgentFailedEvent,
  AgentHeartbeatEvent,
  AgentHealthResponse,
  AgentInboxMessage,
  AgentInboxMessageStatus,
  AgentInboxMessageType,
  AgentInboxPayload,
  AgentMessageCompletedEvent,
  AgentMessageDeltaEvent,
  AgentMetadata,
  AgentPermissionRequestedEvent,
  AgentPermissionResolvedEvent,
  AgentPlanUpdatedEvent,
  AgentQuestionRequestedEvent,
  AgentQuestionResolvedEvent,
  AgentReasoningDeltaEvent,
  AgentRequirements,
  AgentRegistrationInput,
  AgentRecoveryAction,
  AgentRecoveryPlan,
  AgentReviewFeedback,
  AgentReviewFeedbackDelivery,
  AgentReviewFeedbackInput,
  AgentReviewFeedbackEvent,
  AgentReviewFeedbackLocation,
  AgentReviewFeedbackRemap,
  AgentRole,
  AgentRouteProposal,
  AgentScore,
  AgentScoreWeights,
  AgentSelectionCandidate,
  AgentSelectionFallbackPolicy,
  AgentSelectionPolicy,
  AgentSelectionResult,
  AgentPerformanceDimensions,
  AgentPerformanceRecord,
  AgentPerformanceSnapshot,
  AgentSessionIdentity,
  AgentSessionStatus,
  AgentRuntimeSession,
  AgentStartedEvent,
  AgentTask,
  AgentTaskSettlementSummary,
  AgentTaskRequirements,
  AgentTaskStatus,
  AgentTriggerInput,
  AgentTriggerKind,
  AgentTriggerRule,
  ReviewFeedbackDeliveryStatus,
  ReviewFeedbackSide,
  ReviewFeedbackStatus,
  ReviewFeedbackEventType,
  ReviewFeedbackMappingStatus,
  AgentToolCompletedEvent,
  AgentToolStartedEvent,
  AgentToolUpdatedEvent,
  AgentTransport,
} from "./agent-runtime.ts"

export {
  NEXUM_BROWSER_ACTION_STATUSES,
  NEXUM_BROWSER_ACTION_TYPES,
  NEXUM_BROWSER_ADAPTER_MODES,
  NEXUM_BROWSER_BACKENDS,
  NEXUM_BROWSER_CAPABILITIES,
  NEXUM_BROWSER_DIAGNOSTIC_KINDS,
  NEXUM_BROWSER_ERROR_CODES,
  NEXUM_BROWSER_EVENT_TYPES,
  NEXUM_BROWSER_LOGIN_STATUSES,
  NEXUM_BROWSER_LIMITS,
  NEXUM_BROWSER_PAGE_STATUSES,
  NEXUM_BROWSER_PROTOCOL_VERSION,
  NEXUM_BROWSER_REQUEST_METHODS,
  NEXUM_BROWSER_SESSION_STATUSES,
  NEXUM_BROWSER_TOOL_NAMES,
} from "./browser-runtime.ts"

export type {
  BrowserAction,
  BrowserAdapterDescriptor,
  BrowserAdapterMode,
  BrowserAdapterSelection,
  BrowserAdapterStatus,
  BrowserMcpScope,
  BrowserSelection,
  BrowserActionError,
  BrowserActionResult,
  BrowserActionStatus,
  BrowserActionType,
  BrowserArtifact,
  BrowserBackend,
  BrowserBackendDescriptor,
  BrowserCapability,
  BrowserConsoleMessage,
  BrowserDiagnostic,
  BrowserDiagnosticInput,
  BrowserDiagnosticKind,
  BrowserElementRef,
  BrowserErrorCode,
  BrowserEvent,
  BrowserEventBase,
  BrowserEventType,
  BrowserObservation,
  BrowserInspectBatchInput,
  BrowserInspectBatchItemResult,
  BrowserInspectBatchItemStatus,
  BrowserInspectBatchResult,
  BrowserObservationEvent,
  BrowserObserveInput,
  BrowserPage,
  BrowserPageCreateInput,
  BrowserPageEvent,
  BrowserPageStatus,
  BrowserLoginInput,
  BrowserLoginResult,
  BrowserLoginStatus,
  BrowserNetworkRequest,
  BrowserRequestInput,
  BrowserRequestMethod,
  BrowserRequestResult,
  BrowserSession,
  BrowserSessionCreateInput,
  BrowserSessionEvent,
  BrowserSessionStatus,
  BrowserToolName,
  BrowserWaitCondition,
} from "./browser-runtime.ts"

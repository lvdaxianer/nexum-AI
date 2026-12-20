/** Agent Runtime 公共协议的版本标识。 */
export const NEXUM_AGENT_PROTOCOL_VERSION = "nexum.agent.v1" as const

/** Agent 可以承担的业务角色。 */
export const NEXUM_AGENT_ROLES = [
  "orchestrator",
  "planner",
  "coder",
  "reviewer",
  "tester",
  "researcher",
  "operator",
  "general",
] as const

/** Runtime 用来进行硬约束过滤的能力集合。 */
export const NEXUM_AGENT_CAPABILITIES = [
  "text",
  "reasoning",
  "streaming",
  "tool_calling",
  "code_edit",
  "terminal",
  "diff",
  "plan",
  "question",
  "approval",
  "resume",
  "fork",
  "structured_events",
  "reactive_wakeup",
] as const

/** Agent 连接所处的可用性状态。 */
export const NEXUM_AGENT_AVAILABILITY_STATUSES = [
  "available",
  "degraded",
  "unavailable",
  "disabled",
] as const

/** 适配器与 Agent 之间的通信边界。 */
export const NEXUM_AGENT_TRANSPORTS = ["in_process", "local_process", "http", "rpc"] as const

/** Task 的持久化状态。 */
export const NEXUM_AGENT_TASK_STATUSES = [
  "pending",
  "ready",
  "running",
  "waiting",
  "completed",
  "failed",
  "blocked",
  "cancelled",
] as const

/** 一次 Dispatch 的持久化状态。 */
export const NEXUM_AGENT_DISPATCH_STATUSES = [
  "pending",
  "running",
  "waiting",
  "completed",
  "failed",
  "cancelled",
] as const

/** 多 Agent 执行策略。 */
export const NEXUM_AGENT_DISPATCH_STRATEGIES = ["single", "race", "ensemble"] as const

/** Agent 选择失败时允许的回退策略。 */
export const NEXUM_AGENT_SELECTION_FALLBACK_POLICIES = ["none", "best_eligible"] as const

/** Agent 之间可靠协作消息的业务类型。 */
export const NEXUM_AGENT_INBOX_MESSAGE_TYPES = ["ask", "reply", "dependency-ready", "control", "review-feedback"] as const

/** Durable Inbox 消息的消费状态。 */
export const NEXUM_AGENT_INBOX_MESSAGE_STATUSES = ["pending", "processing", "acked", "failed"] as const

/** Provider Session binding 的生命周期状态。 */
export const NEXUM_AGENT_BINDING_STATUSES = ["active", "disconnected", "closed", "unavailable"] as const

/** Provider Session 恢复动作；动作由 Core 决策，具体调用由 Adapter 执行。 */
export const NEXUM_AGENT_RECOVERY_ACTIONS = ["resume", "continue", "clean_retry", "provider_switch", "race"] as const

/** 外部触发器区分有人动作与状态变化，过滤规则对两者采用不同字段。 */
export const NEXUM_AGENT_TRIGGER_KINDS = ["actor_action", "state_change"] as const

/** Diff Review 反馈只能绑定到明确的 diff 侧。 */
export const NEXUM_REVIEW_FEEDBACK_SIDES = ["base", "head"] as const

/** Review 反馈在代码变化或 Agent 处理后的可见状态。 */
export const NEXUM_REVIEW_FEEDBACK_STATUSES = ["active", "stale", "ambiguous", "resolved"] as const

/** 反馈进入 Session/Task 消息边界后的投递状态。 */
export const NEXUM_REVIEW_FEEDBACK_DELIVERY_STATUSES = ["pending", "delivered", "failed"] as const

/** Review 反馈在 Runtime 与 ChatSurface 之间传播的事件类型。 */
export const NEXUM_REVIEW_FEEDBACK_EVENT_TYPES = [
  "review.feedback.created",
  "review.feedback.delivered",
  "review.feedback.delivery.failed",
  "review.feedback.status.changed",
] as const

/** 行号重映射结果只允许表达可靠匹配、失效或多候选三种状态。 */
export const NEXUM_REVIEW_FEEDBACK_MAPPING_STATUSES = ["active", "stale", "ambiguous"] as const

/** Agent 事件类型；适配器必须把厂商事件归一化到这些值。 */
export const NEXUM_AGENT_EVENT_TYPES = [
  "agent.started",
  "agent.message.delta",
  "agent.message.completed",
  "agent.reasoning.delta",
  "agent.tool.started",
  "agent.tool.updated",
  "agent.tool.completed",
  "agent.plan.updated",
  "agent.permission.requested",
  "agent.permission.resolved",
  "agent.question.requested",
  "agent.question.resolved",
  "agent.artifact.created",
  "agent.heartbeat",
  "agent.completed",
  "agent.failed",
  "agent.cancelled",
] as const

/** 适配器错误必须使用稳定代码，避免上游异常文本泄露到调用方。 */
export const NEXUM_AGENT_ADAPTER_ERROR_CODES = [
  "invalid_request",
  "not_configured",
  "authentication_failed",
  "authorization_denied",
  "unavailable",
  "protocol_error",
  "upstream_timeout",
  "rate_limited",
  "cancelled",
  "session_not_found",
  "resume_unavailable",
  "unsupported_capability",
  "duplicate_delivery",
  "upstream_failed",
] as const

export type AgentRole = (typeof NEXUM_AGENT_ROLES)[number]
export type AgentCapability = (typeof NEXUM_AGENT_CAPABILITIES)[number]
export type AgentAvailabilityStatus = (typeof NEXUM_AGENT_AVAILABILITY_STATUSES)[number]
export type AgentTransport = (typeof NEXUM_AGENT_TRANSPORTS)[number]
export type AgentTaskStatus = (typeof NEXUM_AGENT_TASK_STATUSES)[number]
export type AgentDispatchStatus = (typeof NEXUM_AGENT_DISPATCH_STATUSES)[number]
export type AgentDispatchStrategy = (typeof NEXUM_AGENT_DISPATCH_STRATEGIES)[number]
export type AgentSelectionFallbackPolicy = (typeof NEXUM_AGENT_SELECTION_FALLBACK_POLICIES)[number]
export type AgentInboxMessageType = (typeof NEXUM_AGENT_INBOX_MESSAGE_TYPES)[number]
export type AgentInboxMessageStatus = (typeof NEXUM_AGENT_INBOX_MESSAGE_STATUSES)[number]
export type AgentBindingStatus = (typeof NEXUM_AGENT_BINDING_STATUSES)[number]
export type AgentRecoveryAction = (typeof NEXUM_AGENT_RECOVERY_ACTIONS)[number]
export type AgentTriggerKind = (typeof NEXUM_AGENT_TRIGGER_KINDS)[number]
export type ReviewFeedbackSide = (typeof NEXUM_REVIEW_FEEDBACK_SIDES)[number]
export type ReviewFeedbackStatus = (typeof NEXUM_REVIEW_FEEDBACK_STATUSES)[number]
export type ReviewFeedbackDeliveryStatus = (typeof NEXUM_REVIEW_FEEDBACK_DELIVERY_STATUSES)[number]
export type ReviewFeedbackEventType = (typeof NEXUM_REVIEW_FEEDBACK_EVENT_TYPES)[number]
export type ReviewFeedbackMappingStatus = (typeof NEXUM_REVIEW_FEEDBACK_MAPPING_STATUSES)[number]
export type AgentEventType = (typeof NEXUM_AGENT_EVENT_TYPES)[number]
export type AgentAdapterErrorCode = (typeof NEXUM_AGENT_ADAPTER_ERROR_CODES)[number]

/** 只允许可安全序列化的元数据，禁止把凭证放入协议对象。 */
export type AgentMetadata = Readonly<Record<string, string | number | boolean | null>>

/** Agent 的能力、角色和连接描述，不包含凭证值。 */
export type AgentDescriptor = {
  readonly id: string
  readonly displayName: string
  readonly adapterID: string
  readonly protocolVersion: typeof NEXUM_AGENT_PROTOCOL_VERSION
  readonly roles: readonly AgentRole[]
  readonly capabilities: readonly AgentCapability[]
  readonly status: AgentAvailabilityStatus
  readonly transport?: AgentTransport
  readonly version?: string
  readonly endpoint?: string
  readonly authRef?: string
  readonly metadata?: AgentMetadata
}

/** 外部 Agent 注册请求；不允许携带凭证值，只能引用已配置的凭证。 */
export type AgentRegistrationInput = {
  readonly id: string
  readonly displayName: string
  readonly adapterID?: string
  readonly protocolVersion?: typeof NEXUM_AGENT_PROTOCOL_VERSION
  readonly roles: readonly AgentRole[]
  readonly capabilities: readonly AgentCapability[]
  readonly endpoint: string
  readonly authRef?: string
  readonly version?: string
  readonly metadata?: AgentMetadata
}

/** Agent Registry 可安全变更的运行时状态与能力快照。 */
export type AgentDescriptorUpdate = {
  readonly status?: AgentAvailabilityStatus
  readonly roles?: readonly AgentRole[]
  readonly capabilities?: readonly AgentCapability[]
}

/** Agent Registry 当前可观测的健康状态。 */
export type AgentHealthResponse = {
  readonly id: string
  readonly status: AgentAvailabilityStatus
  readonly capabilities: readonly AgentCapability[]
  readonly transport?: AgentTransport
  readonly checkedAt: string
  readonly source: "registry"
}

/** 调度器在选择 Agent 前使用的硬约束。 */
export type AgentRequirements = {
  readonly requiredRoles?: readonly AgentRole[]
  readonly requiredCapabilities: readonly AgentCapability[]
  readonly preferredRoles?: readonly AgentRole[]
  readonly preferredCapabilities?: readonly AgentCapability[]
}

/** 任务路由使用的要求集合，保留与 AgentRequirements 相同的协议形状。 */
export type AgentTaskRequirements = AgentRequirements

/** 任务选择时使用的策略配置。 */
export type AgentSelectionPolicy = {
  readonly fallback?: AgentSelectionFallbackPolicy
  readonly allowDegraded?: boolean
  readonly weights?: AgentScoreWeights
}

/** 选择评分各因素的权重。 */
export type AgentScoreWeights = {
  readonly role?: number
  readonly capability?: number
  readonly successRate?: number
  readonly latency?: number
  readonly retryRate?: number
  readonly cost?: number
  readonly preference?: number
}

/** 按角色、任务类型和项目维度记录 Agent 性能。 */
export type AgentPerformanceDimensions = {
  readonly agentID: string
  readonly role: AgentRole
  readonly taskType?: string
  readonly projectID?: string
}

/** 一次 Agent 执行的可聚合性能记录。 */
export type AgentPerformanceRecord = AgentPerformanceDimensions & {
  readonly outcome: "success" | "failure"
  readonly latencyMs: number
  readonly retries: number
  readonly costScore?: number
}

/** Selector 使用的性能快照。 */
export type AgentPerformanceSnapshot = AgentPerformanceDimensions & {
  readonly sampleCount: number
  readonly successRate: number
  readonly averageLatencyMs: number
  readonly retryRate: number
  readonly costScore?: number
}

/** 单个候选 Agent 的可解释评分。 */
export type AgentScore = {
  readonly agentID: string
  readonly total: number
  readonly factors: {
    readonly role: number
    readonly capability: number
    readonly successRate: number
    readonly latency: number
    readonly retryRate: number
    readonly cost: number
    readonly preference: number
  }
  readonly reasons: readonly string[]
}

/** Selector 对候选 Agent 的硬过滤和评分结果。 */
export type AgentSelectionCandidate = {
  readonly agentID: string
  readonly eligible: boolean
  readonly score?: AgentScore
  readonly rejectionReason?: string
}

/** Agent 选择的最终结果和解释信息。 */
export type AgentSelectionResult = {
  readonly selected: AgentDescriptor
  readonly score: AgentScore
  readonly candidates: readonly AgentSelectionCandidate[]
  readonly reason: string
  readonly fallbackUsed: boolean
}

/** Router 模型可以提出但不能直接执行的结构化路由意图。 */
export type AgentRouteProposal = {
  readonly agentID?: string
  readonly role?: AgentRole
  readonly requiredCapabilities?: readonly AgentCapability[]
  readonly reason?: string
}

/** 一次逻辑工作；它不等同于某个厂商的会话。 */
export type AgentTask = {
  readonly id: string
  readonly parentTaskID?: string
  readonly parentSessionID?: string
  readonly description: string
  readonly input: string
  readonly role: AgentRole
  readonly requirements: AgentRequirements
  readonly dependencyTaskIDs?: readonly string[]
  readonly strategy?: AgentDispatchStrategy
  readonly artifactIDs?: readonly string[]
  readonly status?: AgentTaskStatus
  readonly createdAt: string
  readonly deadlineAt?: string
  readonly metadata?: AgentMetadata
}

/** 一次执行尝试；同一个 Task 可以有多次 Dispatch。 */
export type AgentDispatch = {
  readonly id: string
  readonly taskID: string
  readonly agentID: string
  readonly strategy?: AgentDispatchStrategy
  readonly attempt: number
  readonly status: AgentDispatchStatus
  readonly createdAt: string
  readonly startedAt?: string
  readonly completedAt?: string
  readonly failureCode?: AgentAdapterErrorCode
}

/** 子 Task 结算回传父 Session 的安全摘要，不嵌入原始模型输出。 */
export type AgentTaskSettlementSummary = {
  readonly taskID: string
  readonly dispatchID: string
  readonly status: AgentTaskStatus
  readonly artifactIDs: readonly string[]
  readonly failureCode?: AgentAdapterErrorCode
}

/** Inbox 只允许安全、有限的结构化载荷，原始厂商输出应存为 Artifact 引用。 */
export type AgentInboxPayload = Readonly<Record<string, string | number | boolean | null | readonly string[]>>

/** Agent 协作消息的持久化记录。processing 状态通过 lease 支持崩溃恢复。 */
export type AgentInboxMessage = {
  readonly id: string
  readonly recipientTaskID: string
  readonly senderTaskID?: string
  readonly senderDispatchID?: string
  readonly type: AgentInboxMessageType
  readonly payload: AgentInboxPayload
  readonly sequence: number
  readonly idempotencyKey: string
  readonly status: AgentInboxMessageStatus
  readonly attempt: number
  readonly createdAt: string
  readonly availableAt: string
  readonly leaseUntil?: string
  readonly ackedAt?: string
  readonly failureCode?: string
}

/** Provider Session 恢复时使用的不透明 checkpoint 引用。 */
export type AgentCheckpoint = {
  readonly format: string
  readonly valueRef: string
  readonly digest?: string
}

/** 逻辑 Task 与厂商 Provider Session 的绑定。 */
export type AgentBinding = {
  readonly executionID?: string
  readonly dispatchID: string
  readonly taskID: string
  readonly agentID: string
  readonly providerSessionID: string
  readonly status: AgentBindingStatus
  readonly lastAcceptedInputID?: string
  readonly lastSettledTurnID?: string
  readonly checkpoint?: AgentCheckpoint
  readonly updatedAt: string
}

/** Core 交给 Adapter 的恢复计划；completed 永远为 false，终态由真实 Dispatch 结算产生。 */
export type AgentRecoveryPlan = {
  readonly action: AgentRecoveryAction
  readonly attempt: number
  readonly dispatchID: string
  readonly providerID: string
  readonly providerSessionID?: string
  readonly checkpointSummary?: string
  readonly completed: false
}

/** 外部事件进入 Runtime 前的安全、有限结构化输入。 */
export type AgentTriggerInput = {
  readonly deliveryID: string
  readonly source: string
  readonly eventType: string
  readonly actor?: string
  readonly subject?: string
  readonly from?: string
  readonly state?: string
  readonly occurredAt: string
  readonly payload: AgentMetadata
}

/** Webhook/事件规则只引用现有 Task，不允许隐式创建 Session。 */
export type AgentTriggerRule = {
  readonly id: string
  readonly kind: AgentTriggerKind
  readonly eventType: string
  readonly subject?: string
  readonly from?: string
  readonly targetTaskID: string
  readonly targetAgentID: string
  readonly reactiveWakeup: boolean
}

/** 创建行级 Review 反馈的输入；定位必须绑定到 base/head revision。 */
export type AgentReviewFeedbackInput = {
  readonly feedbackID: string
  readonly targetTaskID?: string
  readonly targetSessionID?: string
  readonly filePath: string
  readonly baseRevision: string
  readonly headRevision: string
  readonly startLine: number
  readonly endLine: number
  readonly side: ReviewFeedbackSide
  readonly body: string
  readonly context?: string
  readonly createdAt?: string
  readonly metadata?: AgentMetadata
}

/** 反馈的持久化视图；原始位置始终保留，便于 stale/ambiguous 展示。 */
export type AgentReviewFeedback = AgentReviewFeedbackInput & {
  readonly status: ReviewFeedbackStatus
  readonly createdAt: string
  readonly updatedAt: string
}

/** 反馈进入 Agent 消息边界的幂等投递记录。 */
export type AgentReviewFeedbackDelivery = {
  readonly feedbackID: string
  readonly targetTaskID?: string
  readonly targetSessionID?: string
  readonly idempotencyKey: string
  readonly status: ReviewFeedbackDeliveryStatus
  readonly attempt: number
  readonly deliveredAt?: string
  readonly failureCode?: string
}

/** ChatSurface 可直接消费的 Review 反馈事件，不要求读取 Core Store。 */
export type AgentReviewFeedbackEvent = {
  readonly eventID: string
  readonly type: ReviewFeedbackEventType
  readonly feedbackID: string
  readonly targetTaskID?: string
  readonly targetSessionID?: string
  readonly feedbackStatus: ReviewFeedbackStatus
  readonly deliveryStatus: ReviewFeedbackDeliveryStatus
  readonly occurredAt: string
}

export type AgentReviewFeedbackLocation = {
  readonly filePath: string
  readonly revision: string
  readonly startLine: number
  readonly endLine: number
  readonly side: ReviewFeedbackSide
}

/** 保留原始定位并显式表达新 revision 的映射结果。 */
export type AgentReviewFeedbackRemap = {
  readonly feedbackID: string
  readonly status: ReviewFeedbackMappingStatus
  readonly original: AgentReviewFeedbackLocation
  readonly mapped?: AgentReviewFeedbackLocation
  readonly candidates: readonly AgentReviewFeedbackLocation[]
}

/** Agent 产生的可引用结果，不要求把大块内容放入事件。 */
export type AgentArtifact = {
  readonly id: string
  readonly taskID: string
  readonly dispatchID?: string
  readonly kind: "text" | "diff" | "file" | "structured"
  readonly mediaType: string
  readonly contentRef: string
  readonly digest?: string
  readonly summary?: string
  readonly createdAt: string
}

/** 适配器返回的稳定错误摘要。 */
export type AgentAdapterError = {
  readonly code: AgentAdapterErrorCode
  readonly message: string
  readonly retryable: boolean
  readonly upstreamCode?: string
  readonly details?: AgentMetadata
}

/** 所有 Agent 事件共享的关联字段。 */
export type AgentEventBase = {
  readonly eventID: string
  readonly sequence: number
  readonly occurredAt: string
  readonly taskID: string
  readonly dispatchID: string
  readonly agentID: string
  readonly providerSessionID?: string
  readonly correlationID?: string
  readonly idempotencyKey?: string
}

/** AgentSession 的安全关联身份；由 Runtime 绑定，不由厂商事件覆盖。 */
export type AgentSessionIdentity = Pick<AgentEventBase, "taskID" | "dispatchID" | "agentID"> &
  Pick<AgentEventBase, "providerSessionID" | "correlationID">

/** Core 交给任意厂商适配器的统一执行输入；厂商特有参数放在适配器内部。 */
export type AgentExecutionInput = AgentSessionIdentity & {
  readonly text: string
  readonly workingDirectory?: string
  readonly attempt?: number
  readonly model?: string
  readonly reasoningEffort?: string
  readonly idempotencyKey?: string
  readonly checkpointSummary?: string
  readonly signal?: AbortSignal
}

/** 适配器向 Core 暴露的统一 Provider Session 端口。 */
export type AgentRuntimeSession = {
  readonly providerSessionID: string
  readonly binding: AgentBinding
  readonly events: AsyncIterable<AgentEvent>
  readonly resolvePermission: (requestID: string, decision: "allow" | "deny") => Promise<void>
  readonly resolveQuestion: (requestID: string, answer: string) => Promise<void>
  readonly interrupt: () => Promise<void>
  readonly close: () => Promise<void>
}

/** 适配器输出给 Runtime 的未归一化事件，不携带可伪造的任务关联字段。 */
export type AgentEventInput = {
  [Type in AgentEventType]: Omit<Extract<AgentEvent, { readonly type: Type }>, keyof AgentEventBase> & {
    readonly sourceEventID?: string
    readonly occurredAt?: string
  }
}[AgentEventType]

/** AgentSession 在唯一终态之后拒绝继续产生业务事件。 */
export type AgentSessionStatus = "active" | "completed" | "failed" | "cancelled"

/** Agent 启动事件。 */
export type AgentStartedEvent = AgentEventBase & {
  readonly type: "agent.started"
  readonly data: {
    readonly attempt: number
  }
}

/** 文本增量事件是 UI 和父 Agent 实时展示的统一入口。 */
export type AgentMessageDeltaEvent = AgentEventBase & {
  readonly type: "agent.message.delta"
  readonly data: {
    readonly messageID: string
    readonly delta: string
    readonly format: "plain" | "markdown"
  }
}

/** 文本消息完成事件用于建立消息的稳定边界。 */
export type AgentMessageCompletedEvent = AgentEventBase & {
  readonly type: "agent.message.completed"
  readonly data: {
    readonly messageID: string
    readonly contentRef?: string
  }
}

/** 推理增量事件与用户可见的文本增量分开。 */
export type AgentReasoningDeltaEvent = AgentEventBase & {
  readonly type: "agent.reasoning.delta"
  readonly data: {
    readonly messageID: string
    readonly delta: string
  }
}

/** 工具执行开始事件。 */
export type AgentToolStartedEvent = AgentEventBase & {
  readonly type: "agent.tool.started"
  readonly data: {
    readonly toolCallID: string
    readonly name: string
    readonly inputSummary?: string
  }
}

/** 工具执行过程事件。 */
export type AgentToolUpdatedEvent = AgentEventBase & {
  readonly type: "agent.tool.updated"
  readonly data: {
    readonly toolCallID: string
    readonly outputDelta?: string
    readonly status: "running" | "waiting" | "failed"
  }
}

/** 工具执行完成事件。 */
export type AgentToolCompletedEvent = AgentEventBase & {
  readonly type: "agent.tool.completed"
  readonly data: {
    readonly toolCallID: string
    readonly status: "completed" | "failed" | "cancelled"
    readonly outputRef?: string
  }
}

/** 计划更新事件只携带可展示的结构化摘要。 */
export type AgentPlanUpdatedEvent = AgentEventBase & {
  readonly type: "agent.plan.updated"
  readonly data: {
    readonly revision: number
    readonly summary: string
    readonly steps: readonly string[]
  }
}

/** 权限请求事件交由 Core 统一做策略判断。 */
export type AgentPermissionRequestedEvent = AgentEventBase & {
  readonly type: "agent.permission.requested"
  readonly data: {
    readonly requestID: string
    readonly scope: string
    readonly description: string
  }
}

/** 权限决策事件保持与请求的关联。 */
export type AgentPermissionResolvedEvent = AgentEventBase & {
  readonly type: "agent.permission.resolved"
  readonly data: {
    readonly requestID: string
    readonly decision: "allow" | "deny"
  }
}

/** Agent 向用户或父 Agent 提出的问题。 */
export type AgentQuestionRequestedEvent = AgentEventBase & {
  readonly type: "agent.question.requested"
  readonly data: {
    readonly questionID: string
    readonly prompt: string
    readonly options?: readonly string[]
  }
}

/** 问题回答事件。 */
export type AgentQuestionResolvedEvent = AgentEventBase & {
  readonly type: "agent.question.resolved"
  readonly data: {
    readonly questionID: string
    readonly answer: string
  }
}

/** 新结果引用事件。 */
export type AgentArtifactCreatedEvent = AgentEventBase & {
  readonly type: "agent.artifact.created"
  readonly data: {
    readonly artifact: AgentArtifact
  }
}

/** 心跳事件用于区分活跃 Agent 与无响应 Agent。 */
export type AgentHeartbeatEvent = AgentEventBase & {
  readonly type: "agent.heartbeat"
  readonly data: {
    readonly activity: "working" | "waiting" | "idle"
  }
}

/** 唯一的成功终态事件。 */
export type AgentCompletedEvent = AgentEventBase & {
  readonly type: "agent.completed"
  readonly data: {
    readonly result: "completed"
    readonly summary?: string
    readonly artifactIDs?: readonly string[]
  }
}

/** 失败终态事件携带稳定错误，不携带原始上游异常。 */
export type AgentFailedEvent = AgentEventBase & {
  readonly type: "agent.failed"
  readonly data: {
    readonly result: "failed"
    readonly error: AgentAdapterError
  }
}

/** 取消终态事件。 */
export type AgentCancelledEvent = AgentEventBase & {
  readonly type: "agent.cancelled"
  readonly data: {
    readonly result: "cancelled"
    readonly reason?: string
  }
}

/** 适配器向 Core 输出的完整事件联合。 */
export type AgentEvent =
  | AgentStartedEvent
  | AgentMessageDeltaEvent
  | AgentMessageCompletedEvent
  | AgentReasoningDeltaEvent
  | AgentToolStartedEvent
  | AgentToolUpdatedEvent
  | AgentToolCompletedEvent
  | AgentPlanUpdatedEvent
  | AgentPermissionRequestedEvent
  | AgentPermissionResolvedEvent
  | AgentQuestionRequestedEvent
  | AgentQuestionResolvedEvent
  | AgentArtifactCreatedEvent
  | AgentHeartbeatEvent
  | AgentCompletedEvent
  | AgentFailedEvent
  | AgentCancelledEvent

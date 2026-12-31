import {
  NEXUM_API_PREFIX,
  NEXUM_EXPERIMENTAL_API_PREFIX,
  NEXUM_PROTOCOL_VERSION,
  NEXUM_EVENT_GAP,
  type JsonObject,
  type NexumCapabilities,
  type NexumEnvelope,
  type NexumErrorPayload,
  type NexumEvent,
  type NexumEventCursor,
  type NexumImageAttachment,
  type NexumAttachmentResourceChunkResult,
  type NexumAttachmentResourceCreateInput,
  type NexumAttachmentResourceReadResult,
  type NexumAttachmentResourceRef,
  type NexumAttachmentResourceSearchResult,
  type NexumAttachmentLimits,
  type NexumModelConfig,
  type NexumModelConfigInput,
  type NexumModelDefinition,
  type NexumModelDefinitionInput,
  type NexumModelRegistry,
  type NexumModelProbe,
  type NexumProviderCatalog,
  type NexumLocaleInput,
  type NexumLocaleResponse,
  type NexumPermission,
  type NexumPermissionPolicyDeleteResult,
  type NexumPermissionPolicyList,
  type NexumPermissionPolicyRule,
  type NexumPermissionPolicyRuleInput,
  type NexumPermissionPolicyRuleUpdate,
  type NexumQuestion,
  type NexumInteraction,
  type NexumRolePrompt,
  type NexumRolePromptInput,
  type NexumResponse,
  type NexumSession,
  type NexumSessionCreateInput,
  type NexumSessionSkillSourceInput,
  type NexumSessionContinueInput,
  type NexumSessionModeInput,
  type NexumSessionGoalModeInput,
  type NexumGoal,
  type NexumGoalCreateInput,
  type NexumCapabilityManifest,
  type NexumSessionCapabilityPin,
  type NexumSessionModelInput,
  type NexumSessionModelUpdateInput,
  type NexumSessionDeleteResult,
  type NexumExecutionRecovery,
  type NexumExecutionJournal,
  type NexumSessionForkInput,
  type NexumSessionMessages,
  type NexumSessionPromptInput,
  type NexumSessionPromptResponse,
  type NexumPromptQueueItem,
  type NexumSessionUpdateInput,
  type NexumSessionState,
  type NexumTodoCreateRequest,
  type NexumTodoCreateResponse,
  type NexumWorkItem,
  type NexumWorkItemDetail,
  type NexumWorkspaceDetail,
  type NexumSkillDeleteResult,
  type NexumSkillSourceDeleteResult,
  type NexumSkillRegisterInput,
  type NexumSkillRefreshInput,
  type NexumSkillUpdateInput,
  type NexumSkill,
  type NexumSessionSkill,
  type NexumSessionSkillDisableResult,
  type NexumMcpServer,
  type NexumMcpServerScope,
  type NexumMcpServerInput,
  type NexumMcpServerUpdateInput,
  type NexumMcpCredentialStatus,
  type NexumMcpTool,
  type NexumMcpResource,
  type NexumMcpPrompt,
  type NexumMcpOAuthAttempt,
  type NexumMcpOAuthStartInput,
  type NexumMcpOAuthCompleteInput,
  type NexumPlugin,
  type NexumPluginActivationInput,
  type NexumPluginActivationResult,
  type NexumPluginDeactivationResult,
  type NexumPluginDetail,
  type NexumSubagentCatalogItem,
  type NexumSubagentDetail,
  type NexumSubagentActivationResponse,
  type NexumSubagentStartInput,
  type NexumSubagentPromptInput,
  type NexumSubagentCancelResponse,
  type NexumSubagentCloseResponse,
  type NexumSubagentResult,
  type NexumSubagentPermissionRequest,
  type NexumSubagentPermissionDecision,
  type NexumNotification,
  type NexumNotificationCreateInput,
  type NexumNotificationCreateResult,
  type NexumNotificationListQuery,
  type NexumNotificationPage,
  type NexumNotificationUnreadCount,
  type NexumNotificationPreference,
  type NexumNotificationPreferenceUpdate,
  type NexumNotificationMarkAllInput,
  type NexumNotificationMarkAllResponse,
  type NexumNotificationDeleteResponse,
  type AgentDescriptor,
  type AgentDescriptorUpdate,
  type AgentHealthResponse,
  type AgentRegistrationInput,
  type BrowserAction,
  type BrowserArtifact,
  type BrowserObservation,
  type BrowserPage,
  type BrowserPageCreateInput,
  type BrowserSession,
  type BrowserSessionCreateInput,
  type BrowserObserveInput,
} from "@nexum/protocol"

export { NEXUM_DEFAULT_LOCALE, NEXUM_SUPPORTED_LOCALES } from "@nexum/protocol"
export { NEXUM_DEFAULT_ATTACHMENT_LIMITS } from "@nexum/protocol"
export type { NexumAgentMode, NexumLocale, NexumPromptProfile } from "@nexum/protocol"
export type { NexumModelCatalog } from "@nexum/protocol"
export type { NexumAttachment } from "@nexum/protocol"
export type { NexumAttachmentResourceChunkResult, NexumAttachmentResourceCreateInput, NexumAttachmentResourceReadResult, NexumAttachmentResourceRef, NexumAttachmentResourceSearchResult } from "@nexum/protocol"
export type { NexumOrchestrationState, NexumOrchestrationTaskState, NexumOrchestrationTaskStatus } from "@nexum/protocol"

export type {
  NexumAttachmentLimits,
  JsonObject,
  NexumCapabilities,
  NexumEnvelope,
  NexumErrorPayload,
  NexumEvent,
  NexumModelConfig,
  NexumModelConfigInput,
  NexumModelDefinition,
  NexumModelDefinitionInput,
  NexumModelRegistry,
  NexumModelProbe,
  NexumProviderCatalog,
  NexumLocaleInput,
  NexumLocaleResponse,
  NexumMessage,
  NexumMessageToolCall,
  NexumImageAttachment,
  NexumPermission,
  NexumPermissionPolicyDeleteResult,
  NexumPermissionPolicyEffect,
  NexumPermissionPolicyList,
  NexumPermissionPolicyRule,
  NexumPermissionPolicyRuleInput,
  NexumPermissionPolicyRuleUpdate,
  NexumPermissionPolicyScope,
  NexumQuestion,
  NexumRolePrompt,
  NexumRolePromptInput,
  NexumResponse,
  NexumSession,
  NexumSessionCreateInput,
  NexumSessionSkillSourceInput,
  NexumSessionContinueInput,
  NexumSessionModeInput,
  NexumSessionGoalModeInput,
  NexumGoal,
  NexumGoalCreateInput,
  NexumCapabilityManifest,
  NexumSessionCapabilityPin,
  NexumSessionModelInput,
  NexumSessionModelUpdateInput,
  NexumSessionDeleteResult,
  NexumSessionForkInput,
  NexumExecutionRecovery,
  NexumExecutionJournal,
  NexumTaskTimingSummary,
  NexumSessionMessages,
  NexumSessionPromptInput,
  NexumSessionPromptResponse,
  NexumPromptQueueItem,
  NexumSessionUpdateInput,
  NexumSessionState,
  NexumTodoCreateRequest,
  NexumTodoCreateResponse,
  NexumWorkItem,
  NexumWorkItemDetail,
  NexumWorkspaceDetail,
  NexumWorkflowToolCatalog,
  NexumSkillMention,
  NexumSkillReference,
  NexumSkillDeleteResult,
  NexumSkillSourceDeleteResult,
  NexumSkillRegisterInput,
  NexumSkillRefreshInput,
  NexumSkillUpdateInput,
  NexumSkill,
  NexumSessionSkill,
  NexumSessionSkillDisableResult,
  NexumMcpServer,
  NexumMcpServerScope,
  NexumMcpServerInput,
  NexumMcpServerUpdateInput,
  NexumMcpCredentialStatus,
  NexumMcpTool,
  NexumMcpResource,
  NexumMcpPrompt,
  NexumMcpOAuthAttempt,
  NexumMcpOAuthStartInput,
  NexumMcpOAuthCompleteInput,
  NexumPlugin,
  NexumPluginActivationInput,
  NexumPluginActivationResult,
  NexumPluginDeactivationResult,
  NexumPluginDetail,
  NexumSubagentCatalogItem,
  NexumSubagentDetail,
  NexumSubagentActivationResponse,
  NexumSubagentStartInput,
  NexumSubagentPromptInput,
  NexumSubagentCancelResponse,
  NexumSubagentCloseResponse,
  NexumSubagentResult,
  NexumSubagentPermissionRequest,
  NexumSubagentPermissionDecision,
  BrowserAction,
  BrowserArtifact,
  BrowserObservation,
  BrowserPage,
  BrowserPageCreateInput,
  BrowserSession,
  BrowserSessionCreateInput,
  BrowserObserveInput,
} from "@nexum/protocol"
export type { NexumMcpTransport, NexumMcpErrorSummary } from "@nexum/protocol"

export type { NexumInteractionRecovery } from "@nexum/protocol"
export type { NexumInteraction } from "@nexum/protocol"

export type {
  NexumNotification,
  NexumNotificationCategory,
  NexumNotificationSeverity,
  NexumNotificationStatus,
  NexumNotificationCreateInput,
  NexumNotificationCreateResult,
  NexumNotificationListQuery,
  NexumNotificationPage,
  NexumNotificationUnreadCount,
  NexumNotificationPreference,
  NexumNotificationPreferenceUpdate,
  NexumNotificationMarkAllInput,
  NexumNotificationMarkAllResponse,
  NexumNotificationDeleteResponse,
  NexumNotificationEventData,
} from "@nexum/protocol"

export type NexumFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

export type NexumClientOptions = {
  readonly baseUrl?: string
  readonly fetch?: NexumFetch
}

export type NexumEventOptions = {
  readonly signal?: AbortSignal
  readonly afterSequence?: number
  readonly afterEventID?: string
  readonly headers?: Headers | ReadonlyArray<readonly [string, string]> | Record<string, string>
  readonly maxReconnects?: number
  readonly maxReconnectTimeMs?: number
  readonly reconnectBaseDelayMs?: number
  readonly reconnectMaxDelayMs?: number
  /** 短连接传输可在响应流结束时正常返回；默认继续重连。 */
  readonly closeOnStreamEnd?: boolean
  /** 事件 gap 时由调用方通过 state/messages 重建，并返回已恢复的最后 sequence。 */
  readonly onGap?: (input: {
    readonly sessionID: string
    readonly expectedSequence: number
    readonly receivedSequence: number
  }) => Promise<NexumEventRecovery | void>
}

/**
 * 事件 gap 恢复结果。
 *
 * number 表示快照覆盖的最高 sequence；terminal 表示快照已经是终态。
 */
export type NexumEventRecovery = number | { readonly sequence: number; readonly terminal?: boolean }

/**
 * 客户端可安全消费的结构化错误字段。
 */
export type NexumClientErrorDetails = {
  readonly code: string
  readonly type: string
  readonly message: string
  readonly retryable?: boolean
  readonly recoverable?: boolean
  readonly recoveryAction?: string
  readonly phase?: string
  readonly fingerprint?: string
  readonly diagnostics?: JsonObject
}

/**
 * 客户端可安全消费的 HTTP 错误。
 */
export class NexumClientError extends Error {
  readonly code: string
  readonly errorCode: string
  readonly data: JsonObject
  readonly error: NexumClientErrorDetails
  readonly diagnostics?: JsonObject

  constructor(
    readonly status: number,
    code: string,
    message: string,
    readonly traceId?: string,
    data?: JsonObject,
  ) {
    const safeData = sanitizeClientData(data) ?? {}
    const safeCode = safeClientIdentifier(code) ?? "NEXUM_HTTP_ERROR"
    const error = normalizeClientError(safeData.error, safeCode, message, status) ?? createFallbackClientError(safeCode, message, status)
    super(error.message)
    this.name = "NexumClientError"
    this.code = safeCode
    this.errorCode = safeCode
    this.error = error
    this.diagnostics = error.diagnostics
    this.data = { ...safeData, error }
  }
}

export const Nexum = {
  make(options: NexumClientOptions = {}) {
    const baseUrl = (options.baseUrl ?? "http://127.0.0.1:4097").replace(/\/$/, "")
    const fetcher = options.fetch ?? globalThis.fetch
    const request = <T>(path: string, init?: RequestInit) => requestJson<T>(fetcher, `${baseUrl}${NEXUM_API_PREFIX}${path}`, init)
    const experimentalRequest = <T>(path: string, init?: RequestInit) =>
      requestJson<T>(fetcher, `${baseUrl}${NEXUM_EXPERIMENTAL_API_PREFIX}${path}`, init)
    const attachmentPath = (sessionID: string, attachmentID?: string) =>
      `/session/${encodeURIComponent(sessionID)}/attachments${attachmentID ? `/${encodeURIComponent(attachmentID)}` : ""}`
    const promptSession = (input: { readonly sessionID: string } & NexumSessionPromptInput) =>
      request<NexumSessionPromptResponse>(`/session/${encodeURIComponent(input.sessionID)}/prompt`, {
        method: "POST",
        body: JSON.stringify({
          text: input.text,
          ...(input.idempotencyKey !== undefined ? { idempotencyKey: input.idempotencyKey } : {}),
          ...(input.skills ? { skills: input.skills } : {}),
          ...(input.attachments ? { attachments: input.attachments } : {}),
          ...(input.attachmentResources ? { attachmentResources: input.attachmentResources } : {}),
          ...(input.workflowId ? { workflowId: input.workflowId } : {}),
          ...(input.toolCatalog ? { toolCatalog: input.toolCatalog } : {}),
        }),
      })
    const messagesSession = (input: {
      readonly sessionID: string
      readonly before?: number
      readonly limit?: number
      readonly snapshotID?: string
    }) => {
      const query = new URLSearchParams()
      if (input.before !== undefined) query.set("before", String(input.before))
      if (input.limit !== undefined) query.set("limit", String(input.limit))
      if (input.snapshotID !== undefined) query.set("snapshot", input.snapshotID)
      const suffix = query.size > 0 ? `?${query.toString()}` : ""
      return request<NexumSessionMessages>(`/session/${encodeURIComponent(input.sessionID)}/messages${suffix}`)
    }
    const forkSession = (input: { readonly sessionID: string } & NexumSessionForkInput) =>
      request<NexumSession>(`/session/${encodeURIComponent(input.sessionID)}/fork`, {
        method: "POST",
        body: JSON.stringify({
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey }),
        }),
      })
    const continueSession = (input: { readonly sessionID: string } & NexumSessionContinueInput) =>
      request<NexumSessionPromptResponse>(`/session/${encodeURIComponent(input.sessionID)}/continue`, {
        method: "POST",
        body: JSON.stringify({
          ...(input.workflowId === undefined ? {} : { workflowId: input.workflowId }),
          ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey }),
        }),
      })

    return {
      capabilities: () => request<NexumCapabilities>("/capabilities"),
      notifications: {
        list: (query: NexumNotificationListQuery = {}) => {
          const search = new URLSearchParams()
          if (query.status !== undefined) search.set("status", query.status)
          if (query.category !== undefined) search.set("category", query.category)
          if (query.severity !== undefined) search.set("severity", query.severity)
          if (query.sessionID !== undefined) search.set("sessionID", query.sessionID)
          if (query.cursor !== undefined) search.set("cursor", query.cursor)
          if (query.limit !== undefined) search.set("limit", String(query.limit))
          const suffix = search.size > 0 ? `?${search.toString()}` : ""
          return request<NexumNotificationPage>(`/notifications${suffix}`)
        },
        unreadCount: () => request<NexumNotificationUnreadCount>("/notifications/unread-count"),
        preferences: () => request<NexumNotificationPreference>("/notifications/preferences"),
        updatePreferences: (input: NexumNotificationPreferenceUpdate) =>
          request<NexumNotificationPreference>("/notifications/preferences", {
            method: "PUT",
            body: JSON.stringify(input),
          }),
        create: (input: NexumNotificationCreateInput) =>
          request<NexumNotificationCreateResult>("/notifications", {
            method: "POST",
            body: JSON.stringify(input),
          }),
        markRead: (notificationID: string) =>
          request<NexumNotification>(`/notifications/${encodeURIComponent(notificationID)}/read`, { method: "POST" }),
        markUnread: (notificationID: string) =>
          request<NexumNotification>(`/notifications/${encodeURIComponent(notificationID)}/unread`, { method: "POST" }),
        markAllRead: (input?: NexumNotificationMarkAllInput) =>
          request<NexumNotificationMarkAllResponse>("/notifications/read-all", {
            method: "POST",
            ...(input === undefined ? {} : { body: JSON.stringify(input) }),
          }),
        remove: (notificationID: string) =>
          request<NexumNotificationDeleteResponse>(`/notifications/${encodeURIComponent(notificationID)}`, {
            method: "DELETE",
          }),
      },
      session: {
        prompt: promptSession,
        prompts: (input: { readonly sessionID: string }) =>
          request<readonly NexumPromptQueueItem[]>(`/session/${encodeURIComponent(input.sessionID)}/prompts`),
        steer: (input: { readonly sessionID: string; readonly text: string; readonly promptID?: string; readonly idempotencyKey?: string } & Pick<NexumSessionPromptInput, "skills" | "attachments" | "workflowId" | "toolCatalog">) =>
          request<NexumPromptQueueItem>(`/session/${encodeURIComponent(input.sessionID)}/steer`, {
            method: "POST",
            body: JSON.stringify({
              text: input.text,
              ...(input.promptID !== undefined ? { promptID: input.promptID } : {}),
              ...(input.skills ? { skills: input.skills } : {}),
              ...(input.attachments ? { attachments: input.attachments } : {}),
              ...(input.workflowId ? { workflowId: input.workflowId } : {}),
              ...(input.toolCatalog ? { toolCatalog: input.toolCatalog } : {}),
              ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
            }),
          }),
        cancelPrompt: (input: { readonly sessionID: string; readonly promptID: string; readonly idempotencyKey?: string }) =>
          request<NexumPromptQueueItem>(
            `/session/${encodeURIComponent(input.sessionID)}/prompt/${encodeURIComponent(input.promptID)}/cancel`,
            { method: "POST", body: JSON.stringify(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}) },
          ),
        messages: messagesSession,
        fork: forkSession,
        continue: continueSession,
        model: (input: { readonly sessionID: string } & NexumSessionModelInput) =>
          request<NexumSession>(`/session/${encodeURIComponent(input.sessionID)}/model`, {
            method: "PUT",
            body: JSON.stringify({ modelID: input.modelID }),
          }),
        models: (input: { readonly sessionID: string } & NexumSessionModelUpdateInput) =>
          request<NexumSession>(`/session/${encodeURIComponent(input.sessionID)}/models`, {
            method: "PATCH",
            body: JSON.stringify({
              ...(input.llm !== undefined ? { llm: input.llm } : {}),
              ...(input.multimodal !== undefined ? { multimodal: input.multimodal } : {}),
            }),
          }),
      },
      experimental: {
        nexum: {
          attachmentLimits: () => experimentalRequest<NexumAttachmentLimits>("/attachment-limits"),
          workItem: {
            createTodo: (input: NexumTodoCreateRequest) =>
              experimentalRequest<NexumTodoCreateResponse>("/work-items/todo", {
                method: "POST",
                body: JSON.stringify({
                  title: input.title,
                  ...(input.description === undefined ? {} : { description: input.description }),
                  ...(input.providerRef === undefined ? {} : { providerRef: input.providerRef }),
                  ...(input.sessionID === undefined ? {} : { sessionID: input.sessionID }),
                  ...(input.requestID === undefined ? {} : { requestID: input.requestID }),
                }),
              }),
            list: () => experimentalRequest<{ readonly workItems: readonly NexumWorkItem[] }>("/work-items"),
            get: (input: { readonly workItemID: string }) =>
              experimentalRequest<NexumWorkItemDetail>(`/work-items/${encodeURIComponent(input.workItemID)}`),
            events: (input: { readonly workItemID: string }, eventOptions: NexumEventOptions = {}) =>
              requestEvents(
                fetcher,
                workItemEventStreamUrl(baseUrl, input.workItemID, eventOptions.afterSequence),
                eventOptions,
                `work-item:${input.workItemID}`,
              ),
          },
          workspace: {
            get: (input: { readonly workspaceID: string }) =>
              experimentalRequest<NexumWorkspaceDetail>(`/workspaces/${encodeURIComponent(input.workspaceID)}`),
          },
          capabilities: {
            list: () => experimentalRequest<readonly NexumCapabilityManifest[]>('/capabilities/manifests'),
            register: (input: Omit<NexumCapabilityManifest, "createdAt" | "updatedAt">) =>
              experimentalRequest<NexumCapabilityManifest>('/capabilities/manifests', { method: "POST", body: JSON.stringify(input) }),
          },
          locale: {
            get: () => experimentalRequest<NexumLocaleResponse>("/locale"),
            update: (input: NexumLocaleInput) =>
              experimentalRequest<NexumLocaleResponse>("/locale", { method: "PUT", body: JSON.stringify(input) }),
          },
          browser: {
            listSessions: (input: { readonly sessionID: string }) =>
              experimentalRequest<readonly BrowserSession[]>(`/session/${encodeURIComponent(input.sessionID)}/browser`),
            createSession: (input: BrowserSessionCreateInput & { readonly sessionID: string }) =>
              experimentalRequest<BrowserSession>(`/session/${encodeURIComponent(input.sessionID)}/browser`, { method: "POST", body: JSON.stringify(input) }),
            getSession: (input: { readonly sessionID: string; readonly browserSessionID: string }) =>
              experimentalRequest<BrowserSession>(`/session/${encodeURIComponent(input.sessionID)}/browser/${encodeURIComponent(input.browserSessionID)}`),
            closeSession: (input: { readonly sessionID: string; readonly browserSessionID: string }) =>
              experimentalRequest<{ readonly closed: true; readonly browserSessionID: string }>(`/session/${encodeURIComponent(input.sessionID)}/browser/${encodeURIComponent(input.browserSessionID)}`, { method: "DELETE" }),
            createPage: (input: { readonly sessionID: string; readonly browserSessionID: string } & BrowserPageCreateInput) =>
              experimentalRequest<BrowserPage>(`/session/${encodeURIComponent(input.sessionID)}/browser/${encodeURIComponent(input.browserSessionID)}/page`, { method: "POST", body: JSON.stringify({ url: input.url, title: input.title }) }),
            observe: (input: { readonly sessionID: string; readonly browserSessionID: string; readonly pageID: string } & BrowserObserveInput) =>
              experimentalRequest<BrowserObservation>(`/session/${encodeURIComponent(input.sessionID)}/browser/${encodeURIComponent(input.browserSessionID)}/page/${encodeURIComponent(input.pageID)}/observe`, { method: "POST", body: JSON.stringify({ includeDOM: input.includeDOM, includeAccessibility: input.includeAccessibility, includeScreenshot: input.includeScreenshot }) }),
            act: (input: { readonly sessionID: string; readonly browserSessionID: string; readonly pageID: string } & BrowserAction) =>
              experimentalRequest<{ readonly actionID: string; readonly pageID: string; readonly status: string }>(`/session/${encodeURIComponent(input.sessionID)}/browser/${encodeURIComponent(input.browserSessionID)}/page/${encodeURIComponent(input.pageID)}/action`, { method: "POST", body: JSON.stringify(input) }),
            artifacts: (input: { readonly sessionID: string; readonly browserSessionID: string }) =>
              experimentalRequest<readonly BrowserArtifact[]>(`/session/${encodeURIComponent(input.sessionID)}/browser/${encodeURIComponent(input.browserSessionID)}/artifacts`),
          },
          agent: {
            list: () => experimentalRequest<readonly AgentDescriptor[]>("/agents"),
            get: (input: { readonly id: string }) =>
              experimentalRequest<AgentDescriptor>(`/agents/${encodeURIComponent(input.id)}`),
            register: (input: AgentRegistrationInput) =>
              experimentalRequest<AgentDescriptor>("/agents", { method: "POST", body: JSON.stringify(input) }),
            health: (input: { readonly id: string }) =>
              experimentalRequest<AgentHealthResponse>(`/agents/${encodeURIComponent(input.id)}/health`),
            update: (input: { readonly id: string } & AgentDescriptorUpdate) =>
              experimentalRequest<AgentDescriptor>(`/agents/${encodeURIComponent(input.id)}`, {
                method: "PATCH",
                body: JSON.stringify({
                  ...(input.status === undefined ? {} : { status: input.status }),
                  ...(input.roles === undefined ? {} : { roles: input.roles }),
                  ...(input.capabilities === undefined ? {} : { capabilities: input.capabilities }),
                }),
              }),
            enable: (input: { readonly id: string }) =>
              experimentalRequest<AgentDescriptor>(`/agents/${encodeURIComponent(input.id)}`, {
                method: "PATCH",
                body: JSON.stringify({ status: "available" }),
              }),
            disable: (input: { readonly id: string }) =>
              experimentalRequest<AgentDescriptor>(`/agents/${encodeURIComponent(input.id)}`, {
                method: "PATCH",
                body: JSON.stringify({ status: "disabled" }),
              }),
          },
          model: {
            get: () => request<NexumModelConfig | null>("/model"),
            update: (input: NexumModelConfigInput) =>
              request<NexumModelConfig>("/model", { method: "PUT", body: JSON.stringify(input) }),
            probe: (input: { readonly mode?: "text" | "function_calling" | "both" }) =>
              request<NexumModelProbe>("/model/probe", { method: "POST", body: JSON.stringify(input) }),
            catalog: () => request<NexumProviderCatalog>("/providers"),
          },
          models: {
            list: () => experimentalRequest<NexumModelRegistry>("/models"),
            upsert: (input: NexumModelDefinitionInput) =>
              experimentalRequest<NexumModelDefinition>("/models", { method: "PUT", body: JSON.stringify(input) }),
            setDefault: (input: { readonly id: string }) =>
              experimentalRequest<NexumModelDefinition>(`/models/${encodeURIComponent(input.id)}/default`, {
                method: "PUT",
              }),
          },
          rolePrompt: {
            get: () => request<NexumRolePrompt>("/role-prompt"),
            update: (input: NexumRolePromptInput) =>
              request<NexumRolePrompt>("/role-prompt", { method: "PUT", body: JSON.stringify(input) }),
            reset: () => request<NexumRolePrompt>("/role-prompt", { method: "DELETE" }),
          },
          permissionPolicy: {
            list: (input: { readonly sessionID?: string } = {}) => {
              const query = new URLSearchParams()
              if (input.sessionID !== undefined) query.set("sessionID", input.sessionID)
              const suffix = query.size > 0 ? `?${query.toString()}` : ""
              return request<NexumPermissionPolicyList>(`/permission/policy${suffix}`)
            },
            create: (input: NexumPermissionPolicyRuleInput) =>
              request<NexumPermissionPolicyRule>("/permission/policy", { method: "POST", body: JSON.stringify(input) }),
            update: (input: { readonly ruleID: string } & NexumPermissionPolicyRuleUpdate) =>
              request<NexumPermissionPolicyRule>(`/permission/policy/${encodeURIComponent(input.ruleID)}`, {
                method: "PUT",
                body: JSON.stringify({
                  ...(input.action !== undefined ? { action: input.action } : {}),
                  ...(input.resource !== undefined ? { resource: input.resource } : {}),
                  ...(input.effect !== undefined ? { effect: input.effect } : {}),
                }),
              }),
            remove: (input: { readonly ruleID: string }) =>
              request<NexumPermissionPolicyDeleteResult>(`/permission/policy/${encodeURIComponent(input.ruleID)}`, {
                method: "DELETE",
              }),
          },
          session: {
            create: (input: NexumSessionCreateInput) =>
              request<NexumSession>("/session", {
                method: "POST",
                body: JSON.stringify({
                  directory: input.directory,
                  ...(input.name === undefined ? {} : { name: input.name }),
                  ...(input.mode === undefined ? {} : { mode: input.mode }),
                  ...(input.sessionPrompt === undefined ? {} : { sessionPrompt: input.sessionPrompt }),
                  ...(input.sessionSkills === undefined ? {} : { sessionSkills: input.sessionSkills }),
                }),
              }),
            list: () => request<readonly NexumSession[]>("/session"),
            state: (input: { readonly sessionID: string }) => request<NexumSessionState>(`/session/${encodeURIComponent(input.sessionID)}/state`),
            recovery: (input: { readonly sessionID: string }) => request<readonly NexumExecutionRecovery[]>(`/session/${encodeURIComponent(input.sessionID)}/recovery`),
            interactions: (input: { readonly sessionID: string }) =>
              experimentalRequest<readonly NexumInteraction[]>(`/session/${encodeURIComponent(input.sessionID)}/interactions`),
            replayEvents: (input: { readonly sessionID: string; readonly afterSequence?: number; readonly limit?: number }) => {
              const query = new URLSearchParams()
              if (input.afterSequence !== undefined) query.set("afterSequence", String(input.afterSequence))
              if (input.limit !== undefined) query.set("limit", String(input.limit))
              const suffix = query.size > 0 ? `?${query.toString()}` : ""
              return experimentalRequest<{
                readonly events: readonly NexumEvent[]
                readonly cursor: NexumEventCursor
                readonly nextSequence: number
                readonly hasMore: boolean
              }>(`/session/${encodeURIComponent(input.sessionID)}/events${suffix}`)
            },
            capabilityPins: (input: { readonly sessionID: string }) => experimentalRequest<readonly NexumSessionCapabilityPin[]>(`/session/${encodeURIComponent(input.sessionID)}/capabilities`),
            pinCapability: (input: { readonly sessionID: string; readonly capabilityID: string }) =>
              experimentalRequest<NexumSessionCapabilityPin>(`/session/${encodeURIComponent(input.sessionID)}/capabilities/${encodeURIComponent(input.capabilityID)}`, { method: "POST" }),
            goals: (input: { readonly sessionID: string }) => experimentalRequest<readonly NexumGoal[]>(`/session/${encodeURIComponent(input.sessionID)}/goals`),
            goal: (input: { readonly sessionID: string; readonly goalID: string }) =>
              experimentalRequest<NexumGoal>(`/session/${encodeURIComponent(input.sessionID)}/goals/${encodeURIComponent(input.goalID)}`),
            createGoal: (input: { readonly sessionID: string } & NexumGoalCreateInput) =>
              experimentalRequest<NexumGoal>(`/session/${encodeURIComponent(input.sessionID)}/goals`, {
                method: "POST",
                body: JSON.stringify({ objective: input.objective, successCriteria: input.successCriteria }),
              }),
            updateGoal: (input: { readonly sessionID: string; readonly goalID: string; readonly progress?: string }) =>
              experimentalRequest<NexumGoal>(`/session/${encodeURIComponent(input.sessionID)}/goals/${encodeURIComponent(input.goalID)}`, {
                method: "PATCH",
                body: JSON.stringify({ ...(input.progress === undefined ? {} : { progress: input.progress }) }),
              }),
            pauseGoal: (input: { readonly sessionID: string; readonly goalID: string; readonly idempotencyKey?: string }) =>
              experimentalRequest<NexumGoal>(`/session/${encodeURIComponent(input.sessionID)}/goals/${encodeURIComponent(input.goalID)}/pause`, { method: "POST", body: JSON.stringify(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}) }),
            resumeGoal: (input: { readonly sessionID: string; readonly goalID: string; readonly executionID?: string; readonly idempotencyKey?: string }) =>
              experimentalRequest<NexumGoal>(`/session/${encodeURIComponent(input.sessionID)}/goals/${encodeURIComponent(input.goalID)}/resume`, {
                method: "POST",
                body: JSON.stringify({ ...(input.executionID === undefined ? {} : { executionID: input.executionID }), ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}) }),
              }),
            replaceGoal: (input: { readonly sessionID: string; readonly goalID: string; readonly idempotencyKey?: string } & NexumGoalCreateInput) =>
              experimentalRequest<NexumGoal>(`/session/${encodeURIComponent(input.sessionID)}/goals/${encodeURIComponent(input.goalID)}/replace`, {
                method: "POST",
                body: JSON.stringify({ objective: input.objective, successCriteria: input.successCriteria, ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}) }),
              }),
            verifyGoal: (input: { readonly sessionID: string; readonly goalID: string; readonly passed: boolean; readonly summary: string; readonly evidence?: readonly string[] }) =>
              experimentalRequest<NexumGoal>(`/session/${encodeURIComponent(input.sessionID)}/goals/${encodeURIComponent(input.goalID)}/verify`, {
                method: "POST",
                body: JSON.stringify({ passed: input.passed, summary: input.summary, ...(input.evidence ? { evidence: input.evidence } : {}) }),
              }),
            cancelGoal: (input: { readonly sessionID: string; readonly goalID: string; readonly idempotencyKey?: string }) =>
              experimentalRequest<NexumGoal>(`/session/${encodeURIComponent(input.sessionID)}/goals/${encodeURIComponent(input.goalID)}/cancel`, { method: "POST", body: JSON.stringify(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}) }),
            journal: (input: { readonly sessionID: string; readonly executionID: string }) =>
              experimentalRequest<NexumExecutionJournal>(
                `/session/${encodeURIComponent(input.sessionID)}/executions/${encodeURIComponent(input.executionID)}/journal`,
              ),
            messages: (input: {
              readonly sessionID: string
              readonly before?: number
              readonly limit?: number
              readonly snapshotID?: string
            }) => {
              const query = new URLSearchParams()
              if (input.before !== undefined) query.set("before", String(input.before))
              if (input.limit !== undefined) query.set("limit", String(input.limit))
              if (input.snapshotID !== undefined) query.set("snapshot", input.snapshotID)
              const suffix = query.size > 0 ? `?${query.toString()}` : ""
              return experimentalRequest<NexumSessionMessages>(
                `/session/${encodeURIComponent(input.sessionID)}/messages${suffix}`,
              )
            },
            attachment: (input: { readonly sessionID: string; readonly messageIndex: number; readonly attachmentIndex?: number }) =>
              experimentalRequest<NexumImageAttachment>(
                `/session/${encodeURIComponent(input.sessionID)}/messages/${input.messageIndex}/attachments/${input.attachmentIndex ?? 0}`,
              ),
            update: (input: { readonly sessionID: string } & NexumSessionUpdateInput) =>
              request<NexumSession>(`/session/${encodeURIComponent(input.sessionID)}`, {
                method: "PUT",
                body: JSON.stringify({
                  ...(input.name !== undefined ? { name: input.name } : {}),
                  ...(input.sessionPrompt !== undefined ? { sessionPrompt: input.sessionPrompt } : {}),
                }),
              }),
            setMode: (input: { readonly sessionID: string } & NexumSessionModeInput) =>
              request<NexumSession>(`/session/${encodeURIComponent(input.sessionID)}/mode`, {
                method: "PUT",
                body: JSON.stringify({ mode: input.mode }),
              }),
            setGoalMode: (input: { readonly sessionID: string } & NexumSessionGoalModeInput) =>
              request<NexumSession>(`/session/${encodeURIComponent(input.sessionID)}/goal-mode`, {
                method: "PUT",
                body: JSON.stringify({ enabled: input.enabled }),
              }),
            model: (input: { readonly sessionID: string } & NexumSessionModelInput) =>
              request<NexumSession>(`/session/${encodeURIComponent(input.sessionID)}/model`, {
                method: "PUT",
                body: JSON.stringify({ modelID: input.modelID }),
              }),
            models: (input: { readonly sessionID: string } & NexumSessionModelUpdateInput) =>
              request<NexumSession>(`/session/${encodeURIComponent(input.sessionID)}/models`, {
                method: "PATCH",
                body: JSON.stringify({
                  ...(input.llm !== undefined ? { llm: input.llm } : {}),
                  ...(input.multimodal !== undefined ? { multimodal: input.multimodal } : {}),
                }),
              }),
            attachments: {
              create: (input: NexumAttachmentResourceCreateInput & { readonly sessionID: string; readonly idempotencyKey?: string }) =>
                experimentalRequest<NexumAttachmentResourceRef>(attachmentPath(input.sessionID), {
                  method: "POST",
                  ...(input.idempotencyKey ? { headers: { "idempotency-key": input.idempotencyKey } } : {}),
                  body: JSON.stringify({ name: input.name, mime: input.mime, sizeBytes: input.sizeBytes, ...(input.sha256 ? { sha256: input.sha256 } : {}) }),
                }),
              chunk: (input: { readonly sessionID: string; readonly attachmentID: string; readonly chunkIndex: number; readonly bytes: Uint8Array; readonly checksum?: string }) =>
                experimentalRequest<NexumAttachmentResourceChunkResult>(`${attachmentPath(input.sessionID, input.attachmentID)}/chunks/${input.chunkIndex}`, {
                  method: "PUT",
                  headers: { "content-type": "application/octet-stream", ...(input.checksum ? { "x-chunk-sha256": input.checksum } : {}) },
                  body: input.bytes.slice().buffer as ArrayBuffer,
                }),
              complete: (input: { readonly sessionID: string; readonly attachmentID: string; readonly sha256?: string }) =>
                experimentalRequest<NexumAttachmentResourceRef>(`${attachmentPath(input.sessionID, input.attachmentID)}/complete`, {
                  method: "POST",
                  body: JSON.stringify(input.sha256 ? { sha256: input.sha256 } : {}),
                }),
              status: (input: { readonly sessionID: string; readonly attachmentID: string }) =>
                experimentalRequest<NexumAttachmentResourceRef>(attachmentPath(input.sessionID, input.attachmentID)),
              cancel: (input: { readonly sessionID: string; readonly attachmentID: string }) =>
                experimentalRequest<NexumAttachmentResourceRef>(attachmentPath(input.sessionID, input.attachmentID), { method: "DELETE" }),
              search: (input: { readonly sessionID: string; readonly attachmentID: string; readonly query: string; readonly limit?: number; readonly maxChars?: number }) =>
                experimentalRequest<readonly NexumAttachmentResourceSearchResult[]>(`${attachmentPath(input.sessionID, input.attachmentID)}/search`, {
                  method: "POST",
                  body: JSON.stringify({ query: input.query, ...(input.limit === undefined ? {} : { limit: input.limit }), ...(input.maxChars === undefined ? {} : { maxChars: input.maxChars }) }),
                }),
              read: (input: { readonly sessionID: string; readonly attachmentID: string; readonly path: string; readonly startLine?: number; readonly endLine?: number; readonly maxChars?: number }) => {
                const query = new URLSearchParams({ path: input.path })
                if (input.startLine !== undefined) query.set("startLine", String(input.startLine))
                if (input.endLine !== undefined) query.set("endLine", String(input.endLine))
                if (input.maxChars !== undefined) query.set("maxChars", String(input.maxChars))
                return experimentalRequest<NexumAttachmentResourceReadResult>(`${attachmentPath(input.sessionID, input.attachmentID)}/read?${query.toString()}`)
              },
            },
            delete: (input: { readonly sessionID: string }) =>
              request<NexumSessionDeleteResult>(`/session/${encodeURIComponent(input.sessionID)}`, { method: "DELETE" }),
            fork: (input: { readonly sessionID: string } & NexumSessionForkInput) =>
              experimentalRequest<NexumSession>(`/session/${encodeURIComponent(input.sessionID)}/fork`, {
                method: "POST",
                body: JSON.stringify({
                  ...(input.name === undefined ? {} : { name: input.name }),
                  ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey }),
                }),
              }),
            prompt: promptSession,
            continue: (input: { readonly sessionID: string } & NexumSessionContinueInput) =>
              experimentalRequest<NexumSessionPromptResponse>(`/session/${encodeURIComponent(input.sessionID)}/continue`, {
                method: "POST",
                body: JSON.stringify({
                  ...(input.workflowId === undefined ? {} : { workflowId: input.workflowId }),
                  ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey }),
                }),
              }),
            cancel: (input: { readonly sessionID: string }) =>
              request<{ readonly status: "cancelled" }>(`/session/${encodeURIComponent(input.sessionID)}/cancel`, { method: "POST" }),
            skills: {
              list: (input: { readonly sessionID: string }) =>
                request<readonly NexumSessionSkill[]>(`/session/${encodeURIComponent(input.sessionID)}/skills`),
              detail: (input: { readonly sessionID: string; readonly name: string }) =>
                request<NexumSessionSkill>(`/session/${encodeURIComponent(input.sessionID)}/skills/${encodeURIComponent(input.name)}`),
              refresh: (input: { readonly sessionID: string; readonly name?: string }) =>
                request<readonly NexumSkill[]>(`/session/${encodeURIComponent(input.sessionID)}/skills/refresh`, {
                  method: "POST",
                  body: JSON.stringify(input.name === undefined ? {} : { name: input.name }),
                }),
              enable: (input: { readonly sessionID: string; readonly name: string }) =>
                request<NexumSessionSkill>(
                  `/session/${encodeURIComponent(input.sessionID)}/skills/${encodeURIComponent(input.name)}`,
                  { method: "PUT", body: "{}" },
                ),
              add: (input: { readonly sessionID: string } & NexumSessionSkillSourceInput) =>
                request<NexumSessionSkill>(`/session/${encodeURIComponent(input.sessionID)}/skills`, {
                  method: "POST",
                  body: JSON.stringify({ name: input.name, ...(input.path ? { path: input.path } : {}) }),
                }),
              addMany: (input: { readonly sessionID: string; readonly skills: readonly NexumSessionSkillSourceInput[] }) =>
                request<readonly NexumSessionSkill[]>(`/session/${encodeURIComponent(input.sessionID)}/skills`, {
                  method: "POST",
                  body: JSON.stringify(input.skills),
                }),
              update: (input: { readonly sessionID: string; readonly name: string; readonly path: string }) =>
                request<NexumSessionSkill>(`/session/${encodeURIComponent(input.sessionID)}/skills/${encodeURIComponent(input.name)}`, {
                  method: "PATCH",
                  body: JSON.stringify({ name: input.name, path: input.path }),
                }),
              disable: (input: { readonly sessionID: string; readonly name: string }) =>
                request<NexumSessionSkillDisableResult>(
                  `/session/${encodeURIComponent(input.sessionID)}/skills/${encodeURIComponent(input.name)}`,
                  { method: "DELETE" },
                ),
            },
            events: (input: { readonly sessionID: string }, eventOptions: NexumEventOptions = {}) =>
              requestEvents(
                fetcher,
                eventStreamUrl(baseUrl, input.sessionID, eventOptions.afterSequence),
                eventOptions,
                input.sessionID,
              ),
            permission: {
              list: (input: { readonly sessionID: string }) =>
                request<readonly NexumPermission[]>(`/session/${encodeURIComponent(input.sessionID)}/permission`),
              reply: (input: { readonly sessionID: string; readonly requestID: string; readonly decision: "allow_once" | "allow_always" | "deny"; readonly idempotencyKey?: string }) =>
                request<{ readonly status: "approved" | "denied" }>(
                  `/session/${encodeURIComponent(input.sessionID)}/permission/${encodeURIComponent(input.requestID)}/reply`,
                  { method: "POST", body: JSON.stringify({ decision: input.decision, ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}) }) },
                ),
            },
            question: {
              list: (input: { readonly sessionID: string }) =>
                request<readonly NexumQuestion[]>(`/session/${encodeURIComponent(input.sessionID)}/question`),
              reply: (input: { readonly sessionID: string; readonly requestID: string; readonly answers: readonly (readonly string[])[]; readonly idempotencyKey?: string }) =>
                request<{ readonly status: "answered" }>(
                  `/session/${encodeURIComponent(input.sessionID)}/question/${encodeURIComponent(input.requestID)}/reply`,
                  { method: "POST", body: JSON.stringify({ answers: input.answers, ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}) }) },
                ),
              cancel: (input: { readonly sessionID: string; readonly requestID: string }) =>
                request<{ readonly status: "cancelled" }>(
                  `/session/${encodeURIComponent(input.sessionID)}/question/${encodeURIComponent(input.requestID)}/cancel`,
                  { method: "POST" },
                ),
            },
          },
          subagent: {
            list: (input: { readonly parentSessionID: string }) =>
              experimentalRequest<{ readonly parentSessionID: string; readonly subagents: readonly NexumSubagentCatalogItem[] }>(
                `/session/${encodeURIComponent(input.parentSessionID)}/subagents`,
              ),
            detail: (input: { readonly parentSessionID: string; readonly childSessionID: string }) =>
              experimentalRequest<NexumSubagentDetail>(
                `/session/${encodeURIComponent(input.parentSessionID)}/subagents/${encodeURIComponent(input.childSessionID)}`,
              ),
            start: (input: { readonly parentSessionID: string } & NexumSubagentStartInput) =>
              experimentalRequest<NexumSubagentActivationResponse>(
                `/session/${encodeURIComponent(input.parentSessionID)}/subagents`,
                {
                  method: "POST",
                  body: JSON.stringify({
                    kind: input.kind,
                    name: input.name,
                    text: input.text,
                    ...(input.label === undefined ? {} : { label: input.label }),
                    ...(input.mode === undefined ? {} : { mode: input.mode }),
                    ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey }),
                  }),
                },
              ),
            prompt: (input: { readonly parentSessionID: string; readonly childSessionID: string } & NexumSubagentPromptInput) =>
              experimentalRequest<NexumSubagentActivationResponse>(
                `/session/${encodeURIComponent(input.parentSessionID)}/subagents/${encodeURIComponent(input.childSessionID)}/prompt`,
                {
                  method: "POST",
                  body: JSON.stringify({ text: input.text, ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey }) }),
                },
              ),
            cancel: (input: { readonly parentSessionID: string; readonly childSessionID: string }) =>
              experimentalRequest<NexumSubagentCancelResponse>(
                `/session/${encodeURIComponent(input.parentSessionID)}/subagents/${encodeURIComponent(input.childSessionID)}/cancel`,
                { method: "POST" },
              ),
            close: (input: { readonly parentSessionID: string; readonly childSessionID: string }) =>
              experimentalRequest<NexumSubagentCloseResponse>(
                `/session/${encodeURIComponent(input.parentSessionID)}/subagents/${encodeURIComponent(input.childSessionID)}/close`,
                { method: "POST" },
              ),
            result: (input: { readonly parentSessionID: string; readonly childSessionID: string }) =>
              experimentalRequest<NexumSubagentResult>(
                `/session/${encodeURIComponent(input.parentSessionID)}/subagents/${encodeURIComponent(input.childSessionID)}/result`,
              ),
            permissions: {
              list: (input: { readonly parentSessionID: string; readonly childSessionID: string }) =>
                experimentalRequest<readonly NexumSubagentPermissionRequest[]>(
                  `/session/${encodeURIComponent(input.parentSessionID)}/subagents/${encodeURIComponent(input.childSessionID)}/permissions`,
                ),
              reply: (input: {
                readonly parentSessionID: string
                readonly childSessionID: string
                readonly requestID: string
                readonly decision: NexumSubagentPermissionDecision
              }) =>
                experimentalRequest<{ readonly parentSessionID: string; readonly childSessionID: string; readonly requestID: string; readonly decision: NexumSubagentPermissionDecision; readonly status: "approved" | "denied" }>(
                  `/session/${encodeURIComponent(input.parentSessionID)}/subagents/${encodeURIComponent(input.childSessionID)}/permissions/${encodeURIComponent(input.requestID)}/reply`,
                  { method: "POST", body: JSON.stringify({ decision: input.decision }) },
                ),
            },
          },
          skill: {
            list: () => request<readonly NexumSkill[]>("/skills"),
            detail: (input: { readonly name: string }) =>
              request<NexumSkill>(`/skills/${encodeURIComponent(input.name)}`),
            update: (input: NexumSkillUpdateInput) =>
              request<NexumSkill>(`/skills/${encodeURIComponent(input.name)}`, { method: "PUT", body: JSON.stringify(input) }),
            register: (input: NexumSkillRegisterInput) =>
              request<NexumSkill>("/skills/register", { method: "POST", body: JSON.stringify(input) }),
            registerMany: (input: readonly NexumSkillRegisterInput[]) =>
              request<readonly NexumSkill[]>("/skills/register", { method: "POST", body: JSON.stringify(input) }),
            refresh: (input: NexumSkillRefreshInput = {}) =>
              request<readonly NexumSkill[]>("/skills/refresh", { method: "POST", body: JSON.stringify(input) }),
            validate: (input: { readonly name?: string } = {}) =>
              request<{ readonly valid: boolean; readonly data: readonly NexumSkill[] }>("/skills/validate", {
                method: "POST",
                body: JSON.stringify(input),
              }),
            unregister: (input: { readonly name: string }) =>
              request<NexumSkillDeleteResult>(`/skills/${encodeURIComponent(input.name)}`, { method: "DELETE" }),
            remove: (input: { readonly name: string }) =>
              request<NexumSkillSourceDeleteResult>(`/skills/${encodeURIComponent(input.name)}/source`, { method: "DELETE" }),
          },
          plugin: {
            list: () => request<readonly NexumPlugin[]>("/plugins"),
            detail: (input: { readonly id: string }) =>
              request<NexumPluginDetail>(`/plugins/${encodeURIComponent(input.id)}`),
            activate: (input: NexumPluginActivationInput & { readonly id: string }) =>
              request<NexumPluginActivationResult>(`/plugins/${encodeURIComponent(input.id)}/activate`, {
                method: "POST",
                body: JSON.stringify({ sessionID: input.sessionID, ...(input.source ? { source: input.source } : {}) }),
              }),
            deactivate: (input: { readonly id: string; readonly sessionID: string }) =>
              request<NexumPluginDeactivationResult>(`/plugins/${encodeURIComponent(input.id)}/deactivate`, {
                method: "POST",
                body: JSON.stringify({ sessionID: input.sessionID }),
              }),
          },
          mcp: {
            list: (input?: { readonly scope?: NexumMcpServerScope }) => experimentalRequest<readonly NexumMcpServer[]>(`/mcp${mcpScopeQuery(input?.scope)}`),
            add: (input: NexumMcpServerInput) =>
              experimentalRequest<NexumMcpServer>("/mcp", { method: "POST", body: JSON.stringify(input) }),
            update: (input: { readonly id: string; readonly disabled: boolean; readonly scope?: NexumMcpServerScope }) =>
              experimentalRequest<NexumMcpServer>(`/mcp/${encodeURIComponent(input.id)}${mcpScopeQuery(input.scope)}`, {
                method: "PATCH",
                body: JSON.stringify({ disabled: input.disabled } satisfies NexumMcpServerUpdateInput),
              }),
            connect: (input: { readonly id: string; readonly scope?: NexumMcpServerScope }) =>
              experimentalRequest<NexumMcpServer>(`/mcp/${encodeURIComponent(input.id)}/connect${mcpScopeQuery(input.scope)}`, { method: "POST", body: "{}" }),
            disconnect: (input: { readonly id: string; readonly scope?: NexumMcpServerScope }) =>
              experimentalRequest<NexumMcpServer>(`/mcp/${encodeURIComponent(input.id)}/disconnect${mcpScopeQuery(input.scope)}`, { method: "POST", body: "{}" }),
            remove: (input: { readonly id: string; readonly scope?: NexumMcpServerScope }) =>
              experimentalRequest<{ readonly id: string; readonly deleted: true }>(`/mcp/${encodeURIComponent(input.id)}${mcpScopeQuery(input.scope)}`, { method: "DELETE" }),
            tools: (input: { readonly id: string; readonly scope?: NexumMcpServerScope }) =>
              experimentalRequest<readonly NexumMcpTool[]>(`/mcp/${encodeURIComponent(input.id)}/tools${mcpScopeQuery(input.scope)}`),
            credentialStatus: (input: { readonly id: string; readonly scope?: NexumMcpServerScope }) =>
              experimentalRequest<NexumMcpCredentialStatus>(`/mcp/${encodeURIComponent(input.id)}/credential-status${mcpScopeQuery(input.scope)}`),
            resources: (input: { readonly id: string; readonly scope?: NexumMcpServerScope }) =>
              experimentalRequest<readonly NexumMcpResource[]>(`/mcp/${encodeURIComponent(input.id)}/resources${mcpScopeQuery(input.scope)}`),
            prompts: (input: { readonly id: string; readonly scope?: NexumMcpServerScope }) =>
              experimentalRequest<readonly NexumMcpPrompt[]>(`/mcp/${encodeURIComponent(input.id)}/prompts${mcpScopeQuery(input.scope)}`),
            authorize: (input: NexumMcpOAuthStartInput) =>
              experimentalRequest<NexumMcpOAuthAttempt>(`/mcp/${encodeURIComponent(input.id)}/oauth/authorize${mcpScopeQuery(input.scope)}`, {
                method: "POST",
                body: JSON.stringify(input.url ? { url: input.url } : {}),
              }),
            authorizationStatus: (input: { readonly attemptID: string }) =>
              experimentalRequest<NexumMcpOAuthAttempt>(`/mcp/oauth/${encodeURIComponent(input.attemptID)}`),
            completeAuthorization: (input: { readonly attemptID: string; readonly redirectUrl: string }) =>
              experimentalRequest<NexumMcpOAuthAttempt>(`/mcp/oauth/${encodeURIComponent(input.attemptID)}/complete`, {
                method: "POST",
                body: JSON.stringify({ redirectUrl: input.redirectUrl } satisfies NexumMcpOAuthCompleteInput),
              }),
            cancelAuthorization: (input: { readonly attemptID: string }) =>
              experimentalRequest<NexumMcpOAuthAttempt>(`/mcp/oauth/${encodeURIComponent(input.attemptID)}/cancel`, {
                method: "POST",
                body: "{}",
              }),
          },
        },
      },
    }
  },
}

function mcpScopeQuery(scope?: NexumMcpServerScope): string {
  if (!scope || scope.kind === "global") return ""
  const query = new URLSearchParams({ sessionID: scope.sessionID })
  return `?${query.toString()}`
}

function eventStreamUrl(baseUrl: string, sessionID: string, afterSequence: number | undefined): URL {
  const url = new URL(`${baseUrl}${NEXUM_API_PREFIX}/session/${encodeURIComponent(sessionID)}/events`)
  if (afterSequence !== undefined) url.searchParams.set("afterSequence", String(afterSequence))
  return url
}

function workItemEventStreamUrl(baseUrl: string, workItemID: string, afterSequence: number | undefined): URL {
  const url = new URL(`${baseUrl}${NEXUM_EXPERIMENTAL_API_PREFIX}/work-items/${encodeURIComponent(workItemID)}/events`)
  if (afterSequence !== undefined) url.searchParams.set("afterSequence", String(afterSequence))
  return url
}

async function requestJson<T>(fetcher: NexumFetch, url: string, init?: RequestInit): Promise<NexumResponse<T>> {
  const response = await fetcher(url, {
    ...init,
    headers: { accept: "application/json", "content-type": "application/json", ...(init?.headers ?? {}) },
  })
  const result = await readResponsePayload(response)
  if (!response.ok) throw readError(response.status, result.payload, result.contentType)
  if (!isEnvelope(result.payload)) throw new NexumClientError(response.status, "NEXUM_INVALID_RESPONSE", "Nexum 响应格式无效")
  return result.payload as NexumResponse<T>
}

async function* requestEvents(fetcher: NexumFetch, url: string | URL, options: NexumEventOptions, sessionID: string): AsyncIterable<NexumEvent> {
  const headers = new Headers()
  if (options.headers instanceof Headers) options.headers.forEach((value, key) => headers.set(key, value))
  else if (Array.isArray(options.headers)) {
    for (const [key, value] of options.headers) headers.set(key, value)
  } else {
    for (const [key, value] of Object.entries(options.headers ?? {})) headers.set(key, value)
  }
  headers.set("accept", "text/event-stream")
  const streamURL = new URL(url.toString())
  const maxReconnects = Math.max(0, Math.floor(options.maxReconnects ?? 3))
  const maxReconnectTimeMs = Math.max(0, Math.floor(options.maxReconnectTimeMs ?? 30_000))
  const reconnectBaseDelayMs = Math.max(0, Math.floor(options.reconnectBaseDelayMs ?? 250))
  const reconnectMaxDelayMs = Math.max(reconnectBaseDelayMs, Math.floor(options.reconnectMaxDelayMs ?? 5_000))
  let reconnectCount = 0
  let lastSequence = options.afterSequence ?? 0
  let lastEventId: string | undefined = options.afterEventID
  let cursorInitialized = options.afterEventID === undefined
  let recoveredGap = false
  const reconnectStartedAt = Date.now()

  while (true) {
    try {
      const attemptURL = new URL(streamURL.toString())
      if (lastSequence > 0) attemptURL.searchParams.set("afterSequence", String(lastSequence))
      const attemptHeaders = new Headers(headers)
      if (lastEventId) attemptHeaders.set("last-event-id", lastEventId)
      const response = await fetcher(attemptURL, { headers: attemptHeaders, signal: options.signal })
      if (!response.ok) {
        const result = await readResponsePayload(response)
        throw readError(response.status, result.payload, result.contentType)
      }
      if (!response.body) throw new Error("Nexum 事件流为空")

      let terminal = false
      let restartFromRecovery = false
      for await (const item of consumeEventStream(response.body)) {
        const event = item.event
        const eventID = item.eventID
        if (event.sequence === 0) continue
        if (!cursorInitialized) {
          lastSequence = event.sequence - 1
          cursorInitialized = true
        }
        if (event.sequence <= lastSequence) continue
        if (event.sequence > lastSequence + 1) {
          if (recoveredGap) throw eventGapError()
          let recovery: { readonly sequence: number; readonly terminal: boolean } | undefined
          try {
            recovery = normalizeEventRecovery(await options.onGap?.({ sessionID, expectedSequence: lastSequence + 1, receivedSequence: event.sequence }))
          } catch (error) {
            throw eventGapRecoveryError(error)
          }
          if (!recovery) {
            throw new NexumClientError(0, NEXUM_EVENT_GAP, "Nexum 事件序号存在 gap，请通过 state/messages 重建 Session 状态")
          }
          if (!Number.isSafeInteger(recovery.sequence) || recovery.sequence < lastSequence) {
            throw new NexumClientError(0, NEXUM_EVENT_GAP, "Nexum 事件 gap 恢复游标无效")
          }
          recoveredGap = true
          lastSequence = recovery.sequence
          lastEventId = undefined
          if (recovery.terminal) return
          restartFromRecovery = true
          break
        }
        lastSequence = event.sequence
        lastEventId = eventID ?? event.eventID
        if (isTerminalEvent(event.type)) terminal = true
        yield event
      }
      if (terminal) return
      if (restartFromRecovery) continue
      if (options.closeOnStreamEnd) return
      throw new Error("Nexum 事件流在终态前断开")
    } catch (error) {
      if (options.signal?.aborted) throw error
      if (error instanceof NexumClientError && error.code !== "NEXUM_TRANSPORT_ERROR") throw error
      if (reconnectCount >= maxReconnects || Date.now() - reconnectStartedAt >= maxReconnectTimeMs) {
        throw new NexumClientError(0, "NEXUM_TRANSPORT_ERROR", "Nexum 事件流连接失败")
      }
      const exponential = Math.min(reconnectMaxDelayMs, reconnectBaseDelayMs * 2 ** reconnectCount)
      const delay = Math.min(reconnectMaxDelayMs, Math.floor(exponential * (0.75 + Math.random() * 0.5)))
      const remainingTime = Math.max(0, maxReconnectTimeMs - (Date.now() - reconnectStartedAt))
      if (remainingTime === 0) throw new NexumClientError(0, "NEXUM_TRANSPORT_ERROR", "Nexum 事件流连接失败")
      reconnectCount += 1
      await waitForReconnect(Math.min(delay, remainingTime), options.signal)
    }
  }

  async function* consumeEventStream(body: ReadableStream<Uint8Array>): AsyncGenerator<{ readonly event: NexumEvent; readonly eventID?: string }> {
    const reader = body.getReader()
    const decoder = new TextDecoder()
    let buffer = ""
    let eventData: string[] = []
    let eventID: string | undefined
    try {
      while (true) {
        const chunk = await reader.read()
        buffer += decoder.decode(chunk.value, { stream: !chunk.done })
        const lines = buffer.split(/\r?\n/)
        buffer = lines.pop() ?? ""
        for (const line of lines) {
          if (line === "") {
            const data = eventData.join("\n")
            eventData = []
            if (data) {
              const event = JSON.parse(data) as NexumEvent
              yield { event, ...(eventID ? { eventID } : {}) }
            }
            eventID = undefined
            continue
          }
          if (line.startsWith("id:")) eventID = line.slice(3).trim()
          if (line.startsWith("data:")) eventData.push(line.slice(5).trimStart())
        }
        if (chunk.done) return
      }
    } finally {
      // 消费者提前退出（如切会话后 break）时主动取消并释放 reader，不依赖外部 signal 才关闭底层流
      await reader.cancel().catch(() => undefined)
      reader.releaseLock()
    }
  }

  async function waitForReconnect(delayMs: number, signal?: AbortSignal): Promise<void> {
    if (delayMs === 0) return
    await new Promise<void>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout>
      const abort = () => {
        clearTimeout(timer)
        signal?.removeEventListener("abort", abort)
        reject(new DOMException("The operation was aborted", "AbortError"))
      }
      timer = setTimeout(() => {
        signal?.removeEventListener("abort", abort)
        resolve()
      }, delayMs)
      signal?.addEventListener("abort", abort, { once: true })
    })
  }

}

async function readResponsePayload(response: Response): Promise<{
  readonly payload: unknown
  readonly contentType: string
}> {
  const contentType = response.headers.get("content-type") ?? ""
  const text = await response.text()
  if (!contentType.toLowerCase().includes("application/json")) return { payload: undefined, contentType }
  try {
    return { payload: JSON.parse(text), contentType }
  } catch {
    return { payload: undefined, contentType }
  }
}

function normalizeEventRecovery(recovery: NexumEventRecovery | void): { readonly sequence: number; readonly terminal: boolean } | undefined {
  if (typeof recovery === "number") return { sequence: recovery, terminal: false }
  if (!recovery) return undefined
  return { sequence: recovery.sequence, terminal: recovery.terminal === true }
}

function eventGapError(): NexumClientError {
  return new NexumClientError(0, NEXUM_EVENT_GAP, "Nexum 事件 gap 恢复次数已达上限，请重试")
}

function eventGapRecoveryError(error: unknown): NexumClientError {
  const message = error instanceof Error ? error.message : "Nexum 事件 gap 恢复失败，请通过 state/messages 重建 Session 状态"
  return new NexumClientError(0, NEXUM_EVENT_GAP, message)
}

function isTerminalEvent(type: string): boolean {
  return type === "session.completed" || type === "session.failed" || type === "session.cancelled" || type === "run.settled" || type === "run.timeout"
}

function readError(status: number, payload: unknown, contentType = ""): NexumClientError {
  if (isErrorPayload(payload)) return createServerError(status, payload)
  return new NexumClientError(status, "NEXUM_HTTP_ERROR", protocolErrorMessage(status, contentType))
}

/**
 * 将服务端错误负载转换为客户端错误。
 */
function createServerError(status: number, payload: NexumErrorPayload & { readonly error?: unknown }): NexumClientError {
  const code = safeClientIdentifier(payload.errorCode) ?? "NEXUM_HTTP_ERROR"
  const message = safeClientMessage(payload.message, protocolErrorMessage(status, ""))
  const error = normalizeClientError(payload.error, code, message, status) ?? createFallbackClientError(code, message, status)
  const data = { ...(sanitizeClientData(payload.data) ?? {}), error }
  return new NexumClientError(status, code, message, safeClientIdentifier(payload.traceId), data)
}

/**
 * 为不可解析的 HTTP 响应生成安全消息。
 */
function protocolErrorMessage(status: number, contentType: string): string {
  const kind = contentType.toLowerCase().includes("text/html") ? "HTML" : "协议"
  return `Nexum ${kind}错误响应无法解析（HTTP ${status}）`
}

/**
 * 校验并保留服务端提供的结构化错误字段。
 */
function normalizeClientError(value: unknown, fallbackCode: string, fallbackMessage: string, status: number): NexumClientErrorDetails | undefined {
  if (!isObject(value) || typeof value.code !== "string" || typeof value.type !== "string") return undefined
  const code = safeClientIdentifier(value.code) ?? fallbackCode
  const type = safeClientIdentifier(value.type)
  if (!type) return undefined
  const message = safeClientMessage(value.message, fallbackMessage)
  const diagnostics = sanitizeClientData(value.diagnostics)
  return {
    code,
    type,
    message,
    ...(typeof value.retryable === "boolean" ? { retryable: value.retryable } : {}),
    ...(typeof value.recoverable === "boolean" ? { recoverable: value.recoverable } : {}),
    ...(safeClientIdentifier(value.recoveryAction) ? { recoveryAction: value.recoveryAction as string } : {}),
    ...(safeClientIdentifier(value.phase) ? { phase: value.phase as string } : {}),
    ...(safeClientIdentifier(value.fingerprint) ? { fingerprint: value.fingerprint as string } : {}),
    ...(diagnostics ? { diagnostics: { ...diagnostics, status } } : { diagnostics: { status } }),
  }
}

/**
 * 为旧响应和本地传输错误生成有类型的回退错误。
 */
function createFallbackClientError(code: string, message: string, status: number): NexumClientErrorDetails {
  const type = code.includes("TRANSPORT") ? "network" : code.includes("TIMEOUT") ? "timeout" : "protocol"
  return { code, type, message: safeClientMessage(message, "Nexum 请求失败"), diagnostics: { status } }
}

/**
 * 递归清理客户端错误数据。
 */
function sanitizeClientData(value: unknown, depth = 0): JsonObject | undefined {
  const sanitized = sanitizeClientValue(value, depth)
  return isObject(sanitized) ? sanitized : undefined
}

/**
 * 清理单个客户端错误值并限制其大小和深度。
 */
function sanitizeClientValue(value: unknown, depth: number): unknown {
  if (depth > 4) return undefined
  if (typeof value === "string") return sanitizeClientString(value)
  if (typeof value === "number" || typeof value === "boolean" || value === null) return value
  if (Array.isArray(value)) return value.slice(0, 32).map((item) => sanitizeClientValue(item, depth + 1)).filter((item) => item !== undefined)
  if (!isObject(value)) return undefined
  return Object.fromEntries(Object.entries(value).flatMap(([key, item]) => {
    if (isSensitiveClientKey(key)) return []
    const sanitized = sanitizeClientValue(item, depth + 1)
    return sanitized === undefined ? [] : [[key, sanitized]]
  }))
}

/**
 * 判断字段名是否可能包含敏感值。
 */
function isSensitiveClientKey(key: string): boolean {
  return /^(body|stack|authorization|cookie|password|secret|token|api[-_]?key)$/i.test(key)
}

/**
 * 只保留可安全公开的标识符。
 */
function safeClientIdentifier(value: unknown): string | undefined {
  return typeof value === "string" && /^[A-Za-z0-9._:-]{1,128}$/.test(value) ? value : undefined
}

/**
 * 只保留不包含凭据和内部调试信息的错误消息。
 */
function safeClientMessage(value: unknown, fallback: string): string {
  if (typeof value !== "string" || /authorization|cookie|password|secret|token|stack|body=/i.test(value)) return fallback
  return value.slice(0, 512)
}

/**
 * 脱敏错误数据中的敏感字符串。
 */
function sanitizeClientString(value: string): string {
  return /bearer\s+\S+|password\s*[:=]|secret\s*[:=]|token\s*[:=]|api[-_]?key\s*[:=]/i.test(value) ? "[REDACTED]" : value.slice(0, 512)
}

function isEnvelope(value: unknown): value is NexumEnvelope<unknown> {
  return isObject(value) && "data" in value && isObject(value.meta) && value.meta.protocolVersion === NEXUM_PROTOCOL_VERSION
}

function isErrorPayload(value: unknown): value is NexumErrorPayload {
  return isObject(value) && typeof value.errorCode === "string" && typeof value.message === "string"
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

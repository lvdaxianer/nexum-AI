import { expect, test } from "bun:test"
import type {
  NexumModelCatalog,
  NexumModelRole,
  NexumPublicModelRef,
  NexumRunModelSnapshot,
  NexumSessionModelBindings,
  NexumSessionModelChangedEventData,
  NexumSessionModelUpdateInput,
  NexumSessionCreateInput,
} from "../src/index.ts"
import type { NexumTaskTimingSummary } from "../src/index.ts"
import type { NexumRunActivity, NexumRunPhaseEventData, NexumSessionState } from "../src/index.ts"

test("advertises the recoverable runtime phase contract", () => {
  expect(NEXUM_EVENT_TYPES).toContain("run.phase")
  expect(NEXUM_RUN_PHASES).toEqual([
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
  ])

  const activity: NexumRunActivity = {
    executionID: "exec_001",
    phase: "waiting_model",
    updatedAt: "2026-12-27T00:00:00.000Z",
    step: 2,
  }
  const event: NexumRunPhaseEventData = {
    executionID: activity.executionID,
    phase: activity.phase,
    step: activity.step,
  }
  const state = { activity } as NexumSessionState

  expect(event.phase).toBe("waiting_model")
  expect(state.activity?.executionID).toBe("exec_001")
})

test("models the two selectable model roles without credentials", () => {
  const role: NexumModelRole = "multimodal"
  const catalog: NexumModelCatalog = { llm: [], multimodal: [] }
  const bindings: NexumSessionModelBindings = {
    llm: {
      modelID: "chat-model",
      kind: "llm",
      capabilities: ["text", "streaming"],
      configDigest: "sha256:chat",
    },
    multimodal: {
      modelID: "vision-model",
      kind: "multimodal",
      capabilities: ["text", "vision", "streaming"],
      inputModalities: ["text", "image"],
      outputModalities: ["text"],
      configDigest: "sha256:vision",
    },
  }
  const update: NexumSessionModelUpdateInput = { multimodal: null }
  const ref: NexumPublicModelRef = {
    role,
    modelID: "vision-model",
    kind: "multimodal",
    configDigest: "sha256:vision",
  }

  expect(catalog).toEqual({ llm: [], multimodal: [] })
  expect(bindings.multimodal?.modelID).toBe("vision-model")
  expect(update).toEqual({ multimodal: null })
  expect(JSON.stringify(ref)).not.toContain("credential")
})

test("serializes dual-model session changes and frozen run snapshots safely", () => {
  const previous: NexumSessionModelBindings = {
    llm: {
      modelID: "chat-model",
      kind: "llm",
      capabilities: ["text", "streaming"],
      configDigest: "sha256:chat-old",
    },
  }
  const current: NexumSessionModelBindings = {
    llm: {
      modelID: "chat-model-v2",
      kind: "llm",
      capabilities: ["text", "streaming"],
      configDigest: "sha256:chat-new",
    },
    multimodal: {
      modelID: "vision-model",
      kind: "multimodal",
      capabilities: ["text", "vision", "streaming"],
      inputModalities: ["text", "image"],
      outputModalities: ["text"],
      configDigest: "sha256:vision",
    },
  }
  const changed: NexumSessionModelChangedEventData = {
    previous,
    current,
    changedRoles: ["llm", "multimodal"],
    previousModelID: "chat-model",
    modelID: "chat-model-v2",
  }
  const run: NexumRunModelSnapshot = current
  const started: NexumEvent<"run.started"> = {
    eventID: "event_started_001",
    runID: "run_001",
    type: "run.started",
    sessionID: "session_001",
    sequence: 1,
    occurredAt: "2026-12-13T00:00:00.000Z",
    data: { modelBindings: run },
  }
  const error: NexumModelSelectionErrorData = {
    errorCode: "NEXUM_SESSION_MODEL_UPDATE_CONFLICT",
    role: "llm",
    modelID: "chat-model-v2",
  }

  expect(changed.current.multimodal?.modelID).toBe("vision-model")
  expect(started.data?.modelBindings?.llm.configDigest).toBe("sha256:chat-new")
  expect(error.errorCode).toBe("NEXUM_SESSION_MODEL_UPDATE_CONFLICT")
  expect(JSON.stringify(changed)).not.toContain("credential")
})

test("models task timing as a safe nested lifecycle summary", () => {
  const task: NexumTaskTimingSummary = {
    executionID: "exec_protocol",
    status: "final",
    taskStartedAt: "2026-12-10T00:00:00.000Z",
    taskCompletedAt: "2026-12-10T00:00:00.125Z",
    taskElapsedMs: 125,
  }
  const settled: NexumRunSettledEventData = {
    result: "completed",
    elapsedMs: 17,
    task,
  }

  expect(settled).toEqual({ result: "completed", elapsedMs: 17, task })
})
import {
  NEXUM_API_PREFIX,
  NEXUM_DEFAULT_LOCALE,
  NEXUM_EVENT_TYPES,
  NEXUM_RUN_PHASES,
  NEXUM_EXPERIMENTAL_API_PREFIX,
  NEXUM_INVALID_LOCALE,
  NEXUM_PROTOCOL_VERSION,
  NEXUM_SUPPORTED_LOCALES,
  NEXUM_IDEMPOTENCY_CONFLICT,
  NEXUM_EVENT_CURSOR_EXPIRED,
  NEXUM_INTERACTION_RECOVERY_REQUIRED,
  NEXUM_PLUGIN_MODEL_PROTOCOL,
} from "../src/index.ts"
import type {
  NexumEvent,
  NexumImageAttachment,
  NexumLocale,
  NexumLocaleInput,
  NexumLocaleResponse,
  NexumMessage,
  NexumModelAttemptEventData,
  NexumModelRetryEventData,
  NexumModelSelectionErrorData,
  NexumProtocolError,
  NexumProtocolErrorDiagnostics,
  NexumPermissionPolicyList,
  NexumPermissionPolicyRule,
  NexumReasoningEventData,
  NexumRunSettledEventData,
  NexumRunTerminalEventData,
  NexumSessionNameUpdatedEventData,
  NexumMcpServer,
  NexumMcpServerInput,
  NexumPlugin,
  NexumPluginActivationResult,
  NexumPluginLifecycleEventData,
  NexumSessionMessages,
  NexumSession,
  NexumSessionPromptInput,
  NexumSessionSkill,
  NexumTextEventData,
  NexumThinkingEventData,
  NexumIdempotencyRecord,
  NexumModelSnapshot,
  NexumInteractionRecoveryStatus,
  NexumEventCursor,
  NexumSubagentCloseResponse,
  NexumModelConfig,
  NexumModelDefinition,
  NexumProviderCatalog,
} from "../src/index.ts"

test("uses Nexum protocol identity and API boundary", () => {
  expect(NEXUM_PROTOCOL_VERSION).toBe("nexum.runtime.v1")
  expect(NEXUM_API_PREFIX).toBe("/api/nexum")
  expect(NEXUM_EXPERIMENTAL_API_PREFIX).toBe("/api/experimental/nexum")
  expect(NEXUM_DEFAULT_LOCALE).toBe("zh-CN")
  expect(NEXUM_SUPPORTED_LOCALES).toEqual(["zh-CN", "en-US", "ja-JP"])
  expect(NEXUM_INVALID_LOCALE).toBe("NEXUM_INVALID_LOCALE")
})

test("types chat runtime recovery contracts", () => {
  const snapshot: NexumModelSnapshot = {
    modelID: "model-primary",
    protocol: "chat-completions",
    kind: "llm",
    capabilities: ["text", "streaming"],
    configDigest: "sha256:model-config",
  }
  const idempotency: NexumIdempotencyRecord = {
    operation: "prompt",
    scope: "session:session_001",
    key: "prompt_001",
    requestHash: "sha256:prompt",
    status: "accepted",
    executionID: "run_001",
    createdAt: "2026-12-05T00:00:00.000Z",
    updatedAt: "2026-12-05T00:00:01.000Z",
  }
  const cursor: NexumEventCursor = {
    oldestSequence: 10,
    latestSequence: 20,
  }
  const interactionStatus: NexumInteractionRecoveryStatus = "recovery_required"

  expect(snapshot.capabilities).toContain("text")
  expect(idempotency.status).toBe("accepted")
  expect(cursor.latestSequence).toBeGreaterThan(cursor.oldestSequence)
  expect(interactionStatus).toBe("recovery_required")
  expect(NEXUM_IDEMPOTENCY_CONFLICT).toBe("NEXUM_IDEMPOTENCY_CONFLICT")
  expect(NEXUM_EVENT_CURSOR_EXPIRED).toBe("NEXUM_EVENT_CURSOR_EXPIRED")
  expect(NEXUM_INTERACTION_RECOVERY_REQUIRED).toBe("NEXUM_INTERACTION_RECOVERY_REQUIRED")
})

test("defines the Plugin model reasoning stream protocol and events", () => {
  expect(NEXUM_PLUGIN_MODEL_PROTOCOL).toBe("nexum.plugin-model.v1")
  expect(NEXUM_EVENT_TYPES).toContain("plugin.model.reasoning")
  expect(NEXUM_EVENT_TYPES).toContain("plugin.model.reasoning.unavailable")
  expect(NEXUM_EVENT_TYPES).toContain("plugin.model.completed")
})

test("exposes protocol-neutral model adapter metadata without credential fields", () => {
  const config: NexumModelConfig = {
    adapterID: "deepseek",
    presetID: "deepseek-chat",
    protocol: "messages",
    modelType: "text-generation",
    inputModalities: ["text"],
    outputModalities: ["text"],
    capabilities: ["text", "reasoning", "streaming"],
    baseUrl: "https://api.deepseek.com/anthropic",
    model: "deepseek-chat",
    credentialConfigured: true,
  }
  const definition: NexumModelDefinition = {
    id: "deepseek-chat",
    adapterID: "deepseek",
    presetID: "deepseek-chat",
    kind: "llm",
    modelType: "text-generation",
    inputModalities: ["text"],
    outputModalities: ["text"],
    capabilities: ["text", "reasoning", "streaming"],
    protocol: "messages",
    baseUrl: "https://api.deepseek.com/anthropic",
    model: "deepseek-chat",
    credentialConfigured: true,
  }
  const catalog: NexumProviderCatalog = {
    generatedAt: "2026-12-13T00:00:00.000Z",
    providers: [{
      providerID: "deepseek",
      displayName: "DeepSeek",
      status: "available",
      models: [{
        providerID: "deepseek",
        adapterID: "deepseek",
        presetID: "deepseek-chat",
        protocol: "messages",
        modelID: "deepseek-chat",
        modelType: "text-generation",
        inputModalities: ["text"],
        outputModalities: ["text"],
        capabilities: ["text", "reasoning", "streaming"],
      }],
    }],
  }

  expect(config.credentialConfigured).toBe(true)
  expect(definition).not.toHaveProperty("credential")
  expect(catalog).not.toHaveProperty("authorization")
})

test("exposes Session Skill binding metadata without Skill source content", () => {
  const skill: NexumSessionSkill = {
    skillID: "review",
    skillDigest: "digest-review",
    status: "enabled",
    updatedAt: "2026-12-05T00:00:00.000Z",
    skill: {
      id: "review",
      name: "review",
      description: "Review",
      digest: "digest-review",
      fileCount: 1,
      files: ["SKILL.md"],
      status: "ready",
      diagnostics: [],
    },
  }

  expect(skill).not.toHaveProperty("text")
  expect(skill.skill).not.toHaveProperty("read")
})

test("exposes locale and prompt profile metadata without the runtime prompt", () => {
  const locale: NexumLocale = "en-US"
  const input: NexumLocaleInput = { locale }
  const response: NexumLocaleResponse = {
    locale,
    promptProfile: {
      version: "1",
      locale,
      displayName: "English",
      outputLanguage: "English",
      reasoningLanguage: "English",
    },
  }

  expect(input).toEqual({ locale: "en-US" })
  expect(response.promptProfile).not.toHaveProperty("systemPrompt")
})

test("exposes the optional session prompt without exposing the runtime prompt", () => {
  const createInput: NexumSessionCreateInput = {
    directory: "/workspace/demo",
    goalMode: true,
  }
  const session: NexumSession = {
    id: "session_001",
    name: "示例会话",
    directory: "/workspace/demo",
    status: "idle",
    mode: "build",
    goalMode: false,
    createdAt: "2026-12-04T00:00:00.000Z",
    updatedAt: "2026-12-04T00:00:00.000Z",
    sessionPrompt: "只输出结论",
  }

  expect(session.sessionPrompt).toBe("只输出结论")
  expect(createInput.goalMode).toBe(true)
  expect(session).not.toHaveProperty("systemPrompt")
})

test("publishes typed reasoning events in the protocol contract", () => {
  expect(NEXUM_EVENT_TYPES).toEqual([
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
  ])

  const heartbeat: NexumEvent<"subagent.heartbeat"> = {
    eventID: "event_heartbeat_001",
    runID: "run_001",
    type: "subagent.heartbeat",
    sessionID: "session_001",
    sequence: 3,
    occurredAt: "2026-12-06T03:00:01.000Z",
    data: {
      parentSessionID: "session_001",
      childSessionID: "child_001",
      name: "researcher",
      mode: "one_shot",
      status: "running",
      depth: 1,
      executionEpoch: 1,
      attempt: 2,
      missedAttempts: 0,
      lastEventAt: "2026-12-06T03:00:01.000Z",
    },
  }
  const close: NexumSubagentCloseResponse = {
    parentSessionID: "session_001",
    childSessionID: "child_001",
    status: "closed",
    idempotent: true,
  }

  expect(heartbeat.data?.missedAttempts).toBe(0)
  expect(close.idempotent).toBe(true)

  const contextEvent: NexumEvent<"run.timeout"> = {
    eventID: "event_timeout_001",
    runID: "run_001",
    type: "run.timeout",
    sessionID: "session_001",
    sequence: 2,
    occurredAt: "2026-11-22T03:00:01.000Z",
    requestId: "request_001",
    traceId: "trace_001",
    workflowId: "workflow_001",
    data: { failureCode: "NEXUM_RUN_TIMEOUT" },
  }

  expect(contextEvent.workflowId).toBe("workflow_001")

  const data: NexumReasoningEventData = { content: "先检查可用仓库源" }
  const thinkingData: NexumThinkingEventData = { message: "正在读取仓库信息", elapsedMs: 1200 }
  const textData: NexumTextEventData = { content: "检查完成" }
  const event: NexumEvent = {
    eventID: "event_reasoning_001",
    runID: "run_001",
    type: "assistant.reasoning",
    sessionID: "session_001",
    sequence: 1,
    occurredAt: "2026-11-22T03:00:00.000Z",
    data,
  }

  expect(event.data).toEqual(data)
  expect(thinkingData.elapsedMs).toBe(1200)
  expect(textData.content).toBe("检查完成")
})

test("types Session name update events", () => {
  const data: NexumSessionNameUpdatedEventData = {
    name: "用户权限管理",
    updatedAt: "2026-12-02T03:00:00.000Z",
  }
  const event: NexumEvent<"session.name.updated"> = {
    eventID: "event_name_001",
    runID: "session-name:session_001",
    type: "session.name.updated",
    sessionID: "session_001",
    sequence: 2,
    occurredAt: "2026-12-02T03:00:00.000Z",
    data,
  }

  expect(event.data).toEqual(data)
})

test("types retry and settled lifecycle event payloads", () => {
  const attemptData: NexumModelAttemptEventData = { attempt: 1, maxRetries: 2 }
  const retryData: NexumModelRetryEventData = {
    attempt: 1,
    maxRetries: 2,
    delayMs: 250,
    errorCode: "rate_limited",
    willRetry: true,
  }
  const settledData: NexumRunSettledEventData = { result: "failed" }
  const attempt: NexumEvent<"model.attempt"> = {
    eventID: "event_attempt_001",
    runID: "run_001",
    type: "model.attempt",
    sessionID: "session_001",
    sequence: 1,
    occurredAt: "2026-11-22T03:00:00.000Z",
    data: attemptData,
  }
  const retry: NexumEvent<"model.retry"> = { ...attempt, type: "model.retry", data: retryData }
  const settled: NexumEvent<"run.settled"> = { ...attempt, type: "run.settled", data: settledData }

  expect(attempt.data).toEqual(attemptData)
  expect(retry.data).toEqual(retryData)
  expect(settled.data).toEqual(settledData)
})

test("types the protocol-safe error DTO while preserving legacy failureCode", () => {
  const diagnostics: NexumProtocolErrorDiagnostics = {
    errorName: "TypeError",
    status: 503,
    providerCode: "upstream_unavailable",
    retryAfterMs: 250,
    requestBytes: 456554,
    providerRequestID: "provider_req_001",
  }
  const error: NexumProtocolError = {
    code: "NEXUM_MODEL_NETWORK_ERROR",
    type: "network",
    message: "模型网络请求失败，请稍后重试",
    retryable: true,
    recoverable: true,
    recoveryAction: "retry",
    phase: "fetch",
    fingerprint: "nexum:model-network-error:fetch:typeerror",
    diagnostics,
    traceId: "trace_001",
    requestId: "request_001",
    runID: "run_001",
    executionID: "execution_001",
  }
  const terminal: NexumRunTerminalEventData = {
    failureCode: error.code,
    error,
    primaryError: error,
    recoveryError: {
      ...error,
      code: "NEXUM_INTERNAL_ERROR",
      type: "internal",
      message: "系统内部错误，请稍后重试",
      retryable: false,
      recoverable: false,
      recoveryAction: "contact_support",
      fingerprint: "nexum:internal-error:fetch:typeerror",
    },
    recoveryAttempt: 2,
    recoveryExhausted: true,
  }
  const sessionFailed: NexumEvent<"session.failed"> = { eventID: "event_session_failed", runID: "run_001", type: "session.failed", sessionID: "session_001", sequence: 1, occurredAt: "2026-12-29T00:00:00.000Z", data: terminal }
  const runFailed: NexumEvent<"run.failed"> = { eventID: "event_run_failed", runID: "run_001", type: "run.failed", sessionID: "session_001", sequence: 2, occurredAt: "2026-12-29T00:00:00.000Z", data: terminal }
  const runTimeout: NexumEvent<"run.timeout"> = { eventID: "event_run_timeout", runID: "run_001", type: "run.timeout", sessionID: "session_001", sequence: 3, occurredAt: "2026-12-29T00:00:00.000Z", data: { failureCode: "NEXUM_RUN_TIMEOUT", error } }
  const runCancelled: NexumEvent<"run.cancelled"> = { eventID: "event_run_cancelled", runID: "run_001", type: "run.cancelled", sessionID: "session_001", sequence: 4, occurredAt: "2026-12-29T00:00:00.000Z", data: { failureCode: "NEXUM_RUN_CANCELLED", error } }
  const runSettled: NexumEvent<"run.settled"> = { eventID: "event_run_settled", runID: "run_001", type: "run.settled", sessionID: "session_001", sequence: 5, occurredAt: "2026-12-29T00:00:00.000Z", data: { result: "failed", failureCode: error.code, error, primaryError: error, recoveryAttempt: 2, recoveryExhausted: true } }

  expect([sessionFailed.data?.error?.code, runFailed.data?.error?.code, runTimeout.data?.error?.code, runCancelled.data?.error?.code, runSettled.data?.error?.code]).toEqual([error.code, error.code, error.code, error.code, error.code])
  expect(sessionFailed.data?.failureCode).toBe(error.code)
  expect(terminal.recoveryError?.type).toBe("internal")
  expect(terminal.recoveryAttempt).toBe(2)
  expect(terminal.recoveryExhausted).toBe(true)
})

test("allows a typed error on model retry events", () => {
  const error: NexumProtocolError = {
    code: "NEXUM_MODEL_RATE_LIMITED",
    type: "rate_limit",
    message: "模型请求受到限流，请稍后重试",
    retryable: true,
    recoverable: true,
    recoveryAction: "retry",
    phase: "response",
    fingerprint: "nexum:model-rate-limited:response:error",
    diagnostics: { status: 429, retryAfterMs: 1000 },
  }
  const retry: NexumEvent<"model.retry"> = {
    eventID: "event_retry_001",
    runID: "run_001",
    type: "model.retry",
    sessionID: "session_001",
    sequence: 1,
    occurredAt: "2026-12-29T00:00:00.000Z",
    data: { attempt: 1, maxRetries: 2, delayMs: 1000, willRetry: true, error },
  }

  expect(retry.data?.error?.code).toBe("NEXUM_MODEL_RATE_LIMITED")
})

test("types canonical session messages and pagination metadata", () => {
  const message: NexumMessage = {
    role: "assistant",
    reasoningContent: "先检查上下文",
    toolCalls: [{ id: "tool-001", name: "read", input: { path: "README.md" } }],
  }
  const page: NexumSessionMessages = {
    messages: [{ index: 3, message }],
    total: 4,
    hasMore: true,
    nextBefore: 3,
    snapshotID: "snapshot_001",
  }

  expect(page.messages[0]?.message).toEqual(message)
  expect(page.nextBefore).toBe(3)
})

test("types explicit Skill references without inferring them from user content", () => {
  const input: NexumSessionPromptInput = {
    text: "说明 @known-skill",
    skills: [{ id: "known-skill", name: "Known Skill", mention: { start: 3, end: 15, text: "@known-skill" } }],
  }
  const message: NexumMessage = { role: "user", content: input.text, skills: input.skills }

  expect(message).toEqual({ role: "user", content: input.text, skills: input.skills })
})

test("keeps raw image input separate from safe history summaries", () => {
  const image: NexumImageAttachment = { name: "screen.png", mime: "image/png", base64: "AQIDBA==" }
  const input: NexumSessionPromptInput = { text: "请描述图片", attachments: [image] }
  const message: NexumMessage = {
    role: "user",
    content: input.text,
    attachments: [{ name: image.name, mime: image.mime, kind: "image", status: "parsed" }],
  }

  expect(message).toEqual({
    role: "user",
    content: "请描述图片",
    attachments: [{ name: "screen.png", mime: "image/png", kind: "image", status: "parsed" }],
  })
  expect(message.attachments?.[0]).not.toHaveProperty("base64")
})

test("types permission policy rules and list payloads", () => {
  const rule: NexumPermissionPolicyRule = {
    id: "policy_001",
    action: "shell",
    resource: "git *",
    effect: "allow",
    scope: "session",
    sessionID: "session_001",
    createdAt: "2026-11-25T03:00:00.000Z",
    updatedAt: "2026-11-25T03:00:00.000Z",
  }
  const list: NexumPermissionPolicyList = {
    rules: [rule],
    defaultEffect: "ask",
    sessionID: "session_001",
  }

  expect(list.rules[0]).toEqual(rule)
  expect(list.defaultEffect).toBe("ask")
  expect(rule.sessionID).toBe("session_001")
})

test("types MCP retry snapshots without exposing connection credentials", () => {
  const server: NexumMcpServer = {
    id: "remote",
    name: "Remote MCP",
    status: "retrying",
    url: "https://mcp.example.test/server",
    retryAttempt: 1,
    nextRetryAt: 1795505000000,
    error: { code: "connection_failed", message: "连接失败" },
  }

  expect(server.status).toBe("retrying")
  expect(server.retryAttempt).toBe(1)
  expect(JSON.stringify(server)).not.toContain("token")
})

test("types HTTP and stdio MCP registrations with global and session scopes", () => {
  const remote: NexumMcpServerInput = {
    id: "remote",
    name: "Remote MCP",
    url: "https://mcp.example.test/server",
    scope: { kind: "session", sessionID: "session-a" },
  }
  const local: NexumMcpServerInput = {
    id: "local",
    name: "Local MCP",
    transport: "stdio",
    command: "bun",
    args: ["server.ts"],
    scope: { kind: "global" },
    env: { MCP_MODE: "test" },
  }
  const snapshot: NexumMcpServer = {
    id: "local",
    name: "Local MCP",
    transport: "stdio",
    scope: { kind: "global" },
    status: "pending",
  }

  expect(remote.scope?.kind).toBe("session")
  expect(local.transport).toBe("stdio")
  expect(snapshot.scope).toEqual({ kind: "global" })
  expect(JSON.stringify(snapshot)).not.toContain("MCP_MODE")
})

test("types safe Plugin control snapshots and lifecycle events", () => {
  const plugin: NexumPlugin = {
    id: "crm",
    version: "1.0.0",
    description: "客户关系管理",
    routing: { intents: ["查询订单"], examples: ["我的订单在哪里"], keywords: ["订单"] },
    exports: [{ id: "order.query", kind: "function", description: "查询订单" }],
    permissions: ["crm.read"],
    status: "registered",
    diagnostics: [],
  }
  const activation: NexumPluginActivationResult = {
    pluginID: plugin.id,
    sessionID: "session_001",
    status: "active",
    source: "explicit",
  }
  const lifecycle: NexumPluginLifecycleEventData = {
    change: "activated",
    pluginID: plugin.id,
    status: "active",
    source: activation.source,
  }

  expect(plugin.exports[0]?.kind).toBe("function")
  expect(activation.sessionID).toBe("session_001")
  expect(lifecycle.pluginID).toBe("crm")
})

import { Nexum, NexumClientError, type NexumClientOptions, type NexumFetch, type NexumResponse } from "@nexum/client"
import type {
  NexumEvent,
  NexumModelCatalog,
  NexumSessionModelUpdateInput,
  NexumEventOptions,
  NexumAttachment,
  NexumAttachmentResourceRef,
  NexumAttachmentLimits,
  NexumImageAttachment,
  NexumPermission,
  NexumInteraction,
  NexumQuestion,
  NexumSession,
  NexumSessionMessages,
  NexumSkillMention,
  NexumSkillReference,
  NexumSessionState,
  NexumGoal,
  NexumGoalCreateInput,
  NexumSkill,
  NexumSessionSkill,
  NexumSubagentActivationResponse,
  NexumSubagentCancelResponse,
  NexumSubagentCloseResponse,
  NexumSubagentCatalogItem,
  NexumSubagentDetail,
  NexumSubagentPromptInput,
  NexumSubagentStartInput,
  NexumSubagentResult,
  NexumSubagentPermissionRequest,
  NexumSubagentPermissionDecision,
} from "@nexum/client"

export type { NexumAttachment, NexumImageAttachment } from "@nexum/client"
export type { NexumAttachmentResourceRef } from "@nexum/client"
export type { NexumAttachmentLimits } from "@nexum/client"
export { NEXUM_DEFAULT_ATTACHMENT_LIMITS } from "@nexum/client"
export type { NexumGoal } from "@nexum/client"
export type { NexumSessionSkill } from "@nexum/client"
export type { NexumLocale, NexumLocaleResponse } from "@nexum/client"
export type { NexumOrchestrationState, NexumOrchestrationTaskState, NexumOrchestrationTaskStatus } from "@nexum/client"
export { NEXUM_DEFAULT_LOCALE, NEXUM_SUPPORTED_LOCALES } from "@nexum/client"

/** ChatSurface 支持的协议操作集合。 */
export const CHAT_PROTOCOL_METHODS = [
  "loadHistory",
  "loadState",
  "loadInteractions",
  "subscribeEvents",
  "listSkills",
  "loadSessionSkills",
  "enableSessionSkill",
  "disableSessionSkill",
  "sendMessage",
  "steerMessage",
  "replyPermission",
  "replyQuestion",
  "cancelQuestion",
  "cancelRun",
  "continueRun",
  "updateSessionPrompt",
  "listGoals",
  "getGoal",
  "pauseGoal",
  "resumeGoal",
  "replaceGoal",
  "cancelGoal",
  "loadModelPools",
  "loadAttachmentLimits",
  "updateSessionModels",
  "listSubagents",
  "getSubagent",
  "startSubagent",
  "promptSubagent",
  "cancelSubagent",
  "closeSubagent",
  "getSubagentResult",
  "listSubagentPermissions",
  "replySubagentPermission",
] as const

/** ChatSurface 协议适配器操作名。 */
export type ChatProtocolMethod = (typeof CHAT_PROTOCOL_METHODS)[number]

/** ChatSurface 使用的会话标识。 */
export type ChatSessionID = string

/** 加载会话历史消息的请求参数。 */
export type ChatHistoryRequest = {
  readonly sessionID: ChatSessionID
  readonly before?: number
  readonly limit?: number
  readonly snapshotID?: string
}

/** ChatSurface 的历史消息页。 */
export type ChatHistoryPage = NexumSessionMessages

/** ChatSurface 的会话状态快照。 */
export type ChatStateSnapshot = NexumSessionState

/** ChatSurface 可用于刷新恢复的 Session 交互快照。 */
export type ChatInteraction = NexumInteraction

/** ChatSurface 事件订阅参数；onGap 返回 state/messages 快照覆盖的最高 sequence。 */
export type ChatEventSubscription = {
  readonly sessionID: ChatSessionID
  readonly afterSequence?: number
  readonly signal?: AbortSignal
  readonly headers?: NexumEventOptions["headers"]
  readonly onGap?: NexumEventOptions["onGap"]
}

/** ChatSurface 的 Agent 模式。 */
export type ChatAgentMode = "plan" | "build"

/** ChatSurface 的全局权限模式。 */
export type ChatPermissionMode = "ask" | "balanced" | "full"

/** 权限模式快照：当前模式与逐次审批「始终允许」产生的具体放行规则数量。 */
export type ChatPermissionModeSnapshot = {
  readonly mode: ChatPermissionMode
  readonly extraGrants: number
}

/** ChatSurface 使用的服务端附件限制快照。 */
export type ChatAttachmentLimits = NexumAttachmentLimits

/** 发送用户消息的请求参数。 */
export type ChatMessageInput = {
  readonly sessionID: ChatSessionID
  readonly text: string
  readonly skills?: readonly NexumSkillReference[]
  readonly attachments?: readonly NexumAttachment[]
  readonly attachmentResources?: readonly { readonly attachmentID: string }[]
}

export type ChatAttachmentResourceUploadInput = {
  readonly sessionID: ChatSessionID
  readonly file: File
  readonly attachmentID?: string
  readonly onProgress?: (receivedBytes: number, totalBytes: number) => void
  readonly signal?: AbortSignal
}

/** 回复权限请求的参数。 */
export type ChatPermissionReplyInput = {
  readonly sessionID: ChatSessionID
  readonly requestID: string
  readonly decision: "allow_once" | "allow_always" | "deny"
}

/** 回复问题请求的参数。 */
export type ChatQuestionReplyInput = {
  readonly sessionID: ChatSessionID
  readonly requestID: string
  readonly answers: readonly (readonly string[])[]
}

/** 取消问题请求的参数。 */
export type ChatQuestionCancelInput = {
  readonly sessionID: ChatSessionID
  readonly requestID: string
}

/** ChatSurface 可展示的子代理目录项。 */
export type ChatSubagentCatalogItem = NexumSubagentCatalogItem

/** ChatSurface 可展示的子代理详情。 */
export type ChatSubagentDetail = NexumSubagentDetail
/** ChatSurface 可读取的子代理最终结果。 */
export type ChatSubagentResult = NexumSubagentResult
/** ChatSurface 可展示的 child 权限请求。 */
export type ChatSubagentPermission = NexumSubagentPermissionRequest

/** 启动子代理的请求参数。 */
export type ChatSubagentStartInput = NexumSubagentStartInput

/** 继续子代理的请求参数。 */
export type ChatSubagentPromptInput = NexumSubagentPromptInput

/** ChatSurface 与协议层之间的完整聊天能力边界。 */
export interface ChatProtocolAdapter {
  /** 加载指定会话的一页历史消息。 */
  loadHistory(input: ChatHistoryRequest): Promise<ChatHistoryPage>
  /** 加载指定会话的当前状态。 */
  loadState(sessionID: ChatSessionID): Promise<ChatStateSnapshot>
  /** 加载指定会话的持久化交互快照；旧宿主可不提供此可选能力。 */
  loadInteractions?(sessionID: ChatSessionID): Promise<readonly ChatInteraction[]>
  /** 从指定序号之后订阅会话事件。 */
  subscribeEvents(input: ChatEventSubscription): AsyncIterable<NexumEvent>
  /** 查询可用于 @skill 自动补全的技能列表。 */
  listSkills(): Promise<readonly NexumSkill[]>
  /** 查询当前 Session 的 Skill binding 状态。 */
  loadSessionSkills?(sessionID: ChatSessionID): Promise<readonly NexumSessionSkill[]>
  /** 启用当前 Session 的 Skill。 */
  enableSessionSkill?(input: { readonly sessionID: ChatSessionID; readonly skillID: string }): Promise<NexumSessionSkill>
  /** 停用当前 Session 的 Skill。 */
  disableSessionSkill?(input: { readonly sessionID: ChatSessionID; readonly skillID: string }): Promise<void>
  /** 向会话发送用户消息。 */
  sendMessage(input: ChatMessageInput): Promise<void>
  /** 将大文件以可重试的二进制 chunk 上传到 Session 附件 workspace，并等待 ready。 */
  uploadAttachmentResource?(input: ChatAttachmentResourceUploadInput): Promise<NexumAttachmentResourceRef>
  /** 向当前活动运行发送方向调整；旧宿主未提供时由 ChatSurface 显式提示不支持。 */
  steerMessage?(input: ChatMessageInput): Promise<void>
  /** 回复一个权限请求。 */
  replyPermission(input: ChatPermissionReplyInput): Promise<void>
  /** 回复一个问题请求。 */
  replyQuestion(input: ChatQuestionReplyInput): Promise<void>
  /** 取消一个待回答的问题请求。 */
  cancelQuestion(input: ChatQuestionCancelInput): Promise<void>
  /** 取消当前会话运行。 */
  cancelRun(sessionID: ChatSessionID): Promise<void>
  /** 继续一个可继续的会话运行。 */
  continueRun(sessionID: ChatSessionID): Promise<void>
  /** 更新或清除当前 Session 的提示词；缺少该能力时宿主仍可只读使用 ChatSurface。 */
  updateSessionPrompt?(input: { readonly sessionID: ChatSessionID; readonly sessionPrompt: string | null }): Promise<void>
  /** 读取当前 Session 的持久化 Goal 列表。 */
  listGoals?(sessionID: ChatSessionID): Promise<readonly NexumGoal[]>
  /** 读取一个持久化 Goal。 */
  getGoal?(input: { readonly sessionID: ChatSessionID; readonly goalID: string }): Promise<NexumGoal>
  /** 暂停 Goal。 */
  pauseGoal?(input: { readonly sessionID: ChatSessionID; readonly goalID: string }): Promise<NexumGoal>
  /** 恢复 Goal，并可传入稳定 execution identity。 */
  resumeGoal?(input: { readonly sessionID: ChatSessionID; readonly goalID: string; readonly executionID?: string }): Promise<NexumGoal>
  /** 替换未激活 Goal 的内容。 */
  replaceGoal?(input: { readonly sessionID: ChatSessionID; readonly goalID: string } & NexumGoalCreateInput): Promise<NexumGoal>
  /** 取消 Goal。 */
  cancelGoal?(input: { readonly sessionID: ChatSessionID; readonly goalID: string }): Promise<NexumGoal>
  /** 切换会话 Agent 模式；提供后输入栏内置 Plan/Build 开关，无需宿主注入。 */
  setMode?(input: { readonly sessionID: ChatSessionID; readonly mode: ChatAgentMode }): Promise<void>
  /** 切换当前 Session 的目标模式；提供后输入栏显示自动放行复选框。 */
  setGoalMode?(input: { readonly sessionID: ChatSessionID; readonly enabled: boolean }): Promise<void>
  /** 读取全局权限模式；提供后输入栏内置权限 chip 与设置弹层。 */
  loadPermissionMode?(sessionID: ChatSessionID): Promise<ChatPermissionModeSnapshot>
  /** 应用全局权限模式。 */
  applyPermissionMode?(input: { readonly sessionID: ChatSessionID; readonly mode: ChatPermissionMode }): Promise<void>
  /** 读取当前全局模型名；提供后输入栏默认显示模型 chip，宿主可经 props.model 覆盖。 */
  loadModel?(): Promise<string | undefined>
  /** 读取两个独立模型池；输入栏可据此渲染 LLM 和多模态两个 chip。 */
  loadModelPools?(): Promise<NexumModelCatalog | undefined>
  /** 读取服务端权威附件限制；旧宿主未提供时由 ChatSurface 使用默认值。 */
  loadAttachmentLimits?(): Promise<ChatAttachmentLimits>
  /** 更新当前 Session 的模型绑定；成功后下一次运行使用新选择。 */
  updateSessionModels?(input: { readonly sessionID: ChatSessionID } & NexumSessionModelUpdateInput): Promise<NexumSession>
  /** 按需读取历史消息中的图片附件；旧数据无内容或宿主不支持时返回 undefined。 */
  loadMessageAttachment?(input: { readonly sessionID: ChatSessionID; readonly messageIndex: number; readonly attachmentIndex?: number }): Promise<NexumImageAttachment | undefined>
  /** 读取当前父 Session 的子代理目录。 */
  listSubagents?(parentSessionID: ChatSessionID): Promise<readonly ChatSubagentCatalogItem[]>
  /** 读取一个子代理的安全详情。 */
  getSubagent?(input: { readonly parentSessionID: ChatSessionID; readonly childSessionID: ChatSessionID }): Promise<ChatSubagentDetail>
  /** 异步启动一个子代理并立即返回 activation receipt。 */
  startSubagent?(input: { readonly parentSessionID: ChatSessionID } & ChatSubagentStartInput): Promise<NexumSubagentActivationResponse>
  /** 向可继续的子代理发送 follow-up Prompt。 */
  promptSubagent?(input: { readonly parentSessionID: ChatSessionID; readonly childSessionID: ChatSessionID } & ChatSubagentPromptInput): Promise<NexumSubagentActivationResponse>
  /** 请求停止子代理。 */
  cancelSubagent?(input: { readonly parentSessionID: ChatSessionID; readonly childSessionID: ChatSessionID }): Promise<NexumSubagentCancelResponse>
  closeSubagent?(input: { readonly parentSessionID: ChatSessionID; readonly childSessionID: ChatSessionID }): Promise<NexumSubagentCloseResponse>
  /** 读取已经持久化的最终结果；不会订阅或拼接 child 的完整消息流。 */
  getSubagentResult?(input: { readonly parentSessionID: ChatSessionID; readonly childSessionID: ChatSessionID }): Promise<ChatSubagentResult>
  /** 读取 child 当前等待用户决策的权限请求。 */
  listSubagentPermissions?(input: { readonly parentSessionID: ChatSessionID; readonly childSessionID: ChatSessionID }): Promise<readonly ChatSubagentPermission[]>
  /** 以 parent-child scoped 身份回复 child 权限。 */
  replySubagentPermission?(input: {
    readonly parentSessionID: ChatSessionID
    readonly childSessionID: ChatSessionID
    readonly requestID: string
    readonly decision: NexumSubagentPermissionDecision
  }): Promise<void>
}

/** ChatSurface 对外暴露的稳定协议错误。 */
export class ChatProtocolError extends Error {
  readonly status: number | undefined
  readonly code: string
  readonly traceId: string | undefined

  constructor(options: { readonly code: string; readonly message: string; readonly status?: number; readonly traceId?: string }) {
    super(options.message)
    this.name = "ChatProtocolError"
    this.status = options.status
    this.code = options.code
    this.traceId = options.traceId
  }
}

/** 将 Client 或未知异常归一化为 ChatSurface 可识别的协议错误。 */
export function normalizeChatProtocolError(error: unknown): ChatProtocolError {
  if (error instanceof ChatProtocolError) return error
  if (error instanceof NexumClientError) {
    return new ChatProtocolError({
      status: error.status,
      code: error.code,
      message: error.message,
      traceId: error.traceId,
    })
  }
  if (error instanceof Error) return new ChatProtocolError({ code: "CHAT_PROTOCOL_UNKNOWN_ERROR", message: error.message })
  return new ChatProtocolError({ code: "CHAT_PROTOCOL_UNKNOWN_ERROR", message: "聊天协议请求失败" })
}

/** 创建基于 @nexum/client 的默认 ChatSurface 协议适配器。 */
export function createChatProtocolAdapter(options: NexumClientOptions = {}): ChatProtocolAdapter {
  const client = Nexum.make(options)
  const policyClient: PermissionPolicyClient = {
    apiBaseUrl: resolvePolicyBaseUrl(options),
    fetcher: options.fetch ?? globalThis.fetch.bind(globalThis),
  }
  return {
    loadHistory: async (input) => {
      const page = await readData(client.experimental.nexum.session.messages(input))
      return { ...page, messages: [...page.messages].sort((a, b) => a.index - b.index) }
    },
    loadState: (sessionID) => readData(client.experimental.nexum.session.state({ sessionID })),
    loadInteractions: (sessionID) => readData(client.experimental.nexum.session.interactions({ sessionID })),
    subscribeEvents: (input) => subscribeEvents(client, input),
    listSkills: () => readData(client.experimental.nexum.skill.list()),
    loadSessionSkills: (sessionID) => readData(client.experimental.nexum.session.skills.list({ sessionID })),
    enableSessionSkill: (input) => readData(client.experimental.nexum.session.skills.enable({ sessionID: input.sessionID, name: input.skillID })),
    disableSessionSkill: async (input) => {
      await readData(client.experimental.nexum.session.skills.disable({ sessionID: input.sessionID, name: input.skillID }))
    },
    sendMessage: async (input) => {
      await readData(client.experimental.nexum.session.prompt(input))
    },
    uploadAttachmentResource: (input) => uploadAttachmentResource(client, input),
    steerMessage: async (input) => {
      await readData(client.session.steer(input))
    },
    replyPermission: async (input) => {
      await readData(client.experimental.nexum.session.permission.reply(input))
    },
    replyQuestion: async (input) => {
      await readData(client.experimental.nexum.session.question.reply(input))
    },
    cancelQuestion: async (input) => {
      await readData(client.experimental.nexum.session.question.cancel(input))
    },
    cancelRun: async (sessionID) => {
      await readData(client.experimental.nexum.session.cancel({ sessionID }))
    },
    continueRun: async (sessionID) => {
      await readData(client.experimental.nexum.session.continue({ sessionID }))
    },
    updateSessionPrompt: async (input) => {
      await readData(client.experimental.nexum.session.update(input))
    },
    listGoals: async (sessionID) => readData(client.experimental.nexum.session.goals({ sessionID })),
    getGoal: (input) => readData(client.experimental.nexum.session.goal(input)),
    pauseGoal: (input) => readData(client.experimental.nexum.session.pauseGoal(input)),
    resumeGoal: (input) => readData(client.experimental.nexum.session.resumeGoal(input)),
    replaceGoal: (input) => readData(client.experimental.nexum.session.replaceGoal(input)),
    cancelGoal: (input) => readData(client.experimental.nexum.session.cancelGoal(input)),
    setMode: async (input) => {
      await readData(client.experimental.nexum.session.setMode(input))
    },
    setGoalMode: async (input) => {
      await readData(client.experimental.nexum.session.setGoalMode(input))
    },
    loadPermissionMode: (sessionID) => loadPermissionModeSnapshot(policyClient, sessionID),
    applyPermissionMode: (input) => applyPermissionMode(policyClient, input.sessionID, input.mode),
    loadModel: async () => {
      const config = await readData(client.experimental.nexum.model.get())
      return config?.model ?? undefined
    },
    loadModelPools: async () => {
      const catalog = (await readData(client.experimental.nexum.model.catalog())).modelPools
      if (catalog) return catalog
      const definitions = (await readData(client.experimental.nexum.models.list())).models
      const llm = definitions.filter((definition) => definition.kind === "llm")
      if (llm.length === 0) return undefined
      return {
        llm,
        multimodal: definitions.filter((definition) => definition.kind === "multimodal"),
      } satisfies NexumModelCatalog
    },
    loadAttachmentLimits: () => readData(client.experimental.nexum.attachmentLimits()),
    updateSessionModels: (input) => readData(client.experimental.nexum.session.models(input)),
    loadMessageAttachment: async (input) => {
      try {
        return await readData(client.experimental.nexum.session.attachment({ sessionID: input.sessionID, messageIndex: input.messageIndex, attachmentIndex: input.attachmentIndex }))
      } catch {
        return undefined
      }
    },
    listSubagents: async (parentSessionID) => {
      const result = await readData(client.experimental.nexum.subagent.list({ parentSessionID }))
      return result.subagents
    },
    getSubagent: (input) => readData(client.experimental.nexum.subagent.detail(input)),
    startSubagent: (input) => readData(client.experimental.nexum.subagent.start(input)),
    promptSubagent: (input) => readData(client.experimental.nexum.subagent.prompt(input)),
    cancelSubagent: (input) => readData(client.experimental.nexum.subagent.cancel(input)),
    closeSubagent: (input) => readData(client.experimental.nexum.subagent.close(input)),
    getSubagentResult: (input) => readData(client.experimental.nexum.subagent.result(input)),
    listSubagentPermissions: (input) => readData(client.experimental.nexum.subagent.permissions.list(input)),
    replySubagentPermission: async (input) => {
      await readData(client.experimental.nexum.subagent.permissions.reply(input))
    },
  }
}

/** 权限策略规则的最小形状（仅组件推导模式所需字段）。 */
type PermissionPolicyRuleShape = {
  readonly scope: string
  readonly resource: string
  readonly effect: string
}

const ANY_TOOL_ACTION = "*"
/** 智能审批模式下仍要逐次询问的风险命令模式。 */
const DANGEROUS_ASK_RESOURCES: readonly string[] = ["rm *", "sudo *", "mv *", "dd *", "chmod *", "chown *"]

/** 从全局规则推导权限模式：allow `*` 之外带 ask 规则为智能，仅 allow `*` 为完全访问，其余回落到每次询问。 */
export function summarizePermissionRules(rules: readonly PermissionPolicyRuleShape[]): ChatPermissionModeSnapshot {
  const global = rules.filter((rule) => rule.scope === "global")
  const mode: ChatPermissionMode = !global.some((rule) => rule.resource === ANY_TOOL_ACTION && rule.effect === "allow")
    ? "ask"
    : global.some((rule) => rule.effect === "ask") ? "balanced" : "full"
  const extraGrants = global.filter((rule) => {
    if (rule.resource === ANY_TOOL_ACTION && rule.effect === "allow") return false
    return !(mode === "balanced" && rule.effect === "ask" && DANGEROUS_ASK_RESOURCES.includes(rule.resource))
  }).length
  return { mode, extraGrants }
}

type PermissionPolicyRule = PermissionPolicyRuleShape & { readonly id: string }

type PermissionPolicyClient = {
  readonly apiBaseUrl: string
  readonly fetcher: NexumFetch
}

function resolvePolicyBaseUrl(options: NexumClientOptions): string {
  const configured = options.baseUrl
  const location = (globalThis as { location?: { protocol: string; hostname: string } }).location
  const base = configured ?? (location ? `${location.protocol}//${location.hostname}:4097` : "http://127.0.0.1:4097")
  return base.replace(/\/$/, "")
}

async function loadPermissionModeSnapshot(policyClient: PermissionPolicyClient, sessionID: string): Promise<ChatPermissionModeSnapshot> {
  const query = sessionID ? `?sessionID=${encodeURIComponent(sessionID)}` : ""
  const data = await requestPolicy<{ rules: PermissionPolicyRule[] }>(policyClient, `/api/nexum/permission/policy${query}`)
  return summarizePermissionRules(data.rules)
}

async function applyPermissionMode(policyClient: PermissionPolicyClient, sessionID: string, mode: ChatPermissionMode): Promise<void> {
  const query = sessionID ? `?sessionID=${encodeURIComponent(sessionID)}` : ""
  const data = await requestPolicy<{ rules: PermissionPolicyRule[] }>(policyClient, `/api/nexum/permission/policy${query}`)
  const global = data.rules.filter((rule) => rule.scope === "global")
  await Promise.all(global.map((rule) =>
    requestPolicy(policyClient, `/api/nexum/permission/policy/${encodeURIComponent(rule.id)}`, { method: "DELETE" }),
  ))
  if (mode !== "ask") await createPermissionPolicyRule(policyClient, ANY_TOOL_ACTION, "allow")
  if (mode === "balanced") await Promise.all(DANGEROUS_ASK_RESOURCES.map((resource) => createPermissionPolicyRule(policyClient, resource, "ask")))
}

async function createPermissionPolicyRule(policyClient: PermissionPolicyClient, resource: string, effect: "allow" | "ask"): Promise<void> {
  await requestPolicy(policyClient, "/api/nexum/permission/policy", {
    method: "POST",
    body: JSON.stringify({ action: ANY_TOOL_ACTION, resource, effect, scope: "global" }),
  })
}

async function requestPolicy<T>(policyClient: PermissionPolicyClient, path: string, init: RequestInit = {}): Promise<T> {
  const response = await policyClient.fetcher(`${policyClient.apiBaseUrl}${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(init.headers ?? {}) },
  })
  const payload = (await response.json().catch(() => undefined)) as { data?: T; message?: string } | undefined
  if (!response.ok) throw new Error(payload?.message ?? "权限策略请求失败")
  if (payload?.data === undefined) throw new Error("权限策略响应缺少数据")
  return payload.data
}

type NexumClient = ReturnType<typeof Nexum.make>

const ATTACHMENT_RESOURCE_CHUNK_BYTES = 8 * 1024 * 1024
const ATTACHMENT_RESOURCE_STATUS_POLL_ATTEMPTS = 120
const ATTACHMENT_RESOURCE_STATUS_POLL_INTERVAL_MS = 250
const ATTACHMENT_NAME_FINGERPRINT_BYTES = 16

async function uploadAttachmentResource(client: NexumClient, input: ChatAttachmentResourceUploadInput): Promise<NexumAttachmentResourceRef> {
  throwIfAttachmentUploadAborted(input.signal)
  const attachmentNameFingerprint = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input.file.name))).slice(0, ATTACHMENT_NAME_FINGERPRINT_BYTES),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("")
  let resource = input.attachmentID
    ? await readData(client.experimental.nexum.session.attachments.status({ sessionID: input.sessionID, attachmentID: input.attachmentID }))
    : await readData(client.experimental.nexum.session.attachments.create({
        sessionID: input.sessionID,
        name: input.file.name,
        mime: input.file.type || "application/octet-stream",
        sizeBytes: input.file.size,
        idempotencyKey: `chat:${input.sessionID}:${attachmentNameFingerprint}:${input.file.size}:${input.file.lastModified}`,
      }))
  if (resource.status === "ready") return resource
  if (resource.status !== "uploading") throw new Error(`附件资源当前状态不允许上传：${resource.status}`)
  const startChunk = Math.floor((resource.receivedBytes ?? 0) / ATTACHMENT_RESOURCE_CHUNK_BYTES)
  for (let chunkIndex = startChunk, offset = startChunk * ATTACHMENT_RESOURCE_CHUNK_BYTES; offset < input.file.size; chunkIndex += 1, offset += ATTACHMENT_RESOURCE_CHUNK_BYTES) {
    throwIfAttachmentUploadAborted(input.signal)
    const bytes = new Uint8Array(await input.file.slice(offset, offset + ATTACHMENT_RESOURCE_CHUNK_BYTES).arrayBuffer())
    const chunk = await readData(client.experimental.nexum.session.attachments.chunk({
      sessionID: input.sessionID,
      attachmentID: resource.attachmentID,
      chunkIndex,
      bytes,
    }))
    input.onProgress?.(chunk.receivedBytes, input.file.size)
    resource = { ...resource, receivedBytes: chunk.receivedBytes, status: chunk.status }
  }
  throwIfAttachmentUploadAborted(input.signal)
  resource = await readData(client.experimental.nexum.session.attachments.complete({ sessionID: input.sessionID, attachmentID: resource.attachmentID }))
  for (let attempt = 0; attempt < ATTACHMENT_RESOURCE_STATUS_POLL_ATTEMPTS && resource.status === "parsing"; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, ATTACHMENT_RESOURCE_STATUS_POLL_INTERVAL_MS))
    throwIfAttachmentUploadAborted(input.signal)
    resource = await readData(client.experimental.nexum.session.attachments.status({ sessionID: input.sessionID, attachmentID: resource.attachmentID }))
  }
  if (resource.status !== "ready") throw new Error(resource.errorCode ?? `附件解析未完成：${resource.status}`)
  return resource
}

function throwIfAttachmentUploadAborted(signal: AbortSignal | undefined) {
  if (signal?.aborted) throw new DOMException("附件上传已取消", "AbortError")
}

async function readData<T>(request: Promise<NexumResponse<T>>): Promise<T> {
  try {
    return (await request).data
  } catch (error) {
    throw normalizeChatProtocolError(error)
  }
}

async function* subscribeEvents(client: NexumClient, input: ChatEventSubscription): AsyncIterable<NexumEvent> {
  try {
    for await (const event of client.experimental.nexum.session.events(
      { sessionID: input.sessionID },
      { afterSequence: input.afterSequence, signal: input.signal, headers: input.headers, onGap: input.onGap },
    )) {
      yield event
    }
  } catch (error) {
    throw normalizeChatProtocolError(error)
  }
}

export type {
  NexumEvent,
  NexumModelCatalog,
  NexumPermission,
  NexumQuestion,
  NexumSession,
  NexumSessionModelUpdateInput,
  NexumSessionMessages,
  NexumSkillMention,
  NexumSkillReference,
  NexumSkill,
  NexumSubagentActivationResponse,
  NexumSubagentCancelResponse,
  NexumSubagentCatalogItem,
  NexumSubagentDetail,
  NexumSubagentPromptInput,
  NexumSubagentStartInput,
  NexumSubagentResult,
  NexumSubagentPermissionRequest,
  NexumSubagentPermissionDecision,
}

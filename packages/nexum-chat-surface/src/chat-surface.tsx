import { For, Match, Show, Switch, createEffect, createMemo, createRenderEffect, createSignal, onCleanup } from "solid-js"
import type { Accessor, JSX } from "solid-js"
import type { NexumInteraction } from "@nexum/client"
import { ChatProtocolError, createChatProtocolAdapter } from "./index"
import type {
  ChatAgentMode,
  ChatAttachmentLimits,
  ChatHistoryPage,
  ChatPermissionMode,
  ChatProtocolAdapter,
  ChatSessionID,
  ChatStateSnapshot,
  ChatSubagentCatalogItem,
  ChatSubagentDetail,
  ChatSubagentPermission,
  ChatSubagentResult,
  NexumEvent,
  NexumGoal,
  NexumModelCatalog,
  NexumOrchestrationState,
  NexumOrchestrationTaskState,
  NexumPermission,
  NexumQuestion,
  NexumSession,
  NexumSessionMessages,
  NexumSkill,
  NexumSessionSkill,
  NexumSkillReference,
} from "./index"
import { Marked } from "marked"
import DOMPurify from "dompurify"
import { ATTACHMENT_ACCEPT, ATTACHMENT_LIMITS, DEFAULT_ATTACHMENT_LIMITS, createClipboardFiles, parseAttachmentFile, validateAttachmentBatch } from "./attachment-context"
import type { AttachmentContext } from "./attachment-context"
import { createEventConnectionCoordinator, createSurfaceLifecycleTokens } from "./chat-event-recovery"
import { projectPendingInteractions, statusForPendingInteractions } from "./interaction-recovery"
import { COMPOSER_TIP_COPY_KEYS, chatSurfaceText, normalizeChatSurfaceLocale, type ChatSurfaceCopyKey } from "./i18n"
import { chatPluginModelItemID, readChatPluginModelEvent } from "./plugin-model-protocol"
import { CHAT_FILE_CONTEXT_START, buildChatMessageInput, imageDataUrl } from "./chat-message-input"
import { isTerminalEventForSurface, isTerminalSessionStatus, shouldApplyChatStatusEvent, shouldReconcileTerminalState, terminalStatusFromEvent } from "./chat-status"
import { chatStatusAfterSessionSwitch, chatTaskDisplayStatusFromEvent, parseChatRuntimeActivity, shouldShowInlineRuntimePhase } from "./runtime-phase"
import type { ChatRuntimeActivity, ChatRuntimePhase, ChatTaskDisplayStatus } from "./runtime-phase"
import { createTaskTimerController, formatTaskElapsed, isTaskTerminalEvent, mergeChatTaskTiming, taskTimingAfterCancel, taskTimingAsFinal, taskTimingAsFinalWithStatus, taskTimingFromSummary } from "./task-timing"
import type { ChatTaskTiming, TaskTimingSummary } from "./task-timing"
import { canOfferContinueForOutcome, chatRunOutcomeFromEvent, chatRunOutcomeFromState } from "./run-outcome"
import type { ChatRunOutcome } from "./run-outcome"
import { mergeTaskProgressState, readTaskProgressEvent, subagentTaskProgress, summarizeTaskProgress, taskDependencyTitles } from "./task-progress"
export { buildChatMessageInput, composeChatPrompt, imageDataUrl, validateChatFile } from "./chat-message-input"
export { shouldApplyChatStatusEvent } from "./chat-status"

type ChatStatus = "streaming" | "running" | "waiting" | "completed" | "failed" | "cancelled"
type PendingAttachment = { readonly id: string; readonly file: File; readonly context?: AttachmentContext; readonly error?: string; readonly busy: boolean; readonly controller: AbortController }
type PermissionRequest = NexumPermission
type QuestionRequest = NexumQuestion
type ChatInteraction = NexumInteraction
type ChatInteractionAdapter = ChatProtocolAdapter & { readonly loadInteractions?: (sessionID: ChatSessionID) => Promise<readonly ChatInteraction[]> }
type ContextSource = { readonly sourceID: string; readonly kind: string; readonly path: string }
type StatusQueryInput = {
  readonly id: string
  readonly rawText: string
  readonly message: ReturnType<typeof buildChatMessageInput>
  readonly selectedSkills: readonly NexumSkillReference[]
  readonly previousAttachments: readonly PendingAttachment[]
  readonly attachmentName?: string
  readonly attachmentViews?: readonly { readonly name: string; readonly imageUrl?: string; readonly messageIndex?: number; readonly attachmentIndex?: number }[]
}
type SurfaceStatus = ChatStatus | ChatStateSnapshot["session"]["status"] | "no session" | "retrying" | "recovering" | "awaiting permission" | "awaiting question"
export type ChatPromptAdmission = "prompt" | "steer" | "status_query" | "blocked"
const NEXUM_EVENT_GAP_CODE = "NEXUM_EVENT_GAP"

/**
 * 根据当前 Session 状态选择输入的 admission 方式。
 *
 * 运行中的输入默认转为 steer，但只读进度询问走本地状态快照；权限或问题等待期间不能绕过交互确认。
 * @param status - ChatSurface 当前展示的 Session 状态
 * @param text - 用户输入
 * @returns 普通 prompt、运行中 steer、状态询问或阻断标记
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
export function resolveChatPromptAdmission(status: SurfaceStatus, text = ""): ChatPromptAdmission {
  if ((status === "running" || status === "retrying") && isChatStatusQuery(text)) return "status_query"
  if (status === "running" || status === "retrying") return "steer"
  if (status === "awaiting permission" || status === "awaiting question" || status === "recovering" || status === "no session") return "blocked"
  return "prompt"
}

/**
 * 判断当前 Session 是否允许展示人工继续入口。
 *
 * @param status - 当前 Session 的交互状态
 * @param canContinue - Runtime 计算出的可继续标记
 * @returns 是否允许展示人工继续入口
 * @author lvdaxianer@yeah.net
 * @date 2026-12-22
 */
export function canOfferContinue(status: SurfaceStatus, canContinue: boolean, goalMode = false): boolean {
  // 目标模式由 Runtime 自动推进；即使底层快照短暂暴露 canContinue，
  // 也不能把用户引导到“再发一条继续”这条人工分支。
  if (!canContinue || goalMode) return false
  return status !== "running" && status !== "retrying" && status !== "recovering" && status !== "awaiting permission" && status !== "awaiting question"
}

/**
 * 运行阶段已经提供真实状态时，忽略重复的思考心跳占位。
 *
 * 心跳用于阶段事件尚未到达时给用户反馈；阶段事件到达后再把它投影成“正在思考”，
 * 会覆盖“等待模型/执行工具/重试”等更准确的状态，并造成看起来像卡死。
 *
 * @param eventType - 事件类型
 * @param hasRuntimeActivity - 当前是否存在持久化运行阶段
 * @returns 是否应跳过思考心跳的消息投影
 * @author lvdaxianer@yeah.net
 * @date 2026-12-27
 */
export function shouldSuppressThinkingHeartbeat(eventType: string, hasRuntimeActivity: boolean): boolean {
  return eventType === "assistant.thinking" && hasRuntimeActivity
}

/**
 * 判断输入是否是不会改变运行方向的只读状态询问。
 *
 * @param text - 用户当前输入
 * @returns 是否为只读状态询问
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
export function isChatStatusQuery(text: string): boolean {
  const normalized = text.trim().toLowerCase()
  if (!normalized) return false
  if (/(改成|改为|改一下|请改|停止|不要|换成|change|switch|stop|instead|do not)/.test(normalized) && !/(什么|哪|怎样|如何|what|where|how)/.test(normalized)) return false
  return /(进度|进展|状态|做到哪|执行到哪|进行到哪|做什么|还要多久|卡住|还在跑|完成了吗|当前任务|current progress|what.*doing|where.*at|how long|status|stuck|still running|done yet|進捗|状態|どこまで|何をして|あとどのくらい|止ま)/.test(normalized)
}

/**
 * 合并 Global 与当前 Session 的 Skill，保留同名项的作用域差异。
 *
 * @param globalSkills - Runtime 级 Global Skill 摘要
 * @param sessionSkills - 当前 Session 的 Skill binding
 * @returns 可用于当前输入框补全的 Skill 摘要
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
export function mergeSkillSuggestions(
  globalSkills: readonly NexumSkill[],
  sessionSkills: readonly NexumSessionSkill[],
): readonly NexumSkill[] {
  return [...globalSkills, ...sessionSkills.flatMap((binding) => binding.skill ? [binding.skill] : [])]
}

/**
 * 合并 Session Skill 管理项；管理面板对同名项只保留当前 Session 版本。
 *
 * @param globalSkills - Runtime 级 Global Skill 摘要
 * @param sessionSkills - 当前 Session 的 Skill binding
 * @returns 管理面板使用的去重 Skill 摘要
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function mergeSessionSkillOptions(
  globalSkills: readonly NexumSkill[],
  sessionSkills: readonly NexumSessionSkill[],
): readonly NexumSkill[] {
  const known = new Map(globalSkills.map((skill) => [skill.id, skill]))
  sessionSkills.forEach((binding) => {
    if (binding.skill) known.set(binding.skill.id, binding.skill)
  })
  return [...known.values()]
}

export type ChatItemKind = "user" | "assistant" | "reasoning" | "execution" | "status" | "subagent"

export type ChatItem = {
  readonly id: string
  readonly kind: ChatItemKind
  readonly title: string
  readonly content?: string
  readonly sourceContent?: string
  readonly detail?: string
  readonly thinking?: boolean
  readonly thinkingStatus?: string
  readonly startedAt?: string
  readonly elapsedMs?: number
  readonly skillIDs?: readonly string[]
  readonly attachmentName?: string
  readonly attachmentImageUrl?: string
  readonly attachmentMessageIndex?: number
  readonly attachmentViews?: readonly { readonly name: string; readonly imageUrl?: string; readonly messageIndex?: number; readonly attachmentIndex?: number }[]
  readonly status: ChatStatus
  readonly localTime: string
  readonly eventType?: string
  /**
   * Plugin 模型调用的来源标识；推理内容必须保持原始 delta，不由前端摘要。
   */
  readonly pluginID?: string
  /**
   * Plugin 模型调用标识；同一 run 内多个插件调用可以并发交错。
   */
  readonly pluginInvocationID?: string
  /** 子代理 receipt 对应的 child Session ID，点击可打开 child 会话。 */
  readonly subagentID?: string
  /** 子代理嵌套深度，用于消息流内联 receipt 的缩进。 */
  readonly subagentDepth?: number
  /** 条目所属的运行：同一 run 的连续 agent 条目渲染为一个回合。 */
  readonly runID?: string
  /** 排序时间戳（ms）：历史项为 0，事件项取 occurredAt，本地乐观项取发送时刻。 */
  readonly at?: number
  /** 权威历史消息的 canonical index 或插值归位位置；优先于到达时间排序。 */
  readonly historyIndex?: number
  /** 已由历史消息确认的 canonical index；分页未覆盖对应页时仍保留，避免退回按本地时间沉底。 */
  readonly boundHistoryIndex?: number
  /** 历史项对应的实时时间锚点（ms），供多次历史合并时持续锚定未覆盖的实时条目。 */
  readonly historyAnchorAt?: number
  /** 事件在所属 run 内的单调 sequence；同一 run 内优先于到达时间排序。 */
  readonly eventSequence?: number
  /** 内容为 Markdown 的 status 条目（如子代理结算报告），按排版渲染而非纯文本。 */
  readonly markdown?: boolean
}

export type ChatSurfaceTheme = "light" | "dark"

/**
 * 根据编辑前后的文本变更同步 Skill 引用范围。
 * @param previousText 编辑前的用户输入
 * @param nextText 编辑后的用户输入
 * @param references 已选中的结构化 Skill 引用
 * @returns 仍然完整存在于新文本中的引用
 * @author lvdaxianer@yeah.net
 * @date 2026-11-29
 */
export function rebaseSkillReferences(
  previousText: string,
  nextText: string,
  references: readonly NexumSkillReference[],
): NexumSkillReference[] {
  const prefixLength = commonPrefixLength(previousText, nextText)
  const suffixLength = commonSuffixLength(previousText, nextText, prefixLength)
  const oldEditEnd = previousText.length - suffixLength
  const delta = nextText.length - previousText.length
  return references.flatMap((reference) => {
    const mention = reference.mention
    if (mention.end <= prefixLength) return [reference]
    if (mention.start < oldEditEnd) return []
    const start = mention.start + delta
    const end = mention.end + delta
    return nextText.slice(start, end) === mention.text ? [{ ...reference, mention: { ...mention, start, end } }] : []
  })
}

/**
 * 计算两段文本从开头开始保持不变的字符数量。
 * @param left 左侧文本
 * @param right 右侧文本
 * @returns 公共前缀长度
 * @author lvdaxianer@yeah.net
 * @date 2026-11-29
 */
function commonPrefixLength(left: string, right: string): number {
  let index = 0
  while (index < left.length && index < right.length && left[index] === right[index]) index += 1
  return index
}

/**
 * 计算两段文本在公共前缀之后的公共后缀长度，避免把编辑区域误算进后缀。
 * @param left 左侧文本
 * @param right 右侧文本
 * @param prefixLength 已知公共前缀长度
 * @returns 公共后缀长度
 * @author lvdaxianer@yeah.net
 * @date 2026-11-29
 */
function commonSuffixLength(left: string, right: string, prefixLength: number): number {
  let index = 0
  while (index < left.length - prefixLength && index < right.length - prefixLength && left[left.length - index - 1] === right[right.length - index - 1]) index += 1
  return index
}

export type ChatSurfaceProps = {
  readonly sessionID: ChatSessionID
  readonly adapter?: ChatProtocolAdapter
  readonly client?: Parameters<typeof createChatProtocolAdapter>[0]
  readonly class?: string
  /** 标头标题（如当前 Session 名称）；不设置则不渲染标头。 */
  readonly title?: string
  /**
   * 是否显示组件自带的标题栏，默认显示。
   */
  readonly showHeader?: boolean
  /**
   * 是否显示标题栏中的 Session Skills 启用/禁用行，默认显示。
   * 宿主若自行提供 Skill 管理入口（如右侧抽屉），可设为 false。
   */
  readonly showSessionSkills?: boolean
  /** 强制组件使用指定主题，不设置则使用默认亮色。 */
  readonly theme?: ChatSurfaceTheme
  /** 主 Session 历史每页加载条数，默认 30，允许范围为 1～100。 */
  readonly historyPageSize?: number
  /** 当前 UI locale；不改变 Session 已保存的 Prompt Profile。 */
  readonly locale?: string
  /** 宿主注入输入栏的扩展内容（如权限模式入口），渲染在发送键左侧。 */
  readonly composerExtras?: JSX.Element
  /** 宿主注入底栏右侧状态区的扩展内容（如 Runtime 连接入口）。 */
  readonly footerExtras?: JSX.Element
  /**
   * 组件内置 Agent 模式开关：默认由 adapter 自管理（读取会话状态、经
   * adapter.setMode 切换），无需传递任何 props；提供 onModeChange 后
   * 开关改由宿主驱动（mode 回显、modeBusy 忙碌态也随宿主传入）。
   */
  readonly mode?: "plan" | "build"
  readonly onModeChange?: (mode: "plan" | "build") => void
  /** 模式切换进行中（禁用开关并呈现忙碌态）。 */
  readonly modeBusy?: boolean
  /** 当前生效的模型名；设置后作为 chip 显示在输入栏，便于确认本轮调用走哪个模型。 */
  readonly model?: string
  /** 宿主判定当前不可发送时的提示（如未配置模型）；设置后输入、上传与发送全部禁用并展示该提示。 */
  readonly composerDisabledHint?: string
  /** 用户从组件内请求打开权限设置时调用（请求条「权限设置」）。 */
  readonly onOpenPermissionSettings?: () => void
  /** 当前 Session 进入终态时通知宿主同步外层列表。 */
  readonly onSessionStatusChange?: (sessionID: ChatSessionID, status: NexumSession["status"]) => void
  /**
   * 当前 Session 收到后台生成名称时通知宿主同步外层列表。
   */
  readonly onSessionNameChange?: (sessionID: ChatSessionID, name: string, updatedAt: string) => void
  /**
   * 当前 Session 收到 Skill registry 变更时通知宿主刷新管理列表。
   */
  readonly onSkillUpdated?: () => void
  /** 用户点击子代理时打开对应 child Session。 */
  readonly onOpenSubagent?: (subagent: ChatSubagentDetail) => void | Promise<void>
}

/**
 * 用 state/messages 快照重建 ChatSurface 的可见和可交互状态。
 *
 * @param input - 历史消息和 Session state
 * @returns 供恢复流程一次性提交的 UI 快照
 * @author lvdaxianer@yeah.net
 * @date 2026-12-07
 */
export function rebuildChatSnapshot(input: {
  readonly history: ChatHistoryPage
  readonly state: ChatStateSnapshot
  readonly currentItems?: readonly ChatItem[]
  readonly locale?: string
}) {
  const projection = projectPendingInteractions(input.state)
  const recovered = mergePendingChatItems(historyItemsFromMessages(input.history.messages, input.locale), { ...input.state, pendingPermissions: projection.permissions, pendingQuestions: projection.questions, recoveryRequired: projection.recoveryRequired }, input.locale)
  const items = mergeRecoveredChatItems(input.currentItems ?? [], recovered)
  return {
    items,
    status: statusForPendingInteractions(input.state.session.status, projection),
    canContinue: input.state.canContinue,
    canCancel: input.state.canCancel,
    permissions: [...projection.permissions],
    questions: [...projection.questions],
    lastSequence: Math.max(input.history.lastSequence ?? 0, input.state.lastSequence),
    nextBefore: input.history.nextBefore,
    hasMore: input.history.hasMore,
    snapshotID: input.history.snapshotID,
    terminal: isTerminalSessionStatus(input.state.session.status),
  }
}

const DEFAULT_HISTORY_PAGE_SIZE = 30
const MIN_HISTORY_PAGE_SIZE = 1
const MAX_HISTORY_PAGE_SIZE = 100
const subagentTranscriptPageSize = 5

/**
 * 解析主 Session 历史分页大小，并在配置缺失或超出协议范围时回退默认值。
 *
 * @param value - 宿主传入的历史分页大小
 * @returns 可发送给历史消息接口的分页大小
 * @author lvdaxianer@yeah.net
 * @date 2026-12-11
 */
export function resolveHistoryPageSize(value: number | undefined): number {
  if (value === undefined) return DEFAULT_HISTORY_PAGE_SIZE
  if (!Number.isInteger(value) || value < MIN_HISTORY_PAGE_SIZE || value > MAX_HISTORY_PAGE_SIZE) return DEFAULT_HISTORY_PAGE_SIZE
  return value
}

export const CHAT_FILE_MAX_BYTES = ATTACHMENT_LIMITS.textBytes
export const CHAT_TABLE_MAX_BYTES = ATTACHMENT_LIMITS.tableBytes
const SESSION_STATE_RECONCILIATION_MS = 5_000

const COMPOSER_TIP_SHATTER_SLICES = [
  { clip: "polygon(-2% -2%, 28% -2%, 10% 102%, -2% 102%)", origin: "14% 50%", tx: "-26px", ty: "-6px", rot: "-14deg" },
  { clip: "polygon(28% -2%, 56% -2%, 38% 102%, 10% 102%)", origin: "39% 50%", tx: "-8px", ty: "7px", rot: "9deg" },
  { clip: "polygon(56% -2%, 84% -2%, 66% 102%, 38% 102%)", origin: "62% 50%", tx: "9px", ty: "-7px", rot: "-10deg" },
  { clip: "polygon(84% -2%, 102% -2%, 102% 102%, 66% 102%)", origin: "88% 50%", tx: "28px", ty: "6px", rot: "13deg" },
] as const

type FrameCancellation = () => void
type FrameScheduler = (callback: () => void) => FrameCancellation

/**
 * 将同一帧内到达的更新按顺序合并，并支持在生命周期切换时取消。
 *
 * @param flush - 当前帧结束时消费排队更新的函数
 * @param schedule - 帧调度器，测试环境可注入确定性实现
 * @returns 添加更新和清空更新的方法
 * @author lvdaxianer@yeah.net
 * @date 2026-12-02
 */
export function createFrameBatch<T>(flush: (items: readonly T[]) => void, schedule: FrameScheduler = scheduleFrame) {
  let pending: T[] = []
  let cancel: FrameCancellation | undefined
  const push = (item: T) => {
    pending.push(item)
    if (cancel) return
    cancel = schedule(() => {
      cancel = undefined
      const items = pending
      pending = []
      if (items.length > 0) flush(items)
    })
  }
  const clear = () => {
    pending = []
    cancel?.()
    cancel = undefined
  }
  return { push, clear }
}

/**
 * 调度一次浏览器绘制帧，并在无浏览器帧 API 的测试环境回退到微任务。
 *
 * @param callback - 帧结束时执行的回调
 * @returns 取消当前调度的函数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-02
 */
function scheduleFrame(callback: () => void): FrameCancellation {
  if (typeof globalThis.requestAnimationFrame === "function") {
    const frameID = globalThis.requestAnimationFrame(callback)
    return () => globalThis.cancelAnimationFrame(frameID)
  }
  let cancelled = false
  queueMicrotask(() => {
    if (!cancelled) callback()
  })
  return () => {
    cancelled = true
  }
}

/** 组件内置权限模式选项（chip + 设置弹层）。 */
const permissionModeOptions: ReadonlyArray<{
  readonly value: ChatPermissionMode
  readonly icon: string
  readonly labelKey: "permissionAsk" | "permissionBalanced" | "permissionFull"
  readonly descriptionKey: "permissionAskDescription" | "permissionBalancedDescription" | "permissionFullDescription"
}> = [
  { value: "ask", icon: "✋", labelKey: "permissionAsk", descriptionKey: "permissionAskDescription" },
  { value: "balanced", icon: "🛡", labelKey: "permissionBalanced", descriptionKey: "permissionBalancedDescription" },
  { value: "full", icon: "⚡", labelKey: "permissionFull", descriptionKey: "permissionFullDescription" },
]
const LEGACY_CHAT_FILE_NAME_PREFIX = "【文件："
const LEGACY_CHAT_FILE_END_MARKER = "【文件结束】"
const markdown = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    link({ href, title, tokens }) {
      const titleAttr = title ? ` title="${escapeAttribute(title)}"` : ""
      const text = this.parser.parseInline(tokens)
      return `<a href="${escapeAttribute(href)}"${titleAttr} target="_blank" rel="noopener noreferrer">${text}</a>`
    },
  },
})

function imageAttachmentPreview(file: AttachmentContext) {
  return file.kind === "image" ? { src: imageDataUrl(file), name: file.name } : undefined
}

function formatAttachmentBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function taskSummaryFromUnknown(value: unknown): TaskTimingSummary | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined
  const candidate = value as Record<string, unknown>
  const executionID = stringValue(candidate.executionID)
  const status = candidate.status
  if (!executionID || (status !== "running" && status !== "waiting" && status !== "final")) return undefined
  const taskStartedAt = stringValue(candidate.taskStartedAt)
  if (!taskStartedAt) return undefined
  return {
    executionID,
    status,
    taskStartedAt,
    ...(stringValue(candidate.taskCompletedAt) ? { taskCompletedAt: stringValue(candidate.taskCompletedAt) } : {}),
    ...(typeof candidate.taskElapsedMs === "number" ? { taskElapsedMs: candidate.taskElapsedMs } : {}),
  }
}

/** 渲染不可信模型输出，并限制链接打开行为。 */
/** 消息复制按钮：点击写入剪贴板，短暂显示「已复制」反馈。 */
function MessageCopyButton(props: { readonly text: string; readonly locale?: string }) {
  const [copied, setCopied] = createSignal(false)
  let resetTimer: ReturnType<typeof setTimeout> | undefined
  const label = () => chatSurfaceText(props.locale, copied() ? "copyMessageDone" : "copyMessage")
  async function copyText() {
    try {
      await navigator.clipboard.writeText(props.text)
    } catch {
      const helper = document.createElement("textarea")
      helper.value = props.text
      helper.style.position = "fixed"
      helper.style.opacity = "0"
      document.body.appendChild(helper)
      helper.select()
      document.execCommand("copy")
      helper.remove()
    }
    setCopied(true)
    if (resetTimer) clearTimeout(resetTimer)
    resetTimer = setTimeout(() => setCopied(false), 1500)
  }
  onCleanup(() => { if (resetTimer) clearTimeout(resetTimer) })
  return (
    <button
      type="button"
      class="nexum-chat-copy-button"
      classList={{ "is-copied": copied() }}
      title={label()}
      aria-label={label()}
      aria-live="polite"
      onClick={() => void copyText()}
    >
      <Show
        when={copied()}
        fallback={<svg viewBox="0 0 14 14" width="13" height="13" fill="none" aria-hidden="true"><rect x="4.5" y="4.5" width="8" height="8" rx="1.5" stroke="currentColor" stroke-width="1.2" /><path d="M9.5 4.5V3a1.5 1.5 0 0 0-1.5-1.5H3A1.5 1.5 0 0 0 1.5 3v5A1.5 1.5 0 0 0 3 9.5h1.5" stroke="currentColor" stroke-width="1.2" /></svg>}
      >
        <svg viewBox="0 0 14 14" width="13" height="13" fill="none" aria-hidden="true"><path d="m2.5 7.2 3 3 6-6.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </Show>
      <Show when={copied()} fallback={<small>{chatSurfaceText(props.locale, "copyAction")}</small>}><small>{label()}</small></Show>
    </button>
  )
}

/** 按空行拆分顶层 Markdown 块，保留代码围栏（含未闭合围栏）内部的空行。 */
export function splitMarkdownBlocks(content: string): readonly string[] {
  if (!content) return []
  const blocks: string[] = []
  let current = ""
  let fence: string | undefined
  for (const line of content.split("\n")) {
    const marker = line.trimStart().match(/^(`{3,}|~{3,})/)?.[1]
    if (marker) {
      if (!fence) fence = marker
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = undefined
    }
    if (!fence && line.trim() === "" && current.trim()) {
      blocks.push(current)
      current = ""
      continue
    }
    current += `${current ? "\n" : ""}${line}`
  }
  if (current) blocks.push(current)
  return blocks
}

/** 模块级 LRU：跨消息组件共享，重复出现的相同分块（如重复代码片段）也只解析一次。 */
const MARKDOWN_BLOCK_CACHE_LIMIT = 256
const markdownBlockCache = new Map<string, string>()

/** 相同分块只解析一次，长文重复渲染时避免对未变化的前置块重复跑 Markdown + 消毒。 */
export function createMarkdownBlockCache(render: (block: string) => string): (block: string) => string {
  return (block) => {
    const cached = markdownBlockCache.get(block)
    if (cached !== undefined) {
      // 命中后刷新插入序，让稳定头部块在容量淘汰时最后出局。
      markdownBlockCache.delete(block)
      markdownBlockCache.set(block, cached)
      return cached
    }
    const html = render(block)
    while (markdownBlockCache.size >= MARKDOWN_BLOCK_CACHE_LIMIT) {
      const oldest = markdownBlockCache.keys().next().value
      if (oldest === undefined) break
      markdownBlockCache.delete(oldest)
    }
    markdownBlockCache.set(block, html)
    return html
  }
}

function MarkdownView(props: { readonly content: string; readonly class?: string }) {
  const renderBlock = createMarkdownBlockCache((block) => DOMPurify.sanitize(markdown.parse(block, { async: false })))
  const [blocks, setBlocks] = createSignal<readonly string[]>(splitMarkdownBlocks(props.content).map(renderBlock))
  const batch = createFrameBatch<string>((contents) => {
    const latest = contents.at(-1)
    if (latest !== undefined) setBlocks(splitMarkdownBlocks(latest).map(renderBlock))
  })
  createEffect(() => { batch.push(props.content) })
  onCleanup(() => batch.clear())
  // <For> 按字符串值复用未变化的块节点，长文更新只重绘变化的尾块。
  return <div class={props.class}><For each={blocks()}>{(html) => <div class="nexum-chat-markdown-block" innerHTML={html} />}</For></div>
}

const ATTACHMENT_DERIVED_RE = /<attachment-derived-content>([\s\S]*?)<\/attachment-derived-content>/

/** 把用户消息正文切成普通段落与附件解析块，解析块默认折叠展示。 */
function splitAttachmentDerived(content: string): { readonly text: string; readonly derived: boolean }[] {
  const segments: { text: string; derived: boolean }[] = []
  let rest = content
  while (rest.length > 0) {
    const match = ATTACHMENT_DERIVED_RE.exec(rest)
    if (!match) {
      segments.push({ text: rest, derived: false })
      break
    }
    if (match.index > 0) segments.push({ text: rest.slice(0, match.index), derived: false })
    segments.push({ text: match[1] ?? "", derived: true })
    rest = rest.slice(match.index + match[0].length)
  }
  return segments
}

function AttachmentDerivedBlock(props: { readonly content: string; readonly locale?: string }) {
  const [expanded, setExpanded] = createSignal(false)
  return (
    <div class="nexum-chat-derived" classList={{ "is-expanded": expanded() }}>
      <button type="button" class="nexum-chat-derived-toggle" aria-expanded={expanded()} onClick={() => setExpanded((value) => !value)}>
        <span class="nexum-chat-derived-caret" aria-hidden="true">▸</span>
        {chatSurfaceText(props.locale, "attachmentDerivedTitle")}
      </button>
      <Show when={expanded()}>
        <div class="nexum-chat-derived-body"><MarkdownView content={props.content} /></div>
      </Show>
    </div>
  )
}

/** 流式边输出边排版：空行已分隔的稳定块按缓存 HTML 渲染，只有仍在增长的
    尾块按纯文本渲染；尾块跨空行提交后转为 Markdown 块，每帧不整篇重解析。 */
function LiveMarkdownView(props: { readonly content: string; readonly class?: string }) {
  const renderBlock = createMarkdownBlockCache((block) => DOMPurify.sanitize(markdown.parse(block, { async: false })))
  const toView = (content: string) => {
    const parts = splitMarkdownBlocks(content)
    return { settled: parts.slice(0, -1).map(renderBlock), tail: parts.at(-1) ?? "" }
  }
  const [target, setTarget] = createSignal(props.content)
  // 上游 SSE 常按突发批次到达，直接渲染会出现一卡一卡的块状更新；这里按实际帧
  // 间隔匀速揭示目标文本（约 40 字/秒，积压略加速封顶 240），流停顿超过 0.9s 才追平，
  // 呈现缓慢连续的打字机效果；追平后停止调度，无空转开销。
  const [shown, setShown] = createSignal(props.content)
  const [view, setView] = createSignal(toView(props.content))
  let lastArrivalAt = Date.now()
  let lastFrameAt = 0
  let carry = 0
  let frameID: number | undefined
  const reveal = () => {
    frameID = undefined
    const full = target()
    const current = shown()
    if (current === full) return
    const now = Date.now()
    const idle = now - lastArrivalAt
    const remaining = full.length - current.length
    if (idle > 900 || remaining < 0) {
      carry = 0
      lastFrameAt = now
      setShown(full)
      return
    }
    carry += Math.min(240, 40 + remaining / 8) * Math.min(0.25, (now - lastFrameAt) / 1000)
    lastFrameAt = now
    const advance = Math.floor(carry)
    if (advance < 1) {
      frameID = globalThis.requestAnimationFrame(reveal)
      return
    }
    carry -= advance
    setShown(full.slice(0, current.length + Math.min(remaining, advance)))
    frameID = globalThis.requestAnimationFrame(reveal)
  }
  const batch = createFrameBatch<string>((contents) => {
    const latest = contents.at(-1)
    if (latest === undefined) return
    setTarget(latest)
    lastArrivalAt = Date.now()
    if (typeof globalThis.requestAnimationFrame !== "function") setShown(latest)
    else if (frameID === undefined && latest !== shown()) {
      lastFrameAt = Date.now()
      frameID = globalThis.requestAnimationFrame(reveal)
    }
  })
  createEffect(() => { batch.push(props.content) })
  createEffect(() => { setView(toView(shown())) })
  onCleanup(() => {
    batch.clear()
    if (frameID !== undefined && typeof globalThis.cancelAnimationFrame === "function") globalThis.cancelAnimationFrame(frameID)
  })
  return <div class={props.class}>
    <For each={view().settled}>{(html) => <div class="nexum-chat-markdown-block" innerHTML={html} />}</For>
    <div class="nexum-chat-markdown-live-tail">{view().tail}</div>
  </div>
}

/** 完整的、以 Session 为边界的可嵌入聊天组件。 */
export function ChatSurface(props: ChatSurfaceProps) {
  const adapter = props.adapter ?? createChatProtocolAdapter(props.client)
  const locale = () => normalizeChatSurfaceLocale(props.locale)
  const historyPageSize = createMemo(() => resolveHistoryPageSize(props.historyPageSize))
  const copy = (key: ChatSurfaceCopyKey, values?: Readonly<Record<string, string | number>>) => chatSurfaceText(locale(), key, values)
  const permissionOptions = () => permissionModeOptions.map((option) => ({
    ...option,
    label: copy(option.labelKey),
    description: copy(option.descriptionKey),
  }))
  const [prompt, setPrompt] = createSignal("")
  const [composerTipIndex, setComposerTipIndex] = createSignal(0)
  const [composerTipPaused, setComposerTipPaused] = createSignal(false)
  const [shatterTip, setShatterTip] = createSignal<{ id: number; text: string }>()
  let shatterTipSeq = 0
  const [status, setStatus] = createSignal<SurfaceStatus>("no session")
  const [activity, setActivity] = createSignal<ChatRuntimeActivity | undefined>()
  const [chatItems, setChatItems] = createSignal<ChatItem[]>([])
  /** 已经渲染过的条目 id：只有首次出现的条目才播放入场动画，流式更新重挂载不重复播放。 */
  const renderedItemIDs = new Set<string>()
  const markItemNew = (id: string) => {
    if (renderedItemIDs.has(id)) return false
    renderedItemIDs.add(id)
    return true
  }
  const [permissions, setPermissions] = createSignal<PermissionRequest[]>([])
  const [questions, setQuestions] = createSignal<QuestionRequest[]>([])
  const [recoveryRequired, setRecoveryRequired] = createSignal<readonly NonNullable<ChatStateSnapshot["recoveryRequired"]>[number][]>([])
  const [questionAnswers, setQuestionAnswers] = createSignal<Record<string, string[][]>>({})
  const [skills, setSkills] = createSignal<readonly NexumSkill[]>([])
  const [sessionSkills, setSessionSkills] = createSignal<readonly NexumSessionSkill[]>([])
  const [sessionSkillBusy, setSessionSkillBusy] = createSignal("")
  const [selectedSkillReferences, setSelectedSkillReferences] = createSignal<NexumSkillReference[]>([])
  /** 会话级 token 用量累计（run.usage 事件累加）与最新上下文估算 token 数。 */
  const [tokenUsage, setTokenUsage] = createSignal({ prompt: 0, completion: 0, calls: 0 })
  const [contextTokens, setContextTokens] = createSignal<number | undefined>(undefined)
  const [permissionMode, setPermissionMode] = createSignal<ChatPermissionMode | undefined>(undefined)
  const [permissionExtraGrants, setPermissionExtraGrants] = createSignal(0)
  const [permissionBusy, setPermissionBusy] = createSignal(false)
  const [permissionError, setPermissionError] = createSignal("")
  const [permissionOpen, setPermissionOpen] = createSignal(false)
  /** 组件内置控制组状态：Agent 模式与全局权限模式默认由 adapter 驱动，宿主可经 props 接管。 */
  const [agentMode, setAgentMode] = createSignal<ChatAgentMode>("build")
  const [internalModeBusy, setInternalModeBusy] = createSignal(false)
  const [modeError, setModeError] = createSignal("")
  const [goalMode, setGoalMode] = createSignal(false)
  const [goalModeBusy, setGoalModeBusy] = createSignal(false)
  const [goalModeError, setGoalModeError] = createSignal("")
  const [goals, setGoals] = createSignal<readonly NexumGoal[]>([])
  const [taskProgress, setTaskProgress] = createSignal<readonly NexumOrchestrationState[]>([])
  const [taskProgressOpen, setTaskProgressOpen] = createSignal(false)
  const [subagents, setSubagents] = createSignal<ChatSubagentCatalogItem[]>([])
  /** 每个 child Session 的观察流只更新卡片，不写入父 Session 消息流。 */
  const [subagentActivity, setSubagentActivity] = createSignal<Record<string, string>>({})
  const [goalBusy, setGoalBusy] = createSignal("")
  const [goalError, setGoalError] = createSignal("")
  const [goalCancelConfirm, setGoalCancelConfirm] = createSignal("")
  const [adapterModel, setAdapterModel] = createSignal<string | undefined>(undefined)
  const [modelPools, setModelPools] = createSignal<NexumModelCatalog | undefined>()
  const [selectedLLM, setSelectedLLM] = createSignal("")
  const [selectedMultimodal, setSelectedMultimodal] = createSignal<string | undefined>()
  const [modelPickerOpen, setModelPickerOpen] = createSignal(false)
  const [modelQuery, setModelQuery] = createSignal("")
  const [modelHasMoreBelow, setModelHasMoreBelow] = createSignal(false)
  const [modelBusy, setModelBusy] = createSignal(false)
  const [modelError, setModelError] = createSignal("")
  const [taskTiming, setTaskTiming] = createSignal<ChatTaskTiming | undefined>()
  const [taskClock, setTaskClock] = createSignal(Date.now())
  let taskTimingSequence = 0
  const skillRegistryToolCalls = new Set<string>()
  const taskTimer = createTaskTimerController(() => setTaskClock(Date.now()))

  const taskElapsed = createMemo(() => {
    const task = taskTiming()
    taskClock()
    if (!task) return 0
    if (task.taskElapsedMs !== undefined) return Math.max(0, task.taskElapsedMs)
    const startedAt = Date.parse(task.taskStartedAt ?? "")
    return Number.isFinite(startedAt) ? Math.max(0, Date.now() - startedAt) : 0
  })
  const taskStatusCopy = (displayStatus: ChatTaskDisplayStatus) => displayStatus === "waiting"
    ? copy("taskWaiting")
    : displayStatus === "recovery"
      ? copy("taskRecovery")
      : displayStatus === "checking"
        ? copy("taskChecking")
        : displayStatus === "continuing"
          ? copy("taskContinuing")
          : displayStatus === "needs_attention"
            ? copy("taskNeedsAttention")
            : displayStatus === "verified"
              ? copy("taskVerified")
              : displayStatus === "final"
                ? copy("taskFinished")
                : copy("taskRunning")

  const currentTaskProgress = createMemo(() => {
    const plans = taskProgress().filter((item) => (item.tasks?.length ?? 0) > 0)
    return plans[plans.length - 1] ?? subagentTaskProgress(subagents(), subagentActivity())
  })
  const taskProgressStatusLabel = (task: NexumOrchestrationTaskState) => {
    switch (task.status) {
      case "completed": return copy("taskFinished")
      case "running": return copy("taskRunning")
      case "failed": return copy("taskStatusFailed")
      case "blocked": return copy("taskStatusBlocked")
      case "cancelled": return copy("taskStatusCancelled")
      case "queued": return copy("taskStatusQueued")
    }
  }
  const taskProgressStatusIcon = (status: NexumOrchestrationTaskState["status"]) => (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class={status === "running" ? "is-spinning" : undefined} aria-hidden="true">
      <Switch>
        <Match when={status === "completed"}><path d="m3.5 8.2 3 3 6-6.4" /></Match>
        <Match when={status === "running"}><circle cx="8" cy="8" r="4.5" stroke-dasharray="19 11" /></Match>
        <Match when={status === "failed"}><path d="M8 4v4.5M8 11.5h.01" /></Match>
        <Match when={status === "blocked"}><path d="M5.8 5.5v5M10.2 5.5v5" /></Match>
        <Match when={status === "cancelled"}><path d="m5 5 6 6M11 5l-6 6" /></Match>
        <Match when={status === "queued"}><circle cx="8" cy="8" r="4.5" stroke-dasharray="2 2.2" /></Match>
      </Switch>
    </svg>
  )

  createEffect(() => {
    const task = taskTiming()
    if (!task || task.displayStatus === "final") {
      taskTimer.stop()
      return
    }
    setTaskClock(Date.now())
    taskTimer.start()
    onCleanup(() => taskTimer.stop())
  })
  onCleanup(() => taskTimer.stop())

  /** 全局模型名经 adapter 加载一次；宿主传入 props.model 时优先。 */
  createEffect(() => {
    if (!adapter.loadModel) return
    void adapter.loadModel().then((model) => {
      if (model) setAdapterModel(model)
    }).catch(() => undefined)
  })
  createEffect(() => {
    if (!adapter.loadModelPools) return
    void adapter.loadModelPools().then(setModelPools).catch(() => undefined)
  })
  /** @ 建议列表的高亮项（↑↓ 移动）与 Esc 关闭标记（输入变化时重置）。 */
  const [activeSuggestion, setActiveSuggestion] = createSignal(0)
  const [suggestionsDismissed, setSuggestionsDismissed] = createSignal(false)
  const [activeSkillIDs, setActiveSkillIDs] = createSignal<string[]>([])
  const [contextSources, setContextSources] = createSignal<ContextSource[]>([])
  const [historyBefore, setHistoryBefore] = createSignal<number | undefined>()
  const [historySnapshot, setHistorySnapshot] = createSignal<string | undefined>()
  const [historyHasMore, setHistoryHasMore] = createSignal(false)
  const [historyLoading, setHistoryLoading] = createSignal(false)
  const [historyError, setHistoryError] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [pendingDecisionID, setPendingDecisionID] = createSignal("")
  const [pendingQuestionID, setPendingQuestionID] = createSignal("")
  const [continueAvailable, setContinueAvailable] = createSignal(false)
  const [canCancel, setCanCancel] = createSignal(false)
  const [continueBusy, setContinueBusy] = createSignal(false)
  const [cancelBusy, setCancelBusy] = createSignal(false)
  const [cancelConfirmOpen, setCancelConfirmOpen] = createSignal(false)
  const [sessionPrompt, setSessionPrompt] = createSignal("")
  const [sessionPromptDraft, setSessionPromptDraft] = createSignal("")
  const [sessionPromptOpen, setSessionPromptOpen] = createSignal(false)
  const [sessionPromptBusy, setSessionPromptBusy] = createSignal(false)
  const [sessionPromptError, setSessionPromptError] = createSignal("")
  const [notice, setNotice] = createSignal("")
  const [subagentPrompt, setSubagentPrompt] = createSignal("")
  const [subagentPromptTarget, setSubagentPromptTarget] = createSignal("")
  const [subagentBusy, setSubagentBusy] = createSignal("")
  const [subagentError, setSubagentError] = createSignal("")
  const [subagentPermissionError, setSubagentPermissionError] = createSignal("")
  const [subagentResults, setSubagentResults] = createSignal<Record<string, ChatSubagentResult>>({})
  const [subagentPermissions, setSubagentPermissions] = createSignal<Record<string, readonly ChatSubagentPermission[]>>({})
  /** 每个 child 的事件摘要仅用于列表行；完整 transcript 使用独立的 child ChatItem 投影。 */
  const [subagentActivityLog, setSubagentActivityLog] = createSignal<Record<string, readonly ChatSubagentActivityEntry[]>>({})
  /** 当前打开只读 child transcript modal 的 Session ID，同时只打开一个。 */
  const [subagentLiveTarget, setSubagentLiveTarget] = createSignal("")
  /** 当前只读 child transcript modal 的完整投影。 */
  const [subagentTranscriptItems, setSubagentTranscriptItems] = createSignal<Record<string, readonly ChatItem[]>>({})
  const [subagentTranscriptLoading, setSubagentTranscriptLoading] = createSignal("")
  const [subagentTranscriptErrors, setSubagentTranscriptErrors] = createSignal<Record<string, string>>({})
  const [pendingAttachments, setPendingAttachments] = createSignal<readonly PendingAttachment[]>([])
  const [attachmentLimits, setAttachmentLimits] = createSignal<ChatAttachmentLimits>(DEFAULT_ATTACHMENT_LIMITS)
  const [previewImage, setPreviewImage] = createSignal<{ readonly src: string; readonly name: string }>()
  const fileBusy = createMemo(() => pendingAttachments().some((entry) => entry.busy))
  const fileError = createMemo(() => pendingAttachments().find((entry) => entry.error)?.error ?? "")
  const pendingAttachmentBytes = createMemo(() => pendingAttachments().reduce((total, entry) => total + entry.file.size, 0))
  let attachmentLimitsLoadSequence = 0

  createEffect(() => {
    props.sessionID
    const loadSequence = ++attachmentLimitsLoadSequence
    setAttachmentLimits(DEFAULT_ATTACHMENT_LIMITS)
    if (!adapter.loadAttachmentLimits) return
    void adapter.loadAttachmentLimits().then((limits) => {
      if (loadSequence === attachmentLimitsLoadSequence) setAttachmentLimits(limits)
    }).catch(() => {
      if (loadSequence !== attachmentLimitsLoadSequence) return
      setAttachmentLimits(DEFAULT_ATTACHMENT_LIMITS)
      setNotice(copy("attachmentLimitsLoadFailed"))
    })
  })

  let conversationBody: HTMLDivElement | undefined
  let taskProgressRoot: HTMLDivElement | undefined
  createEffect(() => {
    if (!taskProgressOpen()) return
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (taskProgressRoot && event.target instanceof Node && !taskProgressRoot.contains(event.target)) setTaskProgressOpen(false)
    }
    document.addEventListener("pointerdown", closeOnOutsidePointer)
    onCleanup(() => document.removeEventListener("pointerdown", closeOnOutsidePointer))
  })
  /** 程序性滚动标记：程序化设置 scrollTop 触发的 scroll 事件不参与 followTail 判定，
      否则 content-visibility 的估算高度修正会把「距底距离」算大，误判为用户离开底部。 */
  let programmaticScroll = false
  /** 最近一次用户滚动意图（滚轮/触摸/滚动条拖拽）的时间：只有用户意图窗口内的
      scroll 事件才允许改变 followTail，浏览器 scroll anchoring 等被动调整不会打断跟随。 */
  let userScrollIntentAt = 0
  let fileInput: HTMLInputElement | undefined
  let streamController: AbortController | undefined
  let sessionPromptTextarea: HTMLTextAreaElement | undefined
  let modelPickerElement: HTMLDivElement | undefined
  let modelPopoverBody: HTMLDivElement | undefined
  const lifecycleTokens = createSurfaceLifecycleTokens()
  let promptSequence = 0
  let skillLoadSequence = 0
  let subagentLoadSequence = 0
  let subagentTranscriptLoadSequence = 0
  let subagentTrigger: HTMLElement | undefined
  let surfaceRoot: HTMLElement | undefined
  let gapRecoveryAttempted = false
  let recoveryGeneration = 0
  let interactionRefreshGeneration = 0
  let stateReconciliationKey = ""
  const [followTail, setFollowTail] = createSignal(true)
  const connectionCoordinator = createEventConnectionCoordinator()
  const seenEventIDs = new Map<string, Set<string>>()
  const eventSequences = new Map<string, number>()
  const subagentControllers = new Map<string, AbortController>()
  const subagentReconnectTimers = new Map<string, ReturnType<typeof setTimeout>>()
  const subagentPermissionVersions = new Map<string, number>()
  const eventBatch = createFrameBatch(
    (entries: readonly { readonly event: NexumEvent; readonly id: string; readonly currentLifecycle: number }[]) => {
      const latest = entries.at(-1)
      if (!latest || !isCurrent(latest.id, latest.currentLifecycle)) return
      setChatItems((current) => entries.reduce((items, entry) => {
        if (!isCurrent(entry.id, entry.currentLifecycle)) return items
        return projectChatEvent(items, entry.event, locale())
      }, current))
    },
  )
  const tailScrollBatch = createFrameBatch(() => {
    if (!followTail() || !conversationBody) return
    scrollToTail()
  })

  function scrollToTail() {
    if (!conversationBody) return
    setScrollTopProgrammatically(conversationBody.scrollHeight)
    // content-visibility 的估算高度会在底部条目物化后修正 scrollHeight，下一帧再对齐一次。
    requestAnimationFrame(() => {
      if (followTail() && conversationBody) setScrollTopProgrammatically(conversationBody.scrollHeight)
    })
  }

  function setScrollTopProgrammatically(value: number) {
    if (!conversationBody) return
    // 已在底部时不写入：避免与浏览器 scroll anchoring 形成互相纠正的振荡（页面抖动）。
    if (conversationBody.scrollHeight - conversationBody.scrollTop - conversationBody.clientHeight < 2) return
    programmaticScroll = true
    conversationBody.scrollTop = value
    // 滚动事件在下一帧渲染前派发；帧末清除标记，避免残留吞掉用户的滚动。
    requestAnimationFrame(() => { programmaticScroll = false })
  }

  const shortcutHint = () => `${copy("enterSend")} · ${copy("shiftNewline")} · ${copy("citeSkill")}`
  const composerTips = () => [shortcutHint(), ...COMPOSER_TIP_COPY_KEYS.map((key) => copy(key))]
  createEffect(() => {
    if (composerTipPaused() || prompt().trim()) return
    const timer = globalThis.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return
      const tips = composerTips()
      const current = composerTipIndex()
      setShatterTip({ id: ++shatterTipSeq, text: tips[current] ?? shortcutHint() })
      setComposerTipIndex((current + 1) % tips.length)
    }, 2000)
    onCleanup(() => globalThis.clearInterval(timer))
  })
  createEffect(() => {
    const current = shatterTip()
    if (!current) return
    const timer = globalThis.setTimeout(() => {
      setShatterTip((active) => active?.id === current.id ? undefined : active)
    }, 420)
    onCleanup(() => globalThis.clearTimeout(timer))
  })

  const inputAdmission = createMemo(() => resolveChatPromptAdmission(status()))
  const inputLocked = createMemo(() => inputAdmission() === "blocked")
  const activeRunLocked = createMemo(() => inputAdmission() === "steer")
  const orderedChatItems = createMemo(() => orderChatItems(chatItems()))
  // 内容不变时返回上一次的 Set：流式增量不该让每一行的 turnStart 判定都重跑。
  const agentTurnStarts = createMemo(
    (previous: ReadonlySet<string>) => reuseStringSet(previous, turnStartIDs(orderedChatItems())),
    new Set<string>(),
  )
  // 连续多条已收口思考合并为一组：组首条目带「还有 N 段」展开钮，跟随者默认隐藏，
  // 避免长任务逐步骤的思考头行把消息流刷屏。流式思考天然打断分组，始终完整显示。
  const reasoningStreaks = createMemo(() => {
    const heads = new Map<string, number>()
    const followers = new Map<string, string>()
    let streak: string[] = []
    const flush = () => {
      if (streak.length <= 1) return
      heads.set(streak[0]!, streak.length - 1)
      for (const id of streak.slice(1)) followers.set(id, streak[0]!)
    }
    for (const item of orderedChatItems()) {
      if (item.kind === "reasoning" && item.status === "completed") {
        streak.push(item.id)
        continue
      }
      flush()
      streak = []
    }
    flush()
    return { heads, followers }
  })
  const [expandedStreakIDs, setExpandedStreakIDs] = createSignal<ReadonlySet<string>>(new Set())
  const toggleReasoningStreak = (headID: string) => {
    const next = new Set(expandedStreakIDs())
    if (next.has(headID)) next.delete(headID)
    else next.add(headID)
    setExpandedStreakIDs(next)
  }
  // 每个 Agent 回合的实时统计（按 runID 聚合）：工具数、失败数、等待权限数。
  const turnStatsByRun = createMemo(() => {
    const stats = new Map<string, { tools: number; failed: number; waiting: number }>()
    for (const item of orderedChatItems()) {
      if (!AGENT_TURN_KINDS.has(item.kind)) continue
      const runID = item.runID ?? item.id
      const entry = stats.get(runID) ?? { tools: 0, failed: 0, waiting: 0 }
      if (item.kind === "execution") {
        if (item.eventType === "permission.requested") {
          if (item.status === "waiting") entry.waiting += 1
        } else {
          entry.tools += 1
          if (item.status === "failed") entry.failed += 1
        }
      }
      stats.set(runID, entry)
    }
    return stats
  })
  // 连续回合的统计相同时只在首个回合头显示药丸：长任务逐步骤执行时
  // 「N 工具 · 0 失败」不会每步重复一遍。
  const visibleTurnStats = createMemo(() => {
    const visible = new Map<string, { tools: number; failed: number; waiting: number }>()
    let lastKey = ""
    for (const item of orderedChatItems()) {
      if (!agentTurnStarts().has(item.id)) continue
      const stats = turnStatsByRun().get(item.runID ?? item.id)
      if (!stats) continue
      const key = `${stats.tools}/${stats.failed}/${stats.waiting}`
      if (key !== lastKey) visible.set(item.id, stats)
      lastKey = key
    }
    return visible
  })
  // 时间线尾部的实时状态：最后一个仍处活动态的 Agent 条目（无则 undefined）。
  // 时间线尾部的实时状态（思考条目 kind 为 status，由 liveTailFromItems 识别）。
  const liveTailItem = createMemo(() => liveTailFromItems(orderedChatItems()))
  // 活动条目已在流末尾且用户正在跟随滚动时，条目自身可见则不重复渲染尾部行；
  // 碎片推理等不可见形态即使处于流末尾也需要尾行代言。
  const showLiveTail = createMemo(() => {
    const item = liveTailItem()
    if (!item) return false
    const items = orderedChatItems()
    if (items.at(-1)?.id !== item.id) return true
    return !followTail() || !tailItemSelfVisible(item)
  })
  // 运行未结束且尾部尚无流式正文/思考时，在消息流内兜底展示当前阶段（切回会话、快照恢复后同样生效）。
  const currentRuntimeStatusText = createMemo(() => {
    const current = activity()
    if (current) return runtimePhaseLabel(current.phase, locale())
    if (status() === "running") return runtimePhaseLabel("preparing", locale())
    return statusLabel(status(), locale())
  })
  const showInlineRuntimePhase = createMemo(() => {
    const tail = orderedChatItems().at(-1)
    return shouldShowInlineRuntimePhase({
      status: status(),
      liveTailVisible: showLiveTail(),
      ...(tail ? { tail: { kind: tail.kind, status: tail.status, ...(tail.thinking !== undefined ? { thinking: tail.thinking } : {}), contentLength: (tail.content ?? "").trim().length } } : {}),
    })
  })
  /**
   * 消息流的稳定行：每个条目 id 对应身份固定的行对象，内容更新经行内信号下发。
   * <For> 按引用复用行，流式增量只更新文本节点，不再整棵重建条目 DOM（闪烁根源）。
   */
  const streamRowMap = new Map<string, { readonly id: string; readonly item: Accessor<ChatItem>; readonly set: (item: ChatItem) => void }>()
  /** 流式光标的归属条目：只有时间线最后一个条目本身是流式 assistant 块时才显示光标；
      进入工具执行等后续条目后，中间文本块上的光标必须熄灭。 */
  const liveAssistantTailID = createMemo(() => {
    const items = orderedChatItems()
    const last = items.at(-1)
    if (!last || last.kind !== "assistant" || last.status !== "streaming") return undefined
    return last.id
  })
  const streamRows = createMemo(() => orderedChatItems().map((item) => {
    const existing = streamRowMap.get(item.id)
    if (existing) return existing
    const [get, set] = createSignal(item)
    const row = { id: item.id, item: get, set }
    streamRowMap.set(item.id, row)
    return row
  }))
  createRenderEffect(() => {
    const items = orderedChatItems()
    const seen = new Set<string>()
    for (const item of items) {
      seen.add(item.id)
      streamRowMap.get(item.id)?.set(item)
    }
    for (const id of streamRowMap.keys()) {
      if (!seen.has(id)) streamRowMap.delete(id)
    }
  })
  const sessionPromptDirty = createMemo(() => sessionPromptDraft() !== sessionPrompt())
  const skillSuggestions = createMemo(() => {
    if (suggestionsDismissed()) return []
    const match = prompt().match(/(?:^|\s)@([a-z0-9-]*)$/i)
    if (!match) return []
    const query = match[1]?.toLowerCase() ?? ""
    return mergeSkillSuggestions(skills(), sessionSkills())
      .filter((skill) => skill.status === "ready" && skill.id.toLowerCase().includes(query))
  })
  const sessionSkillOptions = createMemo(() => {
    return mergeSessionSkillOptions(skills(), sessionSkills()).map((skill) => ({ skill, binding: sessionSkills().find((item) => item.skillID === skill.id) }))
  })

  /** 建议列表高亮变化时，把高亮项滚动到可视区域内。 */
  createEffect(() => {
    activeSuggestion()
    if (skillSuggestions().length === 0) return
    queueMicrotask(() => {
      surfaceRoot?.querySelector(".nexum-chat-suggestions button.is-active")?.scrollIntoView({ block: "nearest" })
    })
  })

  createEffect(() => {
    const id = props.sessionID
    const currentLifecycle = lifecycleTokens.next()
    streamController?.abort()
    subagentControllers.forEach((controller) => controller.abort())
    subagentControllers.clear()
    subagentReconnectTimers.forEach((timer) => clearTimeout(timer))
    subagentReconnectTimers.clear()
    eventBatch.clear()
    tailScrollBatch.clear()
    resetState(id)
    void refreshPermissionMode()
    if (!id) return
    void initialize(id, currentLifecycle)
  })

  createEffect(() => {
    const id = props.sessionID
    const currentLifecycle = lifecycleTokens.current()
    const active = ["running", "retrying", "awaiting permission", "awaiting question", "recovering"].includes(status())
    if (!id || !active) return
    const timer = globalThis.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return
      void reconcileTerminalState(id, currentLifecycle)
    }, SESSION_STATE_RECONCILIATION_MS)
    onCleanup(() => globalThis.clearInterval(timer))
  })

  onCleanup(() => {
    lifecycleTokens.invalidate()
    streamController?.abort()
    connectionCoordinator.finish()
    connectionCoordinator.cancel()
    subagentControllers.forEach((controller) => controller.abort())
    subagentControllers.clear()
    subagentReconnectTimers.forEach((timer) => clearTimeout(timer))
    subagentReconnectTimers.clear()
    eventBatch.clear()
    tailScrollBatch.clear()
  })

  function isCurrent(id: string, currentLifecycle: number) {
    return lifecycleTokens.isActive(currentLifecycle) && id === props.sessionID
  }

  function updateSubagentActivityState(childSessionID: string, activityState: ChatSubagentCatalogItem["activityState"] | undefined) {
    if (!activityState) return
    setSubagents((current) => current.map((item) => item.childSessionID === childSessionID ? { ...item, activityState } : item))
  }

  async function initialize(id: string, currentLifecycle: number) {
    recoveryGeneration += 1
    gapRecoveryAttempted = false
    connectionCoordinator.cancel()
    streamController?.abort()
    setTaskProgressOpen(false)
    setHistoryLoading(true)
    try {
      const [state, history] = await Promise.all([adapter.loadState(id), adapter.loadHistory({ sessionID: id, limit: historyPageSize() })])
      if (!isCurrent(id, currentLifecycle)) return
      const interactions = await loadInteractions(id, currentLifecycle)
      if (!isCurrent(id, currentLifecycle)) return
      applyState(state, interactions)
      applyHistory(history)
      void loadSkills(id, currentLifecycle)
      void loadSessionSkills(id, currentLifecycle)
      void loadSubagents(id, currentLifecycle)
      void connectEvents(id, currentLifecycle, history.lastSequence ?? state.lastSequence)
    } catch (error) {
      if (!isCurrent(id, currentLifecycle)) return
      setHistoryError(messageFrom(error, copy("historyLoadFailed")))
      setNotice(messageFrom(error, copy("historyLoadFailed")))
    } finally {
      if (isCurrent(id, currentLifecycle)) setHistoryLoading(false)
    }
  }

  async function reconcileTerminalState(id: string, currentLifecycle: number) {
    const key = `${id}:${currentLifecycle}`
    if (stateReconciliationKey === key) return
    stateReconciliationKey = key
    try {
      const state = await adapter.loadState(id)
      if (!isCurrent(id, currentLifecycle) || !shouldReconcileTerminalState(status(), state.session.status)) return
      await recoverSessionSnapshot(id, currentLifecycle, recoveryGeneration)
    } catch {
      // SSE 重连和下一次对账会继续恢复；对账失败不覆盖当前可见的运行状态。
    } finally {
      if (stateReconciliationKey === key) stateReconciliationKey = ""
    }
  }

  async function loadSkills(id: string, currentLifecycle: number) {
    const loadSequence = ++skillLoadSequence
    try {
      const nextSkills = await adapter.listSkills()
      if (isCurrent(id, currentLifecycle) && loadSequence === skillLoadSequence) setSkills(nextSkills)
    } catch (error) {
      if (isCurrent(id, currentLifecycle) && loadSequence === skillLoadSequence) {
        setNotice(messageFrom(error, copy("skillsLoadFailed")))
      }
    }
  }

  async function loadSessionSkills(id: string, currentLifecycle: number) {
    if (!adapter.loadSessionSkills) return
    try {
      const nextSkills = await adapter.loadSessionSkills(id)
      if (isCurrent(id, currentLifecycle)) setSessionSkills(nextSkills)
    } catch (error) {
      if (isCurrent(id, currentLifecycle)) setNotice(messageFrom(error, copy("sessionSkillsLoadFailed")))
    }
  }

  async function loadSubagents(id: string, currentLifecycle: number, replace = false) {
    if (!adapter.listSubagents) return
    const loadSequence = ++subagentLoadSequence
    try {
      const nextSubagents = await adapter.listSubagents(id)
      if (isCurrent(id, currentLifecycle) && loadSequence === subagentLoadSequence) {
        const visibleSubagents = retainVisibleSubagents(nextSubagents)
        setSubagents((current) => replace ? visibleSubagents : retainVisibleSubagents(mergeSubagentCatalog(current, visibleSubagents)))
        visibleSubagents.forEach((item) => {
          if (item.status === "starting" || item.status === "running") {
            void loadSubagentPermissions(item.childSessionID, currentLifecycle)
          }
          if (item.status === "completed" || item.status === "failed" || item.status === "cancelled" || item.status === "inactive") void loadSubagentResult(item.childSessionID, currentLifecycle)
        })
      }
    } catch (error) {
      if (isCurrent(id, currentLifecycle)) setSubagentError(messageFrom(error, copy("subagentLoadFailed")))
    }
  }

  async function loadSubagentPermissions(childSessionID: string, currentLifecycle: number) {
    if (!adapter.listSubagentPermissions || !isCurrent(props.sessionID, currentLifecycle)) return
    const version = subagentPermissionVersions.get(childSessionID) ?? 0
    try {
      const permissions = await adapter.listSubagentPermissions({ parentSessionID: props.sessionID, childSessionID })
      if (isCurrent(props.sessionID, currentLifecycle) && subagentPermissionVersions.get(childSessionID) === version) {
        setSubagentPermissions((current) => ({ ...current, [childSessionID]: permissions }))
        setSubagentPermissionError("")
      }
    } catch (error) {
      if (isCurrent(props.sessionID, currentLifecycle)) {
        const message = messageFrom(error, copy("subagentPermissionFailed"))
        setSubagentError(message)
        setSubagentPermissionError(message)
      }
    }
  }

  /** 面板卡片与消息流 receipt 共用同一个打开 child Session 的入口。 */
  async function openSubagent(childSessionID: string) {
    try {
      if (!adapter.getSubagent) return
      const detail = await adapter.getSubagent({ parentSessionID: props.sessionID, childSessionID })
      await props.onOpenSubagent?.(detail)
    } catch (error) {
      setSubagentError(messageFrom(error, copy("subagentOpenFailed")))
    }
  }

  async function loadSubagentTranscript(childSessionID: string, currentLifecycle: number) {
    const loadSequence = ++subagentTranscriptLoadSequence
    if (!isCurrent(props.sessionID, currentLifecycle)) return
    setSubagentTranscriptLoading(childSessionID)
    setSubagentTranscriptErrors((current) => ({ ...current, [childSessionID]: "" }))
    try {
      const [history, state] = await Promise.all([
        adapter.loadHistory({ sessionID: childSessionID, limit: subagentTranscriptPageSize }),
        adapter.loadState(childSessionID),
      ])
      if (!isCurrent(props.sessionID, currentLifecycle) || loadSequence !== subagentTranscriptLoadSequence) return
      const lastSequence = history.lastSequence ?? state.lastSequence
      if (lastSequence !== undefined) {
        eventSequences.set(childSessionID, Math.max(eventSequences.get(childSessionID) ?? -1, lastSequence))
      }
      bumpSubagentPermissionVersion(childSessionID)
      setSubagentPermissions((current) => ({
        ...current,
        [childSessionID]: state.pendingPermissions.map((permission) => ({
          ...permission,
          parentSessionID: props.sessionID,
          childSessionID,
          status: "pending" as const,
        })),
      }))
      setSubagentTranscriptItems((current) => ({
        ...current,
        [childSessionID]: mergePendingChatItems(historyItemsFromMessages(history.messages, locale()), state, locale()),
      }))
    } catch (error) {
      if (isCurrent(props.sessionID, currentLifecycle) && loadSequence === subagentTranscriptLoadSequence) {
        setSubagentTranscriptErrors((current) => ({ ...current, [childSessionID]: messageFrom(error, copy("subagentOpenFailed")) }))
      }
    } finally {
      if (isCurrent(props.sessionID, currentLifecycle) && loadSequence === subagentTranscriptLoadSequence) setSubagentTranscriptLoading("")
    }
  }

  /** 右侧列表与窄屏顶部面板共用的 transcript 开关；重复选中保持打开，避免误关丢失实时进度。 */
  function toggleSubagentLive(childSessionID: string) {
    if (subagentLiveTarget() === childSessionID) return
    const child = subagents().find((item) => item.childSessionID === childSessionID)
    const replayActive = child?.status === "running" || child?.status === "starting"
    stopSubagentEvents()
    subagentTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    setSubagentLiveTarget(childSessionID)
    void loadSubagentTranscript(childSessionID, lifecycleTokens.current()).then(() => {
      if (subagentLiveTarget() !== childSessionID) return
      void loadSubagentPermissions(childSessionID, lifecycleTokens.current())
      void connectSubagentEvents(childSessionID, lifecycleTokens.current(), replayActive)
    })
  }

  function closeSubagentTranscript() {
    stopSubagentEvents()
    setSubagentLiveTarget("")
    subagentTrigger?.focus()
    subagentTrigger = undefined
  }

  async function loadSubagentResult(childSessionID: string, currentLifecycle: number) {
    if (!adapter.getSubagentResult || !isCurrent(props.sessionID, currentLifecycle)) return
    try {
      const result = await adapter.getSubagentResult({ parentSessionID: props.sessionID, childSessionID })
      if (!isCurrent(props.sessionID, currentLifecycle)) return
      setSubagentResults((current) => ({ ...current, [childSessionID]: result }))
      setSubagentActivity((current) => ({ ...current, [childSessionID]: result.summary ?? subagentResultStatus(result.status, locale()) }))
    } catch {
      // 结果可能仍在落盘；下一条 result.ready 或终态重连会再次读取。
    }
  }

  async function connectSubagentEvents(childSessionID: string, currentLifecycle: number, replayActive = false) {
    if (subagentControllers.has(childSessionID) || !isCurrent(props.sessionID, currentLifecycle)) return
    const reconnectTimer = subagentReconnectTimers.get(childSessionID)
    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
      subagentReconnectTimers.delete(childSessionID)
    }
    const controller = new AbortController()
    subagentControllers.set(childSessionID, controller)
    let terminal = false
    try {
      const knownSequence = eventSequences.get(childSessionID)
      const afterSequence = replayActive ? undefined : knownSequence
      let replayedReasoning: ReplayedReasoning | undefined
      const flushReplayedReasoning = () => {
        const pending = replayedReasoning
        replayedReasoning = undefined
        if (!pending?.content.trim() || subagentLiveTarget() !== childSessionID) return
        setSubagentTranscriptItems((current) => {
          const items = [...(current[childSessionID] ?? [])]
          if (items.some((item) => item.kind === "reasoning" && item.id.startsWith(`reasoning:${pending.runID}:`))) return current
          return {
            ...current,
            [childSessionID]: projectChatEvent(items, {
              eventID: `replay:${childSessionID}:${pending.sequence}`,
              sessionID: childSessionID,
              runID: pending.runID,
              type: "assistant.reasoning",
              sequence: pending.sequence,
              occurredAt: pending.startedAt ?? new Date().toISOString(),
              data: { content: pending.content },
            }),
          }
        })
      }
      for await (const event of adapter.subscribeEvents({ sessionID: childSessionID, afterSequence, signal: controller.signal })) {
        if (controller.signal.aborted || !isCurrent(props.sessionID, currentLifecycle)) return
        if (replayActive && knownSequence !== undefined && event.sequence <= knownSequence) {
          replayedReasoning = accumulateReplayedReasoning(replayedReasoning, event, knownSequence)
          if (event.sequence === knownSequence) flushReplayedReasoning()
          continue
        }
        flushReplayedReasoning()
        const lastSequence = eventSequences.get(childSessionID) ?? -1
        if (event.sequence <= lastSequence) continue
        const seen = seenEventIDs.get(childSessionID) ?? new Set<string>()
        if (seen.has(event.eventID)) continue
        seen.add(event.eventID)
        seenEventIDs.set(childSessionID, seen)
        eventSequences.set(childSessionID, event.sequence)
        const data = eventDataOf(event.data)
        const nextActivity = childActivityFromEvent(event.type, data, locale())
        if (nextActivity) setSubagentActivity((current) => ({ ...current, [childSessionID]: nextActivity }))
        updateSubagentActivityState(childSessionID, childActivityStateFromEvent(event.type))
        if (event.type === "permission.requested") rememberSubagentPermission(childSessionID, data)
        const entry = projectSubagentActivityEntry(event, locale())
        if (entry) setSubagentActivityLog((current) => appendSubagentActivityLog(current, childSessionID, entry))
        if (subagentLiveTarget() === childSessionID) {
          setSubagentTranscriptItems((current) => ({
            ...current,
            [childSessionID]: projectChatEvent([...(current[childSessionID] ?? [])], event, locale()),
          }))
        }
        if (event.type === "run.settled" || event.type === "session.completed" || event.type === "session.failed" || event.type === "session.cancelled") {
          void loadSubagentResult(childSessionID, currentLifecycle)
          terminal = true
          controller.abort()
          return
        }
      }
    } catch {
      // child 观察流断开时，下一次从 eventSequences 继续，不依赖内存中的最后一条消息。
    } finally {
      if (subagentControllers.get(childSessionID) === controller) subagentControllers.delete(childSessionID)
      if (!controller.signal.aborted && !terminal && isCurrent(props.sessionID, currentLifecycle)) scheduleSubagentReconnect(childSessionID, currentLifecycle)
    }
  }

  function scheduleSubagentReconnect(childSessionID: string, currentLifecycle: number) {
    if (subagentReconnectTimers.has(childSessionID)) return
    const timer = globalThis.setTimeout(() => {
      subagentReconnectTimers.delete(childSessionID)
      void connectSubagentEvents(childSessionID, currentLifecycle)
    }, 3000)
    subagentReconnectTimers.set(childSessionID, timer)
  }

  /** 释放 child 观察流；同一时刻只允许当前打开的 child 占用长期连接。 */
  function stopSubagentEvents(childSessionID?: string) {
    const targets = childSessionID ? [childSessionID] : [...subagentControllers.keys()]
    for (const id of targets) {
      subagentControllers.get(id)?.abort()
      subagentControllers.delete(id)
      const timer = subagentReconnectTimers.get(id)
      if (timer) clearTimeout(timer)
      subagentReconnectTimers.delete(id)
    }
  }

  async function toggleSessionSkill(skillID: string, enabled: boolean) {
    const sessionID = props.sessionID
    if (!sessionID || sessionSkillBusy() || inputLocked()) return
    if (enabled && !adapter.disableSessionSkill) return
    if (!enabled && !adapter.enableSessionSkill) return
    setSessionSkillBusy(skillID)
    try {
      if (enabled) await adapter.disableSessionSkill!({ sessionID, skillID })
      else await adapter.enableSessionSkill!({ sessionID, skillID })
      await loadSessionSkills(sessionID, lifecycleTokens.current())
    } catch (error) {
      setNotice(messageFrom(error, copy("sessionSkillUpdateFailed")))
    } finally {
      setSessionSkillBusy("")
    }
  }

  async function refreshPending(id: string, currentLifecycle = lifecycleTokens.current()) {
    const expectedGeneration = ++interactionRefreshGeneration
    try {
      const [state, interactions] = await Promise.all([
        adapter.loadState(id),
        loadInteractions(id, currentLifecycle),
      ])
      if (!isCurrent(id, currentLifecycle)) return
      const projection = projectPendingInteractions(state, interactions, { expectedGeneration, currentGeneration: interactionRefreshGeneration })
      if (!projection) return
      setPermissions([...projection.permissions])
      setQuestions([...projection.questions])
      setRecoveryRequired([...projection.recoveryRequired])
      setGoals([...(state.goals ?? [])])
      setTaskProgress([...(state.orchestrations ?? [])])
      const currentStatus = status()
      const baseStatus = currentStatus === "awaiting permission" || currentStatus === "awaiting question" ? state.session.status : currentStatus
      setStatus(statusForPendingInteractions(baseStatus, projection))
    } catch (error) {
      if (isCurrent(id, currentLifecycle)) setNotice(messageFrom(error, copy("interactionRefreshFailed")))
    }
  }

  function loadInteractions(id: string, currentLifecycle: number): Promise<readonly ChatInteraction[] | undefined> {
    const interactionAdapter = adapter as ChatInteractionAdapter
    if (!interactionAdapter.loadInteractions) return Promise.resolve(undefined)
    return interactionAdapter.loadInteractions(id).catch((error) => {
      if (isCurrent(id, currentLifecycle)) setNotice(messageFrom(error, copy("interactionRefreshFailed")))
      return undefined
    })
  }

  async function connectEvents(id: string, currentLifecycle = lifecycleTokens.current(), afterSequence?: number) {
    streamController?.abort()
    connectionCoordinator.cancel()
    await connectionCoordinator.waitForIdle()
    if (!isCurrent(id, currentLifecycle)) return
    const controller = new AbortController()
    streamController = controller
    if (!connectionCoordinator.begin()) {
      if (streamController === controller) streamController = undefined
      return
    }
    let terminal = false
    try {
      const nextAfterSequence = eventSequences.get(id) ?? afterSequence
      for await (const event of adapter.subscribeEvents({
        sessionID: id,
        afterSequence: nextAfterSequence,
        signal: controller.signal,
        onGap: async (input) => {
          if (!isCurrent(id, currentLifecycle)) return { sequence: eventSequences.get(id) ?? input.expectedSequence - 1, terminal: true }
          if (gapRecoveryAttempted) throw new ChatProtocolError({ code: NEXUM_EVENT_GAP_CODE, message: copy("eventGapRecoveryFailed") })
          gapRecoveryAttempted = true
          setStatus("recovering")
          setHistoryError("")
          setNotice(copy("eventRecovering"))
          const recovery = await recoverSessionSnapshot(id, currentLifecycle, recoveryGeneration)
          terminal = recovery.terminal
          return recovery
        },
      })) {
        if (!isCurrent(id, currentLifecycle) || controller.signal.aborted) return
        const lastSequence = eventSequences.get(id) ?? -1
        if (event.sequence <= lastSequence) continue
        const seen = seenEventIDs.get(id) ?? new Set<string>()
        if (seen.has(event.eventID)) continue
        seen.add(event.eventID)
        seenEventIDs.set(id, seen)
        eventSequences.set(id, event.sequence)
        if ((event.type as string) === "orchestration.task.updated") {
          const progress = readTaskProgressEvent(event.data)
          if (progress) setTaskProgress((current) => mergeTaskProgressState(current, progress))
          continue
        }
        if ((event.type as string) === "run.phase") {
          applyEventState(event, id, currentLifecycle)
          continue
        }
        if (event.type === "subagent.permission.requested" || event.type === "subagent.permission.resolved") {
          const data = eventDataOf(event.data)
          const childSessionID = stringValue(data.childSessionID)
          if (childSessionID) {
            if (event.type === "subagent.permission.requested") {
              rememberSubagentPermission(childSessionID, data)
              setSubagentActivity((current) => ({ ...current, [childSessionID]: copy("subagentWaitingPermission") }))
              updateSubagentActivityState(childSessionID, "waiting_permission")
            } else {
              clearSubagentPermission(childSessionID, stringValue(data.requestID))
              setSubagentActivity((current) => ({ ...current, [childSessionID]: copy("subagentPermissionApproving") }))
              updateSubagentActivityState(childSessionID, "active")
            }
          }
          continue
        }
        if (isSubagentEvent(event)) {
          setSubagents((current) => retainVisibleSubagents(projectSubagentEvent(current, event)))
          setNotice(subagentNotice(event.type, locale()))
          const childSessionID = stringValue(eventDataOf(event.data).childSessionID)
          if (childSessionID) {
            if (event.type !== "subagent.started") void loadSubagentResult(childSessionID, currentLifecycle)
          }
          eventBatch.push({ event, id, currentLifecycle })
          continue
        }
        if (isSubagentResultReadyEvent(event)) {
          const childSessionID = stringValue(eventDataOf(event.data).childSessionID)
          if (childSessionID) void loadSubagentResult(childSessionID, currentLifecycle)
          void adapter.loadHistory({ sessionID: id, limit: historyPageSize() }).then((history) => {
            if (isCurrent(id, currentLifecycle)) applyHistory(history)
          }).catch(() => undefined)
          eventBatch.push({ event, id, currentLifecycle })
          continue
        }
        if (event.type === "run.usage") {
          const data = eventDataOf(event.data)
          const prompt = typeof data.promptTokens === "number" ? data.promptTokens : 0
          const completion = typeof data.completionTokens === "number" ? data.completionTokens : 0
          const calls = typeof data.modelCalls === "number" ? data.modelCalls : 0
          setTokenUsage((current) => ({ prompt: current.prompt + prompt, completion: current.completion + completion, calls: current.calls + calls }))
          if (typeof data.contextTokens === "number") setContextTokens(data.contextTokens)
          continue
        }
        if (shouldSuppressThinkingHeartbeat(event.type, Boolean(activity()))) continue
        eventBatch.push({ event, id, currentLifecycle })
        applyEventState(event, id, currentLifecycle)
        if (isTerminalEventForSurface(event.type) && !terminal) {
          terminal = true
          void loadSubagents(id, currentLifecycle)
          void adapter.loadHistory({ sessionID: id, limit: MAX_HISTORY_PAGE_SIZE }).then((history) => {
            if (isCurrent(id, currentLifecycle)) applyHistory(history)
          }).catch(() => undefined)
        }
      }
      if (!controller.signal.aborted && !terminal && isCurrent(id, currentLifecycle)) {
        connectionCoordinator.finish()
        scheduleReconnect(id, currentLifecycle)
      }
    } catch (error) {
      if (!controller.signal.aborted && isCurrent(id, currentLifecycle)) {
        if (isEventGapError(error)) {
          setStatus("recovering")
          setBusy(false)
          setContinueBusy(false)
          setCancelBusy(false)
          setChatItems((current) => current.filter((item) => !item.thinking))
          setHistoryError(messageFrom(error, copy("eventGapRecoveryFailed")))
          setNotice(messageFrom(error, copy("eventGapRecoveryFailed")))
        } else {
          setNotice(messageFrom(error, copy("eventDisconnected")))
          connectionCoordinator.finish()
          scheduleReconnect(id, currentLifecycle)
        }
      }
    } finally {
      if (streamController === controller) {
        streamController = undefined
        connectionCoordinator.finish()
      }
    }
  }

  /** 断线后 3s 自动重连；Session 切换或组件卸载后 lifecycle 令牌变化会自动失效。 */
  function scheduleReconnect(id: string, currentLifecycle: number) {
    connectionCoordinator.schedule(() => {
      if (isCurrent(id, currentLifecycle) && !streamController) void connectEvents(id, currentLifecycle)
    }, 3000)
  }

  async function recoverSessionSnapshot(id: string, currentLifecycle: number, currentRecoveryGeneration: number) {
    const [state, history] = await Promise.all([
      adapter.loadState(id),
      adapter.loadHistory({ sessionID: id, limit: historyPageSize(), snapshotID: historySnapshot() }),
    ])
    if (!isCurrent(id, currentLifecycle) || currentRecoveryGeneration !== recoveryGeneration) {
      return { sequence: Math.max(state.lastSequence, eventSequences.get(id) ?? 0), terminal: true as const }
    }
    const interactions = await loadInteractions(id, currentLifecycle)
    if (!isCurrent(id, currentLifecycle) || currentRecoveryGeneration !== recoveryGeneration) {
      return { sequence: Math.max(state.lastSequence, eventSequences.get(id) ?? 0), terminal: true as const }
    }
    const projection = projectPendingInteractions(state, interactions)
    const recoveredState = { ...state, pendingPermissions: projection.permissions, pendingQuestions: projection.questions, recoveryRequired: projection.recoveryRequired }
    eventBatch.clear()
    const snapshot = rebuildChatSnapshot({ history, state: recoveredState, currentItems: chatItems(), locale: locale() })
    applyState(recoveredState)
    setChatItems(snapshot.items)
    setHistoryBefore(snapshot.nextBefore)
    setHistorySnapshot(snapshot.snapshotID)
    setHistoryHasMore(snapshot.hasMore)
    setHistoryError("")
    setBusy(false)
    setTaskTiming(taskTimingFromSummary(taskSummaryFromUnknown(recoveredState.task), recoveredState.recoveryRequired.length > 0))
    taskTimingSequence = snapshot.lastSequence
    setTaskClock(Date.now())
    setContinueBusy(false)
    setCancelBusy(false)
    await loadSubagents(id, currentLifecycle, true)
    seenEventIDs.set(id, new Set())
    eventSequences.set(id, snapshot.lastSequence)
    if (snapshot.terminal) props.onSessionStatusChange?.(id, state.session.status)
    return { sequence: snapshot.lastSequence, terminal: snapshot.terminal }
  }

  function applyState(state: ChatStateSnapshot, interactions?: readonly ChatInteraction[]) {
    interactionRefreshGeneration += 1
    const projection = projectPendingInteractions(state, interactions)
    if (!projection) return
    const nextSessionPrompt = state.session.sessionPrompt ?? ""
    const replaceDraft = !sessionPromptOpen() || !sessionPromptDirty()
    const outcome = chatRunOutcomeFromState({
      ...state,
      pendingPermissions: projection.permissions,
      pendingQuestions: projection.questions,
      recoveryRequired: projection.recoveryRequired,
    })
    setActivity(parseChatRuntimeActivity((state as ChatStateSnapshot & { readonly activity?: unknown }).activity))
    setStatus(outcome === "recovering" ? "recovering" : statusForPendingInteractions(state.session.status, projection))
    setContinueAvailable(canOfferContinueForOutcome(outcome, state.session.goalMode === true))
    setCanCancel(state.canCancel)
    setPermissions([...projection.permissions])
    setQuestions([...projection.questions])
    setRecoveryRequired([...projection.recoveryRequired])
    setGoals([...(state.goals ?? [])])
    setTaskProgress([...(state.orchestrations ?? [])])
    setAgentMode(state.session.mode === "plan" ? "plan" : "build")
    setGoalMode(state.session.goalMode === true)
    setSelectedLLM(state.session.modelBindings?.llm.modelID ?? state.session.modelSnapshot?.modelID ?? props.model ?? "")
    setSelectedMultimodal(state.session.modelBindings?.multimodal?.modelID)
    setModelError("")
    setGoalModeError("")
    setTaskTiming(taskTimingFromSummary(taskSummaryFromUnknown(state.task), projection.recoveryRequired.length > 0))
    taskTimingSequence = state.lastSequence
    setTaskClock(Date.now())
    setSessionPrompt(nextSessionPrompt)
    if (replaceDraft) setSessionPromptDraft(nextSessionPrompt)
    setChatItems((current) => mergePendingChatItems(current, { ...state, pendingPermissions: projection.permissions, pendingQuestions: projection.questions, recoveryRequired: projection.recoveryRequired }, locale()))
  }

  function openSessionPromptEditor() {
    if (sessionPromptBusy()) return
    setSessionPromptDraft(sessionPrompt())
    setSessionPromptError("")
    setSessionPromptOpen(true)
    queueMicrotask(() => sessionPromptTextarea?.focus())
  }

  function closeSessionPromptEditor() {
    if (sessionPromptBusy()) return
    setSessionPromptDraft(sessionPrompt())
    setSessionPromptError("")
    setSessionPromptOpen(false)
  }

  function handleSessionPromptEscape() {
    if (!sessionPromptOpen()) return
    if (sessionPromptDirty()) {
      setSessionPromptError(copy("sessionPromptUnsaved"))
      return
    }
    closeSessionPromptEditor()
  }

  function handleSurfaceClick(event: MouseEvent) {
    const target = event.target
    if (modelPickerOpen() && target instanceof Element && !target.closest("[data-model-picker]")) setModelPickerOpen(false)
    if (!sessionPromptOpen() || sessionPromptBusy()) return
    if (target instanceof Element && !target.closest("[data-session-prompt-editor]")) handleSessionPromptEscape()
  }

  async function saveSessionPrompt(value = sessionPromptDraft()) {
    if (sessionPromptBusy() || !props.sessionID || !adapter.updateSessionPrompt) return
    const sessionID = props.sessionID
    const currentLifecycle = lifecycleTokens.current()
    const nextSessionPrompt = value.trim() ? value : ""
    setSessionPromptBusy(true)
    setSessionPromptError("")
    try {
      await adapter.updateSessionPrompt({ sessionID, sessionPrompt: nextSessionPrompt || null })
      if (!isCurrent(sessionID, currentLifecycle)) return
      setSessionPrompt(nextSessionPrompt)
      setSessionPromptDraft(nextSessionPrompt)
      setSessionPromptOpen(false)
      setNotice(copy("sessionPromptSaved"))
    } catch (error) {
      if (isCurrent(sessionID, currentLifecycle)) setSessionPromptError(messageFrom(error, copy("sessionPromptSaveFailed")))
    } finally {
      if (isCurrent(sessionID, currentLifecycle)) setSessionPromptBusy(false)
    }
  }

  function clearSessionPrompt() {
    void saveSessionPrompt("")
  }

  /** 组件内置控制组：adapter 提供对应能力即默认渲染，宿主可经 props 接管或整体改用 composerExtras。 */
  const supportsModeControl = () => Boolean(props.onModeChange || adapter.setMode)
  const supportsGoalModeControl = () => Boolean(adapter.setGoalMode)
  const supportsPermissionControl = () => Boolean(adapter.loadPermissionMode && adapter.applyPermissionMode)
  const supportsModelPoolControl = () => Boolean(modelPools() && adapter.updateSessionModels)
  const modelLabel = (modelID: string, models: NexumModelCatalog["llm"]) => models.find((model) => model.id === modelID)?.model ?? modelID
  const selectedLLMLabel = () => modelLabel(selectedLLM(), modelPools()?.llm ?? []) || props.model || adapterModel() || copy("modelUnavailable")
  const normalizedModelQuery = createMemo(() => modelQuery().trim().toLowerCase())
  const showModelSearch = createMemo(() => (modelPools()?.llm.length ?? 0) + (modelPools()?.multimodal.length ?? 0) > 6)
  const matchesModelQuery = (model: { readonly id: string; readonly model: string }) => {
    const query = normalizedModelQuery()
    return !query || model.id.toLowerCase().includes(query) || model.model.toLowerCase().includes(query)
  }
  const filteredLLMModels = createMemo(() => (modelPools()?.llm ?? []).filter(matchesModelQuery))
  const filteredMultimodalModels = createMemo(() => (modelPools()?.multimodal ?? []).filter(matchesModelQuery))
  const showMultimodalNone = createMemo(() => !normalizedModelQuery() || copy("multimodalNone").toLowerCase().includes(normalizedModelQuery()))
  const noModelMatches = createMemo(() => Boolean(normalizedModelQuery()) && filteredLLMModels().length === 0 && filteredMultimodalModels().length === 0 && !showMultimodalNone())
  const effectiveMode = (): ChatAgentMode => props.mode ?? agentMode()
  const modeBusyNow = () => props.modeBusy ?? internalModeBusy()
  const modeControlDisabled = () => !props.sessionID || busy() || inputLocked() || activeRunLocked() || Boolean(props.composerDisabledHint)
  const goalModeControlDisabled = () => !props.sessionID || busy() || inputLocked() || activeRunLocked() || goalModeBusy() || Boolean(props.composerDisabledHint)
  const modelControlDisabled = () => !props.sessionID || busy() || inputLocked() || activeRunLocked() || modelBusy() || Boolean(props.composerDisabledHint)

  function toggleModelPicker() {
    if (!modelPickerOpen() && modelPickerElement) {
      const available = Math.floor(modelPickerElement.getBoundingClientRect().top - 20)
      const maxHeight = Math.max(200, Math.min(400, available))
      modelPickerElement.style.setProperty("--nexum-chat-model-popover-max-height", `${maxHeight}px`)
      setModelQuery("")
      requestAnimationFrame(() => {
        if (!modelPickerOpen() || !modelPickerElement) return
        modelPickerElement.querySelector<HTMLInputElement>(".nexum-chat-model-search-input")?.focus()
        modelPickerElement.querySelector<HTMLElement>('.nexum-chat-model-option[aria-checked="true"]')?.scrollIntoView({ block: "nearest" })
        updateModelScrollHint()
      })
    }
    setModelPickerOpen((open) => !open)
  }

  function updateModelScrollHint() {
    const body = modelPopoverBody
    setModelHasMoreBelow(Boolean(body && body.scrollTop + body.clientHeight < body.scrollHeight - 4))
  }

  createEffect(() => {
    filteredLLMModels()
    filteredMultimodalModels()
    if (modelPickerOpen()) requestAnimationFrame(updateModelScrollHint)
  })

  async function handleModelChange(role: "llm" | "multimodal", modelID: string) {
    if (!adapter.updateSessionModels || !props.sessionID || modelControlDisabled()) return
    const previousLLM = selectedLLM()
    const previousMultimodal = selectedMultimodal()
    if ((role === "llm" && modelID === previousLLM) || (role === "multimodal" && (modelID || undefined) === previousMultimodal)) return
    if (role === "llm") setSelectedLLM(modelID)
    if (role === "multimodal") setSelectedMultimodal(modelID || undefined)
    setModelBusy(true)
    setModelError("")
    try {
      const session = await adapter.updateSessionModels({
        sessionID: props.sessionID,
        ...(role === "llm" ? { llm: modelID } : {}),
        ...(role === "multimodal" ? { multimodal: modelID || null } : {}),
      })
      setSelectedLLM(session.modelBindings?.llm.modelID ?? modelID)
      setSelectedMultimodal(session.modelBindings?.multimodal?.modelID)
      setNotice(copy("modelSwitchNextRun"))
    } catch (error) {
      setSelectedLLM(previousLLM)
      setSelectedMultimodal(previousMultimodal)
      setModelError(messageFrom(error, copy("modelSwitchFailed")))
    } finally {
      setModelBusy(false)
    }
  }

  async function handleModeChange(mode: ChatAgentMode) {
    if (props.onModeChange) {
      props.onModeChange(mode)
      return
    }
    if (!adapter.setMode || !props.sessionID || modeControlDisabled() || effectiveMode() === mode) return
    setInternalModeBusy(true)
    try {
      await adapter.setMode({ sessionID: props.sessionID, mode })
      setAgentMode(mode)
      setModeError("")
    } catch (error) {
      setModeError(messageFrom(error, copy("modeChangeFailed")))
    } finally {
      setInternalModeBusy(false)
    }
  }

  async function handleGoalModeChange(enabled: boolean) {
    if (!adapter.setGoalMode || !props.sessionID || goalModeControlDisabled()) return
    const sessionID = props.sessionID
    const currentLifecycle = lifecycleTokens.current()
    setGoalMode(enabled)
    setGoalModeBusy(true)
    setGoalModeError("")
    try {
      await adapter.setGoalMode({ sessionID, enabled })
      if (!isCurrent(sessionID, currentLifecycle)) return
      setNotice(copy(enabled ? "goalModeEnabled" : "goalModeDisabled"))
    } catch (error) {
      if (!isCurrent(sessionID, currentLifecycle)) return
      setGoalMode(!enabled)
      setGoalModeError(messageFrom(error, copy("goalModeChangeFailed")))
    } finally {
      if (isCurrent(sessionID, currentLifecycle)) setGoalModeBusy(false)
    }
  }

  async function handleGoalAction(goalID: string, action: "pause" | "resume" | "cancel") {
    if (!props.sessionID || goalBusy()) return
    if (action === "pause" && !adapter.pauseGoal) return
    if (action === "resume" && !adapter.resumeGoal) return
    if (action === "cancel" && !adapter.cancelGoal) return
    const sessionID = props.sessionID
    setGoalBusy(`${goalID}:${action}`)
    setGoalError("")
    try {
      const next = action === "pause"
        ? await adapter.pauseGoal!({ sessionID, goalID })
        : action === "resume"
          ? await adapter.resumeGoal!({ sessionID, goalID })
          : await adapter.cancelGoal!({ sessionID, goalID })
      if (sessionID !== props.sessionID) return
      setGoals((current) => current.map((goal) => goal.goalID === next.goalID ? next : goal))
      setGoalCancelConfirm("")
    } catch (error) {
      if (sessionID === props.sessionID) setGoalError(messageFrom(error, copy("goalActionFailed")))
    } finally {
      if (sessionID === props.sessionID) setGoalBusy("")
    }
  }

  function confirmCancelGoal(goalID: string) {
    if (goalCancelConfirm() === goalID) {
      void handleGoalAction(goalID, "cancel")
      return
    }
    setGoalCancelConfirm(goalID)
  }

  /** 读取全局权限模式与逐次放行规则数量；能力缺失时静默跳过。无 Session 时也加载（权限模式是全局的）。 */
  async function refreshPermissionMode() {
    if (!adapter.loadPermissionMode) return
    try {
      const snapshot = await adapter.loadPermissionMode(props.sessionID ?? "")
      setPermissionMode(snapshot.mode)
      setPermissionExtraGrants(snapshot.extraGrants)
      setPermissionError("")
    } catch (error) {
      setPermissionError(messageFrom(error, copy("permissionLoadFailed")))
    }
  }

  async function applyPermissionMode(mode: ChatPermissionMode) {
    if (!adapter.applyPermissionMode || !props.sessionID || permissionBusy()) return
    setPermissionBusy(true)
    setPermissionError("")
    try {
      await adapter.applyPermissionMode({ sessionID: props.sessionID, mode })
      await refreshPermissionMode()
      setPermissionOpen(false)
    } catch (error) {
      setPermissionError(messageFrom(error, copy("permissionSaveFailed")))
    } finally {
      setPermissionBusy(false)
    }
  }

  function togglePermissionPopover() {
    const next = !permissionOpen()
    setPermissionOpen(next)
    if (next) void refreshPermissionMode()
  }

  function applyHistory(history: ChatHistoryPage) {
    setHistoryBefore(history.nextBefore)
    setHistorySnapshot(history.snapshotID)
    setHistoryHasMore(history.hasMore)
    setChatItems((current) => mergeHistoryItems(current, historyItemsFromMessages(history.messages, locale())))
  }

  function resetState(id: string) {
    recoveryGeneration += 1
    gapRecoveryAttempted = false
    connectionCoordinator.cancel()
    setPrompt("")
    setStatus(chatStatusAfterSessionSwitch(id))
    setActivity(undefined)
    setChatItems([])
    renderedItemIDs.clear()
    streamRowMap.clear()
    setTokenUsage({ prompt: 0, completion: 0, calls: 0 })
    setContextTokens(undefined)
    setPermissionMode(undefined)
    setPermissionExtraGrants(0)
    setPermissionError("")
    setPermissionOpen(false)
    setModeError("")
    setGoalMode(false)
    setGoalModeBusy(false)
    setGoalModeError("")
    setTaskProgress([])
    setTaskProgressOpen(false)
    setSelectedLLM("")
    setSelectedMultimodal(undefined)
    setModelPickerOpen(false)
    setModelBusy(false)
    setModelError("")
    setTaskTiming(undefined)
    taskTimingSequence = 0
    setTaskClock(Date.now())
    setFollowTail(true)
    setPermissions([])
    setQuestions([])
    setRecoveryRequired([])
    setSubagentPermissions({})
    setQuestionAnswers({})
    setSkills([])
    setSessionSkills([])
    skillRegistryToolCalls.clear()
    setSessionSkillBusy("")
    setActiveSkillIDs([])
    setSelectedSkillReferences([])
    setContextSources([])
    setHistoryBefore(undefined)
    setHistorySnapshot(undefined)
    setHistoryHasMore(false)
    setHistoryLoading(false)
    setHistoryError("")
    setBusy(false)
    setContinueAvailable(false)
    setCanCancel(false)
    setContinueBusy(false)
    setCancelBusy(false)
    setCancelConfirmOpen(false)
    setSessionPrompt("")
    setSessionPromptDraft("")
    setSessionPromptOpen(false)
    setSessionPromptBusy(false)
    setSessionPromptError("")
    clearFileContext()
    setNotice("")
    setSubagents([])
    setSubagentPrompt("")
    setSubagentPromptTarget("")
    setSubagentBusy("")
    setSubagentError("")
    setSubagentPermissionError("")
    setSubagentActivity({})
    setSubagentResults({})
    setSubagentActivityLog({})
    subagentPermissionVersions.clear()
    setSubagentLiveTarget("")
    setSubagentTranscriptItems({})
    setSubagentTranscriptLoading("")
    setSubagentTranscriptErrors({})
    if (id) {
      seenEventIDs.set(id, new Set())
      eventSequences.delete(id)
    }
  }

  function rememberSubagentPermission(childSessionID: string, data: Record<string, unknown>) {
    const requestID = stringValue(data.requestID)
    const action = stringValue(data.action)
    const resource = stringValue(data.resource)
    if (!requestID || !action || !resource) return
    const permission: ChatSubagentPermission = {
      id: requestID,
      sessionID: childSessionID,
      action,
      resource,
      ...(stringValue(data.reason) ? { reason: stringValue(data.reason) } : {}),
      parentSessionID: props.sessionID,
      childSessionID,
      status: "pending",
    }
    bumpSubagentPermissionVersion(childSessionID)
    setSubagentPermissions((current) => ({
      ...current,
      [childSessionID]: [...(current[childSessionID] ?? []).filter((item) => item.id !== requestID), permission],
    }))
  }

  function clearSubagentPermission(childSessionID: string, requestID: string) {
    if (!requestID) return
    bumpSubagentPermissionVersion(childSessionID)
    setSubagentPermissions((current) => ({
      ...current,
      [childSessionID]: (current[childSessionID] ?? []).filter((item) => item.id !== requestID),
    }))
  }

  function bumpSubagentPermissionVersion(childSessionID: string) {
    subagentPermissionVersions.set(childSessionID, (subagentPermissionVersions.get(childSessionID) ?? 0) + 1)
  }

  function applyTaskTimingEvent(event: NexumEvent, data: Record<string, unknown>) {
    const supervisorStatus = chatTaskDisplayStatusFromEvent(event.type, data)
    const summary = taskSummaryFromUnknown(data.task)
    const current = taskTiming()
    if (supervisorStatus && current) {
      const next = supervisorStatus === "verified"
        ? taskTimingAsFinalWithStatus(current, supervisorStatus, event.occurredAt)
        : supervisorStatus === "needs_attention"
          ? taskTimingAsFinalWithStatus(current, supervisorStatus, event.occurredAt)
          : { ...current, displayStatus: supervisorStatus }
      const merged = mergeChatTaskTiming(current, next, taskTimingSequence, event.sequence)
      taskTimingSequence = Math.max(taskTimingSequence, event.sequence)
      if (merged !== current) setTaskTiming(merged)
      return
    }
    const next = summary
      ? taskTimingFromSummary(summary)
      : isTaskTerminalEvent(event.type, data) && current && current.displayStatus !== "final"
        ? taskTimingAsFinal(current, event.occurredAt)
        : undefined
    if (!next) return
    const merged = mergeChatTaskTiming(current, next, taskTimingSequence, event.sequence)
    taskTimingSequence = Math.max(taskTimingSequence, event.sequence)
    if (merged !== current) setTaskTiming(merged)
  }

  async function replySubagentPermission(childSessionID: string, requestID: string, decision: "allow_once" | "allow_always" | "deny") {
    if (!adapter.replySubagentPermission || subagentBusy()) return
    setSubagentBusy(`permission:${childSessionID}:${requestID}`)
    setSubagentError("")
    setSubagentPermissionError("")
    try {
      await adapter.replySubagentPermission({ parentSessionID: props.sessionID, childSessionID, requestID, decision })
      clearSubagentPermission(childSessionID, requestID)
      setSubagentActivity((current) => ({ ...current, [childSessionID]: copy("subagentPermissionApproving") }))
    } catch (error) {
      const message = messageFrom(error, copy("subagentPermissionFailed"))
      setSubagentError(message)
      setSubagentPermissionError(message)
    } finally {
      setSubagentBusy("")
    }
  }

  function applyEventState(event: NexumEvent, id: string, currentLifecycle: number) {
    if (!shouldApplyChatStatusEvent(status(), event.type)) return
    const data = eventDataOf(event.data)
    if ((event.type as string) === "run.phase") {
      const next = parseChatRuntimeActivity({ ...data, updatedAt: event.occurredAt ?? new Date().toISOString() })
      if (!next) return
      // assistant.thinking 是首个事件到达前的临时占位。收到持久化的运行阶段后，
      // 它已经不再代表当前阶段；若继续保留，长工具任务会永远显示“正在思考”，
      // 用户既看不到“执行工具/等待模型”等真实状态，也无法判断任务是否仍在后台推进。
      setChatItems((current) => removeTransientThinking(current))
      setActivity(next)
      setStatus(next.phase === "retrying" ? "retrying" : "running")
      setContinueAvailable(false)
      setCanCancel(true)
      props.onSessionStatusChange?.(id, "running")
      return
    }
    applyTaskTimingEvent(event, data)
    if ((event.type as string) === "session.recovery.pending") {
      const supervisorStatus = chatTaskDisplayStatusFromEvent(event.type, data)
      setStatus(supervisorStatus === "needs_attention" ? "idle" : "recovering")
      setContinueAvailable(false)
      setCanCancel(false)
      props.onSessionStatusChange?.(id, supervisorStatus === "needs_attention" ? "idle" : "running")
      return
    }
    if (event.type === "session.name.updated") {
      const name = stringValue(data.name)
      const updatedAt = stringValue(data.updatedAt)
      if (name && updatedAt) props.onSessionNameChange?.(id, name, updatedAt)
    }
    if (event.type === "model.attempt") {
      setStatus("running")
      setContinueAvailable(false)
      setCanCancel(true)
      props.onSessionStatusChange?.(id, "running")
    }
    if (event.type === "run.started" || event.type === "context.compaction.started") {
      setStatus("running")
      setContinueAvailable(false)
      setCanCancel(true)
      props.onSessionStatusChange?.(id, "running")
    }
    if (event.type === "model.retry") {
      setStatus("retrying")
      setContinueAvailable(false)
      setCanCancel(true)
      props.onSessionStatusChange?.(id, "running")
    }
    if (event.type === "run.settled") {
      setActivity(undefined)
      if (data.result === "recovery_waiting") {
        const outcome = chatRunOutcomeFromEvent(event.type, data, goalMode())
        setStatus("recovering")
        setCanCancel(false)
        setContinueAvailable(false)
        setContinueBusy(false)
        if (outcome) setNotice(copy(runOutcomeNoticeKey(outcome)))
        props.onSessionStatusChange?.(id, "running")
        return
      }
      const result = runResultFromEvent(data)
      if (result) {
        const outcome = chatRunOutcomeFromEvent(event.type, data, goalMode())
        setStatus(result)
        setCanCancel(false)
        setContinueAvailable(outcome ? canOfferContinueForOutcome(outcome, goalMode()) : false)
        setContinueBusy(false)
        setNotice(outcome ? copy(runOutcomeNoticeKey(outcome)) : result === "failed" ? copy("runFailedNoContinue") : result === "completed" ? copy("runCompleted") : copy("runCancelled"))
        props.onSessionStatusChange?.(id, result)
      }
    }
    const terminalStatus = terminalStatusFromEvent(event.type)
    if (terminalStatus) {
      const outcome = chatRunOutcomeFromEvent(event.type, data, goalMode())
      setActivity(undefined)
      const result = terminalStatus
      setStatus(result)
      setCanCancel(false)
      setContinueAvailable(outcome ? canOfferContinueForOutcome(outcome, goalMode()) : false)
      setContinueBusy(false)
      setNotice(outcome ? copy(runOutcomeNoticeKey(outcome)) : result === "failed" ? copy("runFailedNoContinue") : result === "completed" ? copy("runCompleted") : copy("runCancelled"))
      props.onSessionStatusChange?.(id, result)
    }
    if (event.type === "session.completed") {
      setStatus("completed")
      setCanCancel(false)
      setContinueAvailable(false)
      props.onSessionStatusChange?.(id, "completed")
    }
    if (event.type === "session.failed") {
      const outcome = chatRunOutcomeFromEvent(event.type, data, goalMode())
      setStatus("failed")
      setCanCancel(false)
      setContinueAvailable(outcome ? canOfferContinueForOutcome(outcome, goalMode()) : false)
      if (outcome) setNotice(copy(runOutcomeNoticeKey(outcome)))
      props.onSessionStatusChange?.(id, "failed")
    }
    if (event.type === "session.cancelled") {
      setStatus("cancelled")
      setCanCancel(false)
      setContinueAvailable(false)
      setCancelBusy(false)
      props.onSessionStatusChange?.(id, "cancelled")
    }
    if (["assistant.thinking", "assistant.reasoning", "assistant.text", "tool.request", "tool.result"].includes(event.type)) {
      setStatus("running")
      setContinueAvailable(false)
      setCanCancel(true)
    }
    if (event.type === "tool.request" && stringValue(data.toolName) === "skill_registry") {
      const toolCallID = stringValue(data.toolCallID)
      if (toolCallID) skillRegistryToolCalls.add(toolCallID)
    }
    if (event.type === "tool.result") {
      const toolCallID = stringValue(data.toolCallID)
      if (toolCallID && skillRegistryToolCalls.delete(toolCallID)) void loadSessionSkills(id, currentLifecycle)
    }
    if (event.type === "permission.requested") {
      const request = permissionFromEvent(data, id)
      if (request) setPermissions((current) => upsertRequest(current, request))
      setStatus("awaiting permission")
      setContinueAvailable(false)
      setCanCancel(true)
      void refreshPending(id, currentLifecycle)
    }
    if (event.type === "question.request") {
      const request = questionFromEvent(data, id)
      if (request) setQuestions((current) => upsertRequest(current, request))
      setStatus("awaiting question")
      setContinueAvailable(false)
      setCanCancel(true)
      void refreshPending(id, currentLifecycle)
    }
    if (event.type === "question.result" || event.type === "question.cancelled") {
      const requestID = stringValue(data.requestID)
      setQuestions((current) => current.filter((request) => request.id !== requestID))
      void refreshPending(id, currentLifecycle)
    }
    if (event.type === "context.project.loaded") setContextSources(sourcesFromEvent(data))
    if (event.type === "skill.updated") {
      void loadSkills(id, currentLifecycle)
      props.onSkillUpdated?.()
    }
    if (event.type === "skill.failed") setNotice(copy("skillActivationFailed"))
  }

  async function loadEarlierHistory(element: HTMLDivElement) {
    const before = historyBefore()
    const id = props.sessionID
    if (before === undefined || !id || historyLoading()) return
    const previousHeight = element.scrollHeight
    setHistoryLoading(true)
    setHistoryError("")
    try {
      const history = await adapter.loadHistory({ sessionID: id, before, limit: historyPageSize(), snapshotID: historySnapshot() })
      if (id !== props.sessionID) return
      setHistoryBefore(history.nextBefore)
      setHistoryHasMore(history.hasMore)
      const earlierItems = historyItemsFromMessages(history.messages, locale())
      // 向上翻页 prepend 的历史条目不播放入场淡入动画，避免阅读中闪烁。
      for (const item of earlierItems) renderedItemIDs.add(item.id)
      setChatItems((current) => mergeHistoryItems(current, earlierItems))
      queueMicrotask(() => (element.scrollTop += element.scrollHeight - previousHeight))
    } catch (error) {
      if (isSnapshotError(error)) {
        setHistoryBefore(undefined)
        setHistoryHasMore(false)
      } else setHistoryError(messageFrom(error, copy("historyLoadError")))
    } finally {
      setHistoryLoading(false)
    }
  }

  async function sendPrompt() {
    const id = props.sessionID
    const currentLifecycle = lifecycleTokens.current()
    const rawText = prompt()
    const text = rawText.trim()
    const admission = resolveChatPromptAdmission(status(), text)
    const previousStatus = status()
    const selectedSkills = rebaseSkillReferences(rawText, text, selectedSkillReferences())
    const previousAttachments = pendingAttachments()
    const readyAttachments = previousAttachments.flatMap((entry) => entry.context ? [entry.context] : [])
    const message = buildChatMessageInput({ text, attachments: readyAttachments })
    const attachmentViews = readyAttachments.map((attachment) => attachment.kind === "image" ? { name: attachment.name, imageUrl: imageDataUrl(attachment) } : { name: attachment.name })
    const attachmentName = attachmentViews[0]?.name
    if (!id || (!text && readyAttachments.length === 0) || busy() || fileBusy() || fileError() || historyLoading() || inputLocked() || props.composerDisabledHint) return
    if (admission === "status_query") {
      await answerStatusQuery({ id, rawText, message, selectedSkills, previousAttachments, attachmentName, attachmentViews })
      return
    }
    const isSteer = admission === "steer"
    setBusy(true)
    setFollowTail(true)
    const userID = `user:${Date.now()}:${promptSequence++}`
    const thinkingID = isSteer ? undefined : `thinking:${id}:${Date.now()}:${promptSequence++}`
    const sentAt = Date.now()
    setChatItems((current) => [
      ...current,
      { ...userChatItem(message.text, userID, formatLocalTime(), selectedSkills, attachmentName, undefined, attachmentViews), at: sentAt },
      ...(thinkingID ? [{ ...thinkingChatItem(thinkingID, locale()), at: sentAt }] : []),
    ])
    if (!isSteer) {
      setStatus("running")
      setTaskTiming(undefined)
      taskTimingSequence = eventSequences.get(id) ?? 0
      setTaskClock(Date.now())
      setContinueAvailable(false)
      setCanCancel(true)
    }
    // 消息发出即清空输入区：草稿、Skill chip 与附件都不保留到本轮运行期。
    setPrompt("")
    setSelectedSkillReferences([])
    setActiveSkillIDs([])
    clearFileContext()
    try {
      if (isSteer) {
        if (!adapter.steerMessage) throw new ChatProtocolError({ code: "CHAT_STEER_UNSUPPORTED", message: copy("steerUnsupported") })
        await adapter.steerMessage({ sessionID: id, skills: selectedSkills, ...message })
      }
      if (!isSteer) await adapter.sendMessage({ sessionID: id, skills: selectedSkills, ...message })
      // @ 引用的 Skill 自动启用为当前 Session 的绑定，之后各轮无需重复 @。
      if (adapter.enableSessionSkill) {
        for (const skill of selectedSkills) {
          void adapter.enableSessionSkill({ sessionID: id, skillID: skill.id }).catch(() => undefined)
        }
      }
      setNotice(copy(isSteer ? "steerSubmitted" : "messageSubmitted"))
      // Prompt admission can race the initial SSE subscription; replay from the last known sequence.
      void connectEvents(id)
      void refreshPending(id, currentLifecycle)
      globalThis.setTimeout(() => {
        if (id === props.sessionID) void refreshPending(id, currentLifecycle)
      }, 50)
    } catch (error) {
      // 发送失败时恢复草稿，避免已输入内容和引用丢失。
      const failureMessage = messageFrom(error, isSteer ? copy("steerSendFailed") : copy("messageSendFailed"))
      setPrompt(rawText)
      setSelectedSkillReferences([...selectedSkills])
      setActiveSkillIDs(selectedSkills.map((skill) => skill.id))
      setPendingAttachments(previousAttachments)
      if (isSteer) {
        setStatus(previousStatus)
        setChatItems((current) => [...current.filter((item) => item.id !== userID), { ...failureChatItem(failureMessage, locale()), at: Date.now() }])
      } else {
        setStatus("failed")
        setCanCancel(false)
        setTaskTiming(undefined)
        setChatItems((current) => [...current.filter((item) => item.id !== thinkingID), { ...failureChatItem(failureMessage, locale()), at: Date.now() }])
      }
      setNotice(failureMessage)
    } finally {
      setBusy(false)
    }
  }

  /**
   * 直接从 Runtime 快照回答运行中的只读状态询问，不启动新的模型调用。
   *
   * @param input - 状态询问及待恢复的输入上下文
   * @author lvdaxianer@yeah.net
   * @date 2026-12-20
   */
  async function answerStatusQuery(input: StatusQueryInput) {
    const sentAt = Date.now()
    setBusy(true)
    appendStatusQueryUserMessage(input, sentAt)
    clearStatusQueryComposer()
    try {
      const state = await adapter.loadState(input.id)
      if (input.id !== props.sessionID) return
      applyState(state)
      setChatItems((current) => [...current, { ...statusQueryChatItem(state, locale()), at: Date.now() }])
      setNotice(copy("statusQueryAnswered"))
    } catch {
      restoreStatusQueryComposer(input)
      setChatItems((current) => [...current, { ...failureChatItem(copy("statusQueryFailed"), locale()), at: Date.now() }])
      setNotice(copy("statusQueryFailed"))
    } finally {
      setBusy(false)
    }
  }

  /**
   * 追加状态询问的用户气泡，并保留 Skill 与附件摘要。
   *
   * @param input - 状态询问输入
   * @param sentAt - 用户提交时间
   * @author lvdaxianer@yeah.net
   * @date 2026-12-20
   */
  function appendStatusQueryUserMessage(input: StatusQueryInput, sentAt: number) {
    setChatItems((current) => [...current, { ...userChatItem(input.message.text, `user:status:${sentAt}`, formatLocalTime(), input.selectedSkills, input.attachmentName, undefined, input.attachmentViews), at: sentAt }])
  }

  /**
   * 清空已经发送的状态询问输入，避免重复提交。
   *
   * @author lvdaxianer@yeah.net
   * @date 2026-12-20
   */
  function clearStatusQueryComposer() {
    setPrompt("")
    setSelectedSkillReferences([])
    setActiveSkillIDs([])
    clearFileContext()
  }

  /**
   * 状态读取失败时恢复原始输入和附件，保证用户可以重试。
   *
   * @param input - 状态询问输入
   * @author lvdaxianer@yeah.net
   * @date 2026-12-20
   */
  function restoreStatusQueryComposer(input: StatusQueryInput) {
    setPrompt(input.rawText)
    setSelectedSkillReferences([...input.selectedSkills])
    setActiveSkillIDs(input.selectedSkills.map((skill) => skill.id))
    setPendingAttachments(input.previousAttachments)
  }

  /**
   * 读取用户选中的 Markdown 或纯文本文件，并保留可重试的失败状态。
   *
   * @param event - 原生文件选择事件
   * @author lvdaxianer@yeah.net
   * @date 2026-11-26
   */
  async function handleFileSelection(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const files = Array.from(input.files ?? [])
    if (files.length === 0) return
    resetFileInput(input)
    await parseSelectedFiles(files)
  }

  /**
   * 处理 composer 的剪贴板文件，并保留普通文字粘贴的浏览器行为。
   *
   * @param event - composer 的剪贴板事件
   * @author lvdaxianer@yeah.net
   * @date 2026-12-12
   */
  function handleComposerPaste(event: ClipboardEvent) {
    if (!props.sessionID || busy() || fileBusy() || inputLocked() || props.composerDisabledHint) return
    const files = createClipboardFiles(Array.from(event.clipboardData?.items ?? []))
    if (files.length > 0) {
      event.preventDefault()
      void parseSelectedFiles(files)
    }
  }

  const canAttachFiles = () => Boolean(props.sessionID) && !busy() && !fileBusy() && !inputLocked() && !props.composerDisabledHint
  const [dragDepth, setDragDepth] = createSignal(0)
  const dragActive = createMemo(() => dragDepth() > 0)

  /** dragenter/dragleave 在子元素间移动会成对触发，用深度计数避免遮罩闪烁。 */
  function handleComposerDragEnter(event: DragEvent) {
    if (!canAttachFiles() || !event.dataTransfer?.types.includes("Files")) return
    event.preventDefault()
    setDragDepth((depth) => depth + 1)
  }

  function handleComposerDragLeave() {
    setDragDepth((depth) => Math.max(0, depth - 1))
  }

  function handleComposerDragOver(event: DragEvent) {
    if (canAttachFiles() && event.dataTransfer?.types.includes("Files")) event.preventDefault()
  }

  function handleComposerDrop(event: DragEvent) {
    setDragDepth(0)
    if (!canAttachFiles()) return
    event.preventDefault()
    const files = Array.from(event.dataTransfer?.files ?? [])
    if (files.length > 0) void parseSelectedFiles(files)
  }

  async function parseSelectedFiles(files: readonly File[]) {
    const limits = attachmentLimits()
    const batchError = validateAttachmentBatch([...pendingAttachments().map((entry) => entry.file), ...files], limits)
    if (batchError) {
      setNotice(batchError)
      return
    }
    const entries = files.map((file) => ({ id: `${file.name}:${file.lastModified}:${Math.random()}`, file, busy: true as const, controller: new AbortController() }))
    setPendingAttachments((current) => [...current, ...entries])
    const results = await Promise.all(entries.map(async (entry) => {
      try {
        const context = await resolveAttachmentContext(entry.file, entry.controller.signal, limits)
        setPendingAttachments((current) => current.map((candidate) => candidate.id === entry.id ? { ...candidate, context, busy: false, error: undefined } : candidate))
        return true
      } catch (error) {
        const message = messageFrom(error, copy("attachmentReadFailed"))
        setPendingAttachments((current) => current.map((candidate) => candidate.id === entry.id ? { ...candidate, busy: false, error: message } : candidate))
        setNotice(message)
        return false
      }
    }))
    if (results.every(Boolean)) setNotice(copy("attachedFile", { name: files.length === 1 ? files[0]!.name : `${files.length} 个附件` }))
  }

  async function resolveAttachmentContext(file: File, signal?: AbortSignal, limits = attachmentLimits()): Promise<AttachmentContext> {
    const parsed = await parseAttachmentFile(file, limits)
    if (parsed.kind !== "resource") return parsed
    if (!props.sessionID || !adapter.uploadAttachmentResource) throw new Error("当前宿主不支持大文件附件上传")
    return { ...parsed, resource: await adapter.uploadAttachmentResource({ sessionID: props.sessionID, file, signal }) }
  }

  function retryAttachment(id: string) {
    const entry = pendingAttachments().find((candidate) => candidate.id === id)
    if (!entry) return
    const controller = new AbortController()
    setPendingAttachments((current) => current.map((candidate) => candidate.id === id ? { ...candidate, busy: true, error: undefined, controller } : candidate))
    void resolveAttachmentContext(entry.file, controller.signal).then(
      (context) => setPendingAttachments((current) => current.map((candidate) => candidate.id === id ? { ...candidate, context, busy: false } : candidate)),
      (error) => setPendingAttachments((current) => current.map((candidate) => candidate.id === id ? { ...candidate, busy: false, error: messageFrom(error, copy("attachmentReadFailed")) } : candidate)),
    )
  }

  function removeAttachment(id: string) {
    pendingAttachments().find((entry) => entry.id === id)?.controller.abort()
    setPendingAttachments((current) => current.filter((entry) => entry.id !== id))
  }

  /**
   * 重置原生选择器，使用户可以再次选择同一个文件。
   *
   * @param input - 原生文件选择器
   * @author lvdaxianer@yeah.net
   * @date 2026-11-26
   */
  function resetFileInput(input: HTMLInputElement) {
    input.value = ""
  }

  /**
   * 清理已选择的文件和原生选择器值，允许重复选择同名文件。
   *
   * @author lvdaxianer@yeah.net
   * @date 2026-11-26
   */
  function clearFileContext() {
    setPendingAttachments([])
    if (fileInput) fileInput.value = ""
  }

  async function continueRun() {
    const id = props.sessionID
    if (!id || !canOfferContinue(status(), continueAvailable()) || continueBusy()) return
    setContinueBusy(true)
    setStatus("running")
    setTaskTiming(undefined)
    taskTimingSequence = eventSequences.get(id) ?? 0
    setTaskClock(Date.now())
    setCanCancel(true)
    try {
      await adapter.continueRun(id)
      setNotice(copy("continueRun"))
    } catch (error) {
      setContinueBusy(false)
      setStatus("failed")
      setCanCancel(false)
      setNotice(messageFrom(error, copy("continueFailed")))
    }
  }

  async function cancelRun() {
    const id = props.sessionID
    if (!id || !canCancel() || cancelBusy()) return
    setCancelBusy(true)
    try {
      await adapter.cancelRun(id)
      setStatus("cancelled")
      setCanCancel(false)
      setTaskTiming((current) => taskTimingAfterCancel(current))
      setTaskClock(Date.now())
      setNotice(copy("cancelRun"))
    } catch (error) {
      setNotice(messageFrom(error, copy("cancelFailed")))
    } finally {
      setCancelBusy(false)
      setCancelConfirmOpen(false)
    }
  }

  async function decide(requestID: string, decision: ChatProtocolAdapter["replyPermission"] extends (input: infer Input) => Promise<void> ? Input extends { decision: infer Decision } ? Decision : never : never) {
    const id = props.sessionID
    if (!id || pendingDecisionID()) return
    setPendingDecisionID(requestID)
    try {
      await adapter.replyPermission({ sessionID: id, requestID, decision })
      setPermissions((current) => current.filter((request) => request.id !== requestID))
      setChatItems((current) => updateChatItem(current, `permission:${requestID}`, { status: decision === "deny" ? "failed" : "completed", content: decision === "deny" ? copy("deny") : copy("completed") }))
      setNotice(
        decision === "deny"
          ? copy("deny")
          : decision === "allow_always"
            ? copy("allowAlways")
            : copy("completed"),
      )
    } catch (error) {
      setNotice(messageFrom(error, copy("permissionFailed")))
    } finally {
      setPendingDecisionID("")
    }
  }

  function chooseAnswer(request: QuestionRequest, questionIndex: number, label: string) {
    const answers = questionAnswers()[request.id] ?? request.questions.map(() => [])
    const current = answers[questionIndex] ?? []
    const question = request.questions[questionIndex]
    const next = question?.multiple
      ? current.includes(label)
        ? current.filter((value) => value !== label)
        : [...current, label]
      : [label]
    setQuestionAnswers((currentAnswers) => ({
      ...currentAnswers,
      [request.id]: answers.map((value, index) => (index === questionIndex ? next : value)),
    }))
  }

  async function replyQuestion(request: QuestionRequest) {
    const id = props.sessionID
    if (!id || busy()) return
    setBusy(true)
    try {
      const answers = questionAnswers()[request.id] ?? request.questions.map(() => [])
      await adapter.replyQuestion({ sessionID: id, requestID: request.id, answers })
      setQuestions((current) => current.filter((item) => item.id !== request.id))
      setChatItems((current) => updateChatItem(current, `question:${request.id}`, { status: "completed", content: copy("questionSubmitted") }))
      setNotice(copy("questionSubmitted"))
    } catch (error) {
      setNotice(messageFrom(error, copy("questionReplyFailed")))
    } finally {
      setBusy(false)
    }
  }

  async function cancelQuestion(requestID: string) {
    const id = props.sessionID
    if (!id || pendingQuestionID()) return
    setPendingQuestionID(requestID)
    try {
      await adapter.cancelQuestion({ sessionID: id, requestID })
      setQuestions((current) => current.filter((request) => request.id !== requestID))
      setChatItems((current) => updateChatItem(current, `question:${requestID}`, { status: "cancelled", content: copy("questionCancelled") }))
      setNotice(copy("questionCancelled"))
    } catch (error) {
      setNotice(messageFrom(error, copy("questionCancelFailed")))
    } finally {
      setPendingQuestionID("")
    }
  }

  function openPermissionSettings() {
    if (supportsPermissionControl()) {
      setPermissionOpen(true)
      void refreshPermissionMode()
      return
    }
    props.onOpenPermissionSettings?.()
    surfaceRoot?.dispatchEvent(new CustomEvent("permission-settings", { bubbles: true }))
  }

  function selectSkill(skill: NexumSkill) {
    const value = prompt()
    const match = value.match(/(?:^|\s)@([a-z0-9-]*)$/i)
    if (!match || match.index === undefined) return
    const tokenStart = match.index + (match[0].startsWith(" ") ? 1 : 0)
    const nextValue = `${value.slice(0, tokenStart)}@${skill.id} `
    const reference = { id: skill.id, name: skill.name, ...(skill.namespace ? { namespace: skill.namespace } : {}), mention: { start: tokenStart, end: tokenStart + skill.id.length + 1, text: `@${skill.id}` } }
    setPrompt(nextValue)
    setSelectedSkillReferences((current) => [...rebaseSkillReferences(value, nextValue, current.filter((item) => item.id !== skill.id)), reference])
    setActiveSkillIDs((current) => (current.includes(skill.id) ? current : [...current, skill.id]))
  }

  /** 移除已附加的 Skill：从输入文本、结构化引用和 chip 列表中一并去掉。 */
  function removeActiveSkill(id: string) {
    const reference = selectedSkillReferences().find((item) => item.id === id)
    if (!reference) return
    const value = prompt()
    const nextValue = value.slice(0, reference.mention.start) + value.slice(reference.mention.end)
    const remaining = rebaseSkillReferences(value, nextValue, selectedSkillReferences().filter((item) => item.id !== id))
    setPrompt(nextValue)
    setSelectedSkillReferences(remaining)
    setActiveSkillIDs(remaining.map((item) => item.id))
  }

  function handleScroll(element: HTMLDivElement) {
    if (programmaticScroll) {
      programmaticScroll = false
      return
    }
    // 无用户滚动意图的 scroll 事件来自 scroll anchoring 或内容物化，不改变跟随状态。
    if (Date.now() - userScrollIntentAt > 600) return
    setFollowTail(element.scrollHeight - element.scrollTop - element.clientHeight < 96)
    if (element.scrollTop <= 96 && historyHasMore() && !historyLoading()) void loadEarlierHistory(element)
  }

  function markUserScrollIntent() {
    userScrollIntentAt = Date.now()
  }

  /** 回到最新消息：跳到底部并恢复生成时的自动跟随。 */
  function jumpToBottom() {
    setFollowTail(true)
    scrollToTail()
  }

  createEffect(() => {
    if (!followTail() || !conversationBody) {
      tailScrollBatch.clear()
      return
    }
    chatItems()
    tailScrollBatch.push(undefined)
  })

  /** 消息流内容高度变化的兜底跟随：子代理活动行、离屏条目物化等不经过 chatItems
      的高度变化，靠 ResizeObserver 感知并重新对齐底部。 */
  let streamResizeObserver: ResizeObserver | undefined
  function observeStream(element: HTMLDivElement) {
    streamResizeObserver?.disconnect()
    streamResizeObserver = new ResizeObserver(() => {
      if (followTail()) tailScrollBatch.push(undefined)
    })
    streamResizeObserver.observe(element)
  }
  onCleanup(() => streamResizeObserver?.disconnect())

  return (
    <section
      class={`nexum-chat-surface ${props.class ?? ""}`}
      data-testid="chat-surface"
      data-theme={props.theme}
      ref={(element) => (surfaceRoot = element)}
      onClick={handleSurfaceClick}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return
        if (previewImage()) {
          setPreviewImage(undefined)
          return
        }
        if (subagentLiveTarget()) {
          closeSubagentTranscript()
          return
        }
        if (modelPickerOpen()) {
          setModelPickerOpen(false)
          return
        }
        if (taskProgressOpen()) {
          setTaskProgressOpen(false)
          return
        }
        handleSessionPromptEscape()
      }}
    >
      <Show when={props.showHeader !== false && (props.title || props.sessionID)}>
        <header class="nexum-chat-header">
          <div class="nexum-chat-header-inner">
            <h2>{props.title ?? copy("sessionPrompt")}</h2>
            <Show when={props.sessionID}>
              <div class="nexum-chat-session-prompt" data-session-prompt-editor>
                <button
                  type="button"
                  class="nexum-chat-session-prompt-trigger"
                  aria-expanded={sessionPromptOpen()}
                  aria-controls="nexum-chat-session-prompt-panel"
                  aria-label={copy("sessionPromptOpen")}
                  disabled={sessionPromptBusy()}
                  onClick={openSessionPromptEditor}
                >
                  <span class="nexum-chat-session-prompt-label">{copy("sessionPrompt")}</span>
                  <span class="nexum-chat-session-prompt-value">{sessionPrompt() || copy("sessionPromptEmpty")}</span>
                </button>
                <Show when={sessionPromptOpen()}>
                  <div id="nexum-chat-session-prompt-panel" class="nexum-chat-session-prompt-panel" role="dialog" aria-labelledby="nexum-chat-session-prompt-title" data-session-prompt-editor>
                    <div class="nexum-chat-session-prompt-heading">
                      <strong id="nexum-chat-session-prompt-title">{copy("sessionPromptTitle")}</strong>
                      <span>{copy("sessionPromptCharacters", { value: sessionPromptDraft().length })}</span>
                    </div>
                    <textarea
                      ref={(element) => (sessionPromptTextarea = element)}
                      value={sessionPromptDraft()}
                      placeholder={copy("sessionPromptPlaceholder")}
                      aria-label={copy("sessionPromptTitle")}
                      onInput={(event) => { setSessionPromptDraft(event.currentTarget.value); setSessionPromptError("") }}
                    />
                    <Show when={sessionPromptError()}>
                      <p class="nexum-chat-session-prompt-error" role="alert">{sessionPromptError()}</p>
                    </Show>
                    <Show when={!adapter.updateSessionPrompt}>
                      <p class="nexum-chat-session-prompt-hint">{copy("sessionPromptUpdateUnavailable")}</p>
                    </Show>
                    <div class="nexum-chat-session-prompt-actions">
                      <button type="button" class="nexum-chat-button" onClick={closeSessionPromptEditor} disabled={sessionPromptBusy()}>{copy("sessionPromptCancel")}</button>
                      <button type="button" class="nexum-chat-button" onClick={clearSessionPrompt} disabled={sessionPromptBusy() || !adapter.updateSessionPrompt || (!sessionPrompt() && !sessionPromptDraft())}>{copy("sessionPromptClear")}</button>
                      <button type="button" class="nexum-chat-primary" onClick={() => void saveSessionPrompt()} disabled={sessionPromptBusy() || !adapter.updateSessionPrompt || !sessionPromptDirty()}>{sessionPromptBusy() ? copy("sessionPromptSaving") : copy("sessionPromptSave")}</button>
                    </div>
                  </div>
                </Show>
              </div>
            </Show>
          </div>
          <Show when={props.showSessionSkills !== false && props.sessionID && (adapter.loadSessionSkills || skills().length > 0)}>
            <div class="nexum-chat-session-skills" data-testid="session-skills" aria-label={copy("sessionSkills")}>
              <span class="nexum-chat-session-skills-label">{copy("sessionSkills")}</span>
              <div class="nexum-chat-session-skills-list">
                <For each={sessionSkillOptions()}>{(item) => {
                  const enabled = () => item.binding?.status === "enabled"
                  const unavailable = () => item.binding?.status === "unavailable"
                  const disabled = () => Boolean(sessionSkillBusy()) || inputLocked() || (!enabled() && item.skill.status !== "ready")
                  return (
                    <div class="nexum-chat-session-skill" data-skill-id={item.skill.id}>
                      <span class="nexum-chat-chip skill-chip">@{item.skill.id}</span>
                      <Show when={unavailable()}><small class="nexum-chat-session-skill-status">{copy("sessionSkillUnavailable")}</small></Show>
                      <button
                        type="button"
                        class="nexum-chat-button"
                        disabled={disabled()}
                        aria-pressed={enabled()}
                        onClick={() => void toggleSessionSkill(item.skill.id, enabled())}
                      >
                        {sessionSkillBusy() === item.skill.id ? copy("processing") : enabled() ? copy("sessionSkillDisable") : copy("sessionSkillEnable")}
                      </button>
                    </div>
                  )
                }}</For>
              </div>
            </div>
          </Show>
        </header>
      </Show>
      <div class="nexum-chat-main">
      <div class="nexum-chat-column">
      <SubagentPanel
        items={subagents()}
        activity={subagentActivity()}
        results={subagentResults()}
        permissions={subagentPermissions()}
        activityLog={subagentActivityLog()}
        liveTarget={subagentLiveTarget()}
        locale={locale()}
        prompt={subagentPrompt()}
        promptTarget={subagentPromptTarget()}
        busy={subagentBusy()}
        error={subagentError()}
        onPromptChange={(value) => { setSubagentPrompt(value); setSubagentError("") }}
        onPromptTargetChange={setSubagentPromptTarget}
        onOpen={openSubagent}
        onToggleLive={toggleSubagentLive}
        onPrompt={async (childSessionID) => {
          const text = subagentPrompt().trim()
          if (!text || subagentBusy()) return
          setSubagentBusy(`prompt:${childSessionID}`)
          setSubagentError("")
          try {
            if (!adapter.promptSubagent) return
            await adapter.promptSubagent({ parentSessionID: props.sessionID, childSessionID, text })
            setSubagentPrompt("")
            setNotice(copy("subagentPromptSubmitted"))
          } catch (error) {
            setSubagentError(messageFrom(error, copy("subagentPromptFailed")))
          } finally {
            setSubagentBusy("")
          }
        }}
        onPermission={(childSessionID, requestID, decision) => void replySubagentPermission(childSessionID, requestID, decision)}
      />
      <div class="nexum-chat-body-wrap">
        <div
          class="nexum-chat-body conversation-body"
          ref={(element) => (conversationBody = element)}
          onScroll={(event) => handleScroll(event.currentTarget)}
          onWheel={markUserScrollIntent}
          onTouchMove={markUserScrollIntent}
          onPointerDown={(event) => { if (event.target === event.currentTarget) markUserScrollIntent() }}
          onKeyDown={(event) => { if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) markUserScrollIntent() }}
        >
          <div class="nexum-chat-stream" role="log" aria-live="polite" ref={observeStream}>
            <Show when={historyHasMore()}>
              <div class="nexum-chat-history-actions">
                <button
                  type="button"
                  class="nexum-chat-button nexum-chat-history-load-more"
                  aria-label={copy("loadEarlierHistory")}
                  disabled={historyLoading()}
                  onClick={() => { if (conversationBody) void loadEarlierHistory(conversationBody) }}
                >
                  {historyLoading() ? copy("historyLoading") : copy("loadEarlierHistory")}
                </button>
              </div>
            </Show>
            <Show when={historyLoading() && chatItems().length === 0}><div class="nexum-chat-load-status" role="status">{copy("loadingChat")}</div></Show>
            <Show when={historyError()}>
              <div class="nexum-chat-error" role="alert"><span>{historyError()}</span><button type="button" onClick={() => void initialize(props.sessionID, lifecycleTokens.current())}>{copy("retry")}</button></div>
            </Show>
            <Show when={chatItems().length > 0} fallback={<Show when={!showInlineRuntimePhase()}><div class="nexum-chat-empty"><strong>{props.sessionID ? copy("sessionReady") : copy("waitingSession")}</strong><p>{props.sessionID ? copy("sessionReadyHint") : copy("waitingSessionHint")}</p></div></Show>}>
              <For each={streamRows()}>{(row, index) => {
                const streakHead = () => reasoningStreaks().heads.get(row.id)
                const streakFollowerHead = () => reasoningStreaks().followers.get(row.id)
                const reasoningHidden = () => {
                  const head = streakFollowerHead()
                  return head !== undefined && !expandedStreakIDs().has(head)
                }
                return <ChatItemView item={row.item()} sessionID={props.sessionID} loadMessageAttachment={adapter.loadMessageAttachment} isNew={markItemNew(row.id)} isLiveTail={liveAssistantTailID() === row.id} phaseLabel={index() === streamRows().length - 1 ? currentRuntimeStatusText() : undefined} locale={locale()} turnStart={agentTurnStarts().has(row.id)} turnStats={visibleTurnStats().get(row.id)} subagentActivity={row.item().subagentID ? subagentActivity()[row.item().subagentID ?? ""] : undefined} subagentPermissions={row.item().subagentID ? subagentPermissions()[row.item().subagentID ?? ""] ?? [] : []} reasoningStreakCount={streakHead()} reasoningHidden={reasoningHidden()} onToggleStreak={() => toggleReasoningStreak(row.id)} onSubagentPermission={(childSessionID, requestID, decision) => void replySubagentPermission(childSessionID, requestID, decision)} onOpenSubagent={(childSessionID) => void openSubagent(childSessionID)} onPreviewImage={setPreviewImage} />
              }}</For>
              <Show when={showLiveTail()}>
                <LiveTailIndicator item={liveTailItem()} locale={locale()} />
              </Show>
            </Show>
            <Show when={showInlineRuntimePhase()}>
              <RuntimePhaseStatusView label={currentRuntimeStatusText()} />
            </Show>
          </div>
        </div>
        <Show when={currentTaskProgress()}>
          {(progress) => {
            const tasks = () => progress().tasks ?? []
            const summary = () => summarizeTaskProgress(tasks())
            const subtitle = () => {
              const runningTitle = tasks().find((task) => task.status === "running")?.title
              if (runningTitle) return copy("taskProgressCurrent", { value: runningTitle })
              return summary().completed >= summary().total ? copy("taskProgressAllDone") : copy("taskProgressIdle")
            }
            const segmentWidth = (count: number) => `${summary().total > 0 ? (count / summary().total) * 100 : 0}%`
            const legendItems = () => [
              { status: "completed", count: summary().completed, label: copy("taskFinished") },
              { status: "running", count: summary().running, label: copy("taskRunning") },
              { status: "failed", count: summary().failed, label: copy("taskStatusFailed") },
              { status: "blocked", count: summary().blocked, label: copy("taskStatusBlocked") },
              { status: "queued", count: summary().queued, label: copy("taskStatusQueued") },
              { status: "cancelled", count: summary().cancelled, label: copy("taskStatusCancelled") },
            ].filter((item) => item.count > 0)
            return (
              <div
                ref={(element) => { taskProgressRoot = element }}
                class={`nexum-chat-task-progress${taskProgressOpen() ? " is-open" : ""}`}
                data-testid="task-progress-panel"
              >
                <button
                  type="button"
                  class="nexum-chat-task-progress-trigger"
                  aria-expanded={taskProgressOpen()}
                  aria-controls="nexum-chat-task-progress-panel"
                  onClick={() => setTaskProgressOpen((open) => !open)}
                >
                  <span class="nexum-chat-task-progress-icon" aria-hidden="true">
                    <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M5.8 4.2h7M5.8 8h7M5.8 11.8h4.5M2.2 4.2h.01M2.2 8h.01M2.2 11.8h.01" />
                    </svg>
                  </span>
                  <span class="nexum-chat-task-progress-trigger-copy">
                    <span class="nexum-chat-task-progress-heading">
                      <strong>{copy("taskProgressPanel")}</strong>
                      <span class="nexum-chat-task-progress-count" aria-live="polite">{copy("taskProgressCount", { completed: summary().completed, total: summary().total })}</span>
                    </span>
                    <span class="nexum-chat-task-progress-current" title={subtitle()}>{subtitle()}</span>
                  </span>
                  <svg class="nexum-chat-task-progress-chevron" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="m4 6 4 4 4-4" />
                  </svg>
                </button>
                <Show when={taskProgressOpen()}>
                  <div class="nexum-chat-task-progress-summary">
                    <div
                      class="nexum-chat-task-progress-track"
                      role="progressbar"
                      aria-label={copy("taskProgressPanel")}
                      aria-valuemin={0}
                      aria-valuemax={summary().total}
                      aria-valuenow={summary().completed}
                    >
                      <span class="is-completed" style={{ width: segmentWidth(summary().completed) }} />
                      <span class="is-running" style={{ width: segmentWidth(summary().running) }} />
                      <span class="is-blocked" style={{ width: segmentWidth(summary().blocked) }} />
                      <span class="is-failed" style={{ width: segmentWidth(summary().failed) }} />
                      <span class="is-cancelled" style={{ width: segmentWidth(summary().cancelled) }} />
                    </div>
                    <div class="nexum-chat-task-progress-legend">
                      <For each={legendItems()}>{(item) => (
                        <span class={`nexum-chat-task-progress-legend-item is-${item.status}`}><i aria-hidden="true" />{item.label} {item.count}</span>
                      )}</For>
                    </div>
                  </div>
                  <section id="nexum-chat-task-progress-panel" class="nexum-chat-task-progress-panel" role="region" aria-label={copy("taskProgressPanel")}>
                    <ul class="nexum-chat-task-progress-list">
                      <For each={tasks()}>{(task) => {
                        const dependencies = () => taskDependencyTitles(task.dependsOn, tasks()).join(" · ")
                        return (
                          <li class={`nexum-chat-task-progress-row is-${task.status}`} data-task-id={task.id}>
                            <span class={`nexum-chat-task-progress-status is-${task.status}`} aria-hidden="true">{taskProgressStatusIcon(task.status)}</span>
                            <div class="nexum-chat-task-progress-copy">
                              <strong title={task.title}>{task.title}</strong>
                              <Show when={task.activity}>{(activity) => <small class="is-activity" title={activity()}>{activity()}</small>}</Show>
                              <Show when={task.status !== "completed" && task.dependsOn.length > 0}>
                                <small class="is-deps" title={copy("taskProgressDependsOn", { value: dependencies() })}>{copy("taskProgressDependsOn", { value: dependencies() })}</small>
                              </Show>
                            </div>
                            <span class={`nexum-chat-task-progress-label is-${task.status}`}>{taskProgressStatusLabel(task)}</span>
                          </li>
                        )
                      }}</For>
                    </ul>
                  </section>
                </Show>
              </div>
            )
          }}
        </Show>
        <Show when={!followTail() && !taskProgressOpen()}>
          <button type="button" class="nexum-chat-jump" onClick={jumpToBottom} aria-label={copy("jumpBottom")}>↓ {copy("jumpBottom")}</button>
        </Show>
      </div>

      <Show when={permissions().length > 0}>
        <section class="nexum-chat-requests" data-testid="prompt-permission" aria-live="assertive">
          <div class="nexum-chat-request-title">
            <strong>{copy("permissionTitle")}</strong>
            <span>
              {permissions().length}
              <Show when={props.onOpenPermissionSettings}>
                <> · <button type="button" class="nexum-chat-request-settings" onClick={() => openPermissionSettings()}>{copy("permissionSettings")}</button></>
              </Show>
            </span>
          </div>
          <For each={permissions()}>{(request) => <div class="nexum-chat-request"><div><strong title={request.resource}>{request.action} · {request.resource}</strong><small title={request.reason}>{request.reason}</small></div><div class="nexum-chat-request-actions" data-testid="permission-actions"><button disabled={Boolean(pendingDecisionID())} onClick={() => void decide(request.id, "allow_once")}>{pendingDecisionID() === request.id ? copy("processing") : copy("allowOnce")}</button><button disabled={Boolean(pendingDecisionID())} onClick={() => void decide(request.id, "allow_always")}>{copy("allowAlways")}</button><button class="is-danger" disabled={Boolean(pendingDecisionID())} onClick={() => void decide(request.id, "deny")}>{copy("deny")}</button></div></div>}</For>
        </section>
      </Show>

      <Show when={recoveryRequired().length > 0}>
        <section class="nexum-chat-error" data-testid="interaction-recovery" role="alert">
          <strong>{copy("interactionRecoveryTitle")}</strong>
          <p>{copy("interactionRecoveryHint")}</p>
        </section>
      </Show>

      <Show when={questions().length > 0}>
        <section class="nexum-chat-requests" aria-live="assertive"><div class="nexum-chat-request-title"><strong>{copy("questionTitle")}</strong><span>{questions().length}</span></div><For each={questions()}>{(request) => <div class="nexum-chat-question"><div class="nexum-chat-question-head"><strong>{request.id}</strong><button type="button" onClick={() => void cancelQuestion(request.id)} disabled={pendingQuestionID() === request.id}>{pendingQuestionID() === request.id ? copy("cancelling") : copy("cancel")}</button></div><For each={request.questions}>{(question, questionIndex) => <div class="nexum-chat-question-block"><strong>{question.question}</strong><div class="nexum-chat-options"><For each={question.options}>{(option) => <button type="button" classList={{ "is-selected": questionAnswers()[request.id]?.[questionIndex()]?.includes(option.label) }} aria-pressed={questionAnswers()[request.id]?.[questionIndex()]?.includes(option.label)} onClick={() => chooseAnswer(request, questionIndex(), option.label)}><span>{option.label}</span><small>{option.description}</small></button>}</For></div></div>}</For><button type="button" class="nexum-chat-primary" disabled={busy()} onClick={() => void replyQuestion(request)}>{busy() ? copy("submitting") : copy("submitAnswer")}</button></div>}</For></section>
      </Show>

      <div class="nexum-chat-composer">
        <div class="nexum-chat-composer-inner">
          <Show when={taskTiming()}>
            {(task) => (
              <div class="nexum-chat-task-timer" data-task-timer="true" data-task-status={task().displayStatus} role="status" aria-live="polite">
                <span class="nexum-chat-task-timer-dot" aria-hidden="true" />
                <span class="nexum-chat-task-timer-label">{copy("taskElapsed")}</span>
                <strong>{formatTaskElapsed(taskElapsed())}</strong>
                <span class="nexum-chat-task-timer-status">{taskStatusCopy(task().displayStatus)}</span>
              </div>
            )}
          </Show>
          <div
            class="nexum-chat-composer-card"
            classList={{ "is-drag-over": dragActive() }}
            onDragEnter={handleComposerDragEnter}
            onDragLeave={handleComposerDragLeave}
            onDragOver={handleComposerDragOver}
            onDrop={handleComposerDrop}
          >
            <Show when={dragActive()}>
              <div class="nexum-chat-drop-overlay" aria-hidden="true">{copy("dropAttachmentHint")}</div>
            </Show>
            <Show when={pendingAttachments().length > 0}>
              <div class="nexum-chat-file-status" aria-live="polite">
                <span class="nexum-chat-file-summary">{copy("attachmentSummary", { count: pendingAttachments().length, size: formatAttachmentBytes(pendingAttachmentBytes()), limit: formatAttachmentBytes(attachmentLimits().maxBatchBytes) })}</span>
                <For each={pendingAttachments()}>{(entry) => (
                  <div class="nexum-chat-file-entry">
                    <Show when={entry.busy}><span class="nexum-chat-file-chip is-busy"><span class="nexum-chat-file-icon" aria-hidden="true">📎</span>{copy("parsingAttachment")}</span></Show>
                    <Show when={!entry.busy && entry.context}>
                      {(file) => <span class="nexum-chat-file-chip" classList={{ "has-image": file().kind === "image" }}>
                        <Show when={imageAttachmentPreview(file())}>{(preview) => <button type="button" class="nexum-chat-file-open" aria-label={`${copy("previewImage")}: ${preview().name}`} title={copy("previewImage")} onClick={() => setPreviewImage(preview())}><img class="nexum-chat-file-thumb" src={preview().src} alt={preview().name} /></button>}</Show>
                        <Show when={file().kind !== "image"}><span class="nexum-chat-file-icon" aria-hidden="true">📄</span></Show>
                        <span class="nexum-chat-file-name" title={file().name}>{file().name}</span>
                        <button type="button" class="nexum-chat-file-remove" aria-label={`${copy("removeAttachment")}: ${file().name}`} title={`${copy("removeAttachment")}: ${file().name}`} onClick={() => removeAttachment(entry.id)} disabled={busy() || inputLocked()}>✕</button>
                      </span>}
                    </Show>
                    <Show when={!entry.busy && entry.error}><span class="nexum-chat-file-error" role="alert">{messageFrom(entry.error, copy("attachmentReadFailed"))}</span><button type="button" class="nexum-chat-file-retry" onClick={() => retryAttachment(entry.id)} disabled={busy() || inputLocked()} aria-label={`${copy("retry")}: ${entry.file.name}`}>{copy("retry")}</button></Show>
                    <Show when={entry.busy || entry.error}>
                      <button type="button" class="nexum-chat-file-remove" aria-label={`${copy("removeAttachment")}: ${entry.file.name}`} title={`${copy("removeAttachment")}: ${entry.file.name}`} onClick={() => removeAttachment(entry.id)} disabled={busy() || inputLocked() || entry.busy}>✕</button>
                    </Show>
                  </div>
                )}</For>
              </div>
            </Show>
            <Show when={activeSkillIDs().length > 0}><div class="nexum-chat-active-skills"><span>{copy("attached")}</span><For each={activeSkillIDs()}>{(id) => <span class="nexum-chat-chip skill-chip">@{id}<button type="button" class="nexum-chat-file-remove" aria-label={`${copy("removeSkill")} ${id}`} title={copy("removeSkill")} disabled={busy() || inputLocked()} onClick={() => removeActiveSkill(id)}>✕</button></span>}</For></div></Show>
            <div class="nexum-chat-composer-top">
              <Show when={supportsModelPoolControl()} fallback={<Show when={props.model ?? adapterModel()}>
                <span class="nexum-chat-model" title={copy("currentModel", { value: props.model ?? adapterModel() ?? "" })}>
                  <span aria-hidden="true">◈</span>
                  {props.model ?? adapterModel()}
                </span>
              </Show>}>
                <div class="nexum-chat-model-picker" data-model-picker ref={(element) => (modelPickerElement = element)}>
                  <button
                    type="button"
                    class="nexum-chat-model-trigger"
                    classList={{ "is-open": modelPickerOpen() }}
                    aria-haspopup="dialog"
                    aria-expanded={modelPickerOpen()}
                    aria-controls="nexum-chat-model-popover"
                    aria-label={copy("modelPickerTitle")}
                    title={copy("modelPickerTitle")}
                    disabled={modelControlDisabled()}
                    onClick={toggleModelPicker}
                  >
                    <span class="nexum-chat-model-trigger-icon" aria-hidden="true">◈</span>
                    <span class="nexum-chat-model-trigger-label">{selectedLLMLabel()}</span>
                    <span class="nexum-chat-model-trigger-chevron" aria-hidden="true">
                      <svg viewBox="0 0 12 12" width="12" height="12" fill="none"><path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
                    </span>
                  </button>
                  <Show when={modelPickerOpen()}>
                    <div id="nexum-chat-model-popover" class="nexum-chat-model-popover" role="dialog" aria-label={copy("modelPickerTitle")}>
                      <div class="nexum-chat-model-popover-head">
                        <div>
                          <strong>{copy("modelPickerTitle")}</strong>
                          <small>{copy("modelSwitchNextRun")}</small>
                        </div>
                        <button type="button" class="nexum-chat-model-popover-close" aria-label={copy("closeModelPicker")} onClick={() => setModelPickerOpen(false)}>✕</button>
                      </div>
                      <Show when={showModelSearch()}>
                        <div class="nexum-chat-model-search">
                          <input
                            type="search"
                            class="nexum-chat-model-search-input"
                            value={modelQuery()}
                            placeholder={copy("searchModels")}
                            aria-label={copy("searchModels")}
                            onInput={(event) => setModelQuery(event.currentTarget.value)}
                          />
                        </div>
                      </Show>
                      <div class="nexum-chat-model-popover-body-wrap">
                        <div class="nexum-chat-model-popover-body" ref={(element) => (modelPopoverBody = element)} onScroll={updateModelScrollHint}>
                          <Show when={filteredLLMModels().length > 0}>
                            <div class="nexum-chat-model-section">
                              <div class="nexum-chat-model-section-label"><span>{copy("taskModel")}</span><small>{copy("requiredModel")}</small></div>
                              <div class="nexum-chat-model-options" role="radiogroup" aria-label={copy("taskModel")}>
                                <For each={filteredLLMModels()}>{(model) => (
                                  <button type="button" role="radio" aria-checked={selectedLLM() === model.id} class="nexum-chat-model-option" classList={{ "is-active": selectedLLM() === model.id }} title={`${model.model} · ${model.id} · ${model.modelType}`} disabled={modelControlDisabled()} onClick={() => void handleModelChange("llm", model.id)}>
                                    <span class="nexum-chat-model-option-copy"><strong>{model.model}</strong></span>
                                    <Show when={selectedLLM() === model.id}><span class="nexum-chat-model-option-check" aria-hidden="true">✓</span></Show>
                                  </button>
                                )}</For>
                              </div>
                            </div>
                          </Show>
                          <Show when={(modelPools()?.multimodal.length ?? 0) > 0 && (filteredMultimodalModels().length > 0 || showMultimodalNone())}>
                            <div class="nexum-chat-model-section">
                              <div class="nexum-chat-model-section-label"><span>{copy("imageParser")}</span><small>{copy("optionalModel")}</small></div>
                              <div class="nexum-chat-model-options" role="radiogroup" aria-label={copy("imageParser")}>
                                <Show when={showMultimodalNone()}>
                                  <button type="button" role="radio" aria-checked={!selectedMultimodal()} class="nexum-chat-model-option" classList={{ "is-active": !selectedMultimodal() }} disabled={modelControlDisabled()} onClick={() => void handleModelChange("multimodal", "")}>
                                    <span class="nexum-chat-model-option-copy"><strong>{copy("multimodalNone")}</strong><small>{copy("noImageParser")}</small></span>
                                    <Show when={!selectedMultimodal()}><span class="nexum-chat-model-option-check" aria-hidden="true">✓</span></Show>
                                  </button>
                                </Show>
                                <For each={filteredMultimodalModels()}>{(model) => (
                                  <button type="button" role="radio" aria-checked={selectedMultimodal() === model.id} class="nexum-chat-model-option" classList={{ "is-active": selectedMultimodal() === model.id }} title={`${model.model} · ${model.id} · ${model.modelType}`} disabled={modelControlDisabled()} onClick={() => void handleModelChange("multimodal", model.id)}>
                                    <span class="nexum-chat-model-option-copy"><strong>{model.model}</strong></span>
                                    <Show when={selectedMultimodal() === model.id}><span class="nexum-chat-model-option-check" aria-hidden="true">✓</span></Show>
                                  </button>
                                )}</For>
                              </div>
                            </div>
                          </Show>
                          <Show when={noModelMatches()}><div class="nexum-chat-model-empty">{copy("noMatchingModels")}</div></Show>
                        </div>
                        <Show when={modelHasMoreBelow()}><div class="nexum-chat-model-scroll-fade" aria-hidden="true" /></Show>
                      </div>
                      <Show when={modelBusy()}><div class="nexum-chat-model-status" aria-live="polite">{copy("modelSwitching")}</div></Show>
                      <Show when={modelError()}><div class="nexum-chat-model-error" role="alert">{modelError()}</div></Show>
                    </div>
                  </Show>
                </div>
              </Show>
              <Show when={props.composerExtras}>
                <span class="nexum-chat-composer-extras">{props.composerExtras}</span>
              </Show>
              <Show when={!props.composerExtras && (supportsModeControl() || supportsPermissionControl())}>
                <div class="nexum-chat-controls">
                  <div class="nexum-chat-controls-row">
                    <Show when={supportsModeControl()}>
                      <span class={`nexum-chat-mode-badge mode-${effectiveMode()}`} aria-label={`${copy("agentMode")}: ${effectiveMode() === "plan" ? "Plan" : "Build"}`}>{effectiveMode() === "plan" ? "PLAN" : "BUILD"}</span>
                      <div class="nexum-chat-mode-toggle" role="group" aria-label={copy("agentMode")} classList={{ "is-switching": modeBusyNow() }}>
                        <button
                          type="button"
                          class="nexum-chat-mode-button"
                          classList={{ "is-active": effectiveMode() === "plan" }}
                          aria-pressed={effectiveMode() === "plan"}
                          title={copy("planTitle")}
                          disabled={modeControlDisabled() || modeBusyNow()}
                          onClick={() => void handleModeChange("plan")}
                        >
                          Plan
                        </button>
                        <button
                          type="button"
                          class="nexum-chat-mode-button"
                          classList={{ "is-active": effectiveMode() === "build" }}
                          aria-pressed={effectiveMode() === "build"}
                          title={copy("buildTitle")}
                          disabled={modeControlDisabled() || modeBusyNow()}
                          onClick={() => void handleModeChange("build")}
                        >
                          Build
                        </button>
                      </div>
                      <Show when={modeError()}>
                        <small class="nexum-chat-mode-error" role="alert">{modeError()}</small>
                      </Show>
                    </Show>
                    <Show when={supportsPermissionControl()}>
                      <button type="button" class="nexum-chat-perm-chip" title={copy("permissionSettings")} onClick={togglePermissionPopover}>
                        <span aria-hidden="true">{permissionModeOptions.find((option) => option.value === permissionMode())?.icon ?? "🛡"}</span>
                        <span class="nexum-chat-perm-label">{permissionOptions().find((option) => option.value === permissionMode())?.label ?? copy("policyDialog")}</span>
                      </button>
                    </Show>
                  </div>
                </div>
              </Show>
            </div>
            <div class="nexum-chat-composer-entry">
            <Show when={goals().length > 0}>
              <div class="nexum-chat-goal-panel" aria-label={copy("goalPanel")}>
                <For each={goals()}>{(goal) => {
                  const actionBusy = () => goalBusy().startsWith(`${goal.goalID}:`)
                  const canPause = () => goal.status === "active" || goal.status === "created" || goal.status === "blocked"
                  const canResume = () => goal.status === "created" || goal.status === "paused" || goal.status === "blocked"
                  const canCancel = () => !["completed", "failed", "cancelled"].includes(goal.status)
                  return <div class="nexum-chat-goal-card">
                    <div class="nexum-chat-goal-card-head"><strong>{goal.objective}</strong><span class={`nexum-chat-goal-status is-${goal.status}`}>{goal.status}</span></div>
                    <ul class="nexum-chat-goal-criteria"><For each={goal.successCriteria}>{(criterion) => <li>{criterion}</li>}</For></ul>
                    <Show when={goal.progress}><p class="nexum-chat-goal-progress">{goal.progress}</p></Show>
                    <Show when={goal.verification}><p class="nexum-chat-goal-verification" role={goal.verification?.status === "failed" ? "alert" : undefined}>{goal.verification?.summary}</p></Show>
                    <div class="nexum-chat-goal-actions">
                      <Show when={canPause()}><button type="button" class="nexum-chat-button" disabled={actionBusy()} onClick={() => void handleGoalAction(goal.goalID, "pause")}>{copy("pauseGoal")}</button></Show>
                      <Show when={canResume()}><button type="button" class="nexum-chat-button" disabled={actionBusy()} onClick={() => void handleGoalAction(goal.goalID, "resume")}>{copy("resumeGoal")}</button></Show>
                      <Show when={canCancel()}>
                        <Show when={goalCancelConfirm() === goal.goalID} fallback={<button type="button" class="nexum-chat-button is-danger" disabled={actionBusy()} onClick={() => confirmCancelGoal(goal.goalID)}>{copy("cancelGoal")}</button>}>
                          <span class="nexum-chat-confirm"><span>{copy("confirmCancelGoal")}</span><button type="button" class="is-danger" disabled={actionBusy()} onClick={() => void handleGoalAction(goal.goalID, "cancel")}>{copy("confirm")}</button><button type="button" disabled={actionBusy()} onClick={() => setGoalCancelConfirm("")}>{copy("back")}</button></span>
                        </Show>
                      </Show>
                    </div>
                  </div>
                }}</For>
                <Show when={goalError()}><p class="nexum-chat-goal-error" role="alert">{goalError()}</p></Show>
              </div>
            </Show>
            <Show when={skillSuggestions().length > 0}><div class="nexum-chat-suggestions" role="listbox" aria-label={copy("skillSuggestions")}><For each={skillSuggestions()}>{(skill, index) => <button type="button" role="option" classList={{ "is-active": index() === activeSuggestion() % skillSuggestions().length }} aria-selected={index() === activeSuggestion() % skillSuggestions().length} onMouseDown={(event) => event.preventDefault()} onClick={() => selectSkill(skill)}><span class="nexum-chat-suggestion-name">@{skill.id}</span><small class="nexum-chat-suggestion-desc">{copy(skill.namespace === "session" ? "skillScopeSession" : "skillScopeGlobal")} · {skill.description}</small></button>}</For></div></Show>
            <textarea aria-label={copy("codingPrompt")} value={prompt()} onPaste={(event) => void handleComposerPaste(event)} onInput={(event) => { const nextValue = event.currentTarget.value; const nextReferences = rebaseSkillReferences(prompt(), nextValue, selectedSkillReferences()); setSelectedSkillReferences(nextReferences); setActiveSkillIDs(nextReferences.map((skill) => skill.id)); setActiveSuggestion(0); setSuggestionsDismissed(false); setPrompt(nextValue) }} onKeyDown={(event) => {
              const suggestions = skillSuggestions()
              if (suggestions.length > 0 && !event.isComposing) {
                if (event.key === "ArrowDown") { event.preventDefault(); setActiveSuggestion((index) => (index + 1) % suggestions.length); return }
                if (event.key === "ArrowUp") { event.preventDefault(); setActiveSuggestion((index) => (index - 1 + suggestions.length) % suggestions.length); return }
                if (event.key === "Enter" || event.key === "Tab") { event.preventDefault(); selectSkill(suggestions[activeSuggestion() % suggestions.length]); return }
                if (event.key === "Escape") { event.preventDefault(); setSuggestionsDismissed(true); return }
              }
              if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); void sendPrompt() }
            }} placeholder={props.composerDisabledHint ?? (inputLocked() ? copy("replyingPlaceholder") : inputAdmission() === "steer" ? copy("steerPlaceholder") : copy("promptPlaceholder"))} disabled={!props.sessionID || busy() || inputLocked() || Boolean(props.composerDisabledHint)} />
            </div>
            <div class="nexum-chat-composer-bar prompt-bar">
              <input ref={(element) => (fileInput = element)} class="nexum-chat-file-input" type="file" multiple accept={ATTACHMENT_ACCEPT} aria-label={copy("chooseAttachment")} tabindex="-1" onChange={(event) => void handleFileSelection(event)} disabled={!props.sessionID || busy() || fileBusy() || inputLocked() || Boolean(props.composerDisabledHint)} />
              <button type="button" class="nexum-chat-button nexum-chat-file-button" onClick={() => fileInput?.click()} disabled={!props.sessionID || busy() || fileBusy() || inputLocked() || Boolean(props.composerDisabledHint)} aria-label={copy("uploadAttachment")}>
                <span class="nexum-chat-file-icon" aria-hidden="true">📎</span>{fileBusy() ? copy("parsing") : copy("uploadAttachment")}
              </button>
              <Show when={supportsGoalModeControl()}>
                <label class="nexum-chat-goal-toggle" classList={{ "is-active": goalMode(), "is-disabled": goalModeControlDisabled() }} title={copy("goalModeHint")}>
                  <input
                    type="checkbox"
                    checked={goalMode()}
                    aria-label={copy("goalMode")}
                    disabled={goalModeControlDisabled()}
                    onChange={(event) => void handleGoalModeChange(event.currentTarget.checked)}
                  />
                  <span class="nexum-chat-goal-switch" aria-hidden="true"><i /></span>
                  <span>{copy("goalMode")}</span>
                </label>
                <Show when={goalModeError()}>
                  <small class="nexum-chat-goal-error" role="alert">{goalModeError()}</small>
                </Show>
              </Show>
              <span class="nexum-chat-hint" classList={{ "is-blocked": Boolean(props.composerDisabledHint) }} title={!props.composerDisabledHint && !inputLocked() && inputAdmission() !== "steer" && !prompt().trim() ? composerTips()[composerTipIndex()] : undefined} onMouseEnter={() => setComposerTipPaused(true)} onMouseLeave={() => setComposerTipPaused(false)}>
                {props.composerDisabledHint ?? (inputLocked() ? copy("agentReplying") : inputAdmission() === "steer" ? copy("steerHint") : prompt().trim() ? shortcutHint() : (
                  <span class="nexum-chat-hint-stage">
                    <Show when={shatterTip()}>
                      {(item) => (
                        <span class="nexum-chat-hint-shatter" aria-hidden="true">
                          <For each={COMPOSER_TIP_SHATTER_SLICES}>{(slice) => (
                            <span class="nexum-chat-hint-slice" style={{ "clip-path": slice.clip, "transform-origin": slice.origin, "--tx": slice.tx, "--ty": slice.ty, "--rot": slice.rot }}>{item().text}</span>
                          )}</For>
                        </span>
                      )}
                    </Show>
                    <For each={[composerTipIndex()]}>{(tipIndex) => <span class="nexum-chat-hint-rotate">{composerTips()[tipIndex]}</span>}</For>
                  </span>
                ))}
              </span>
              <Show when={props.sessionID && canCancel()}>
                <Show
                  when={!cancelConfirmOpen()}
                  fallback={
                    <span class="nexum-chat-confirm">
                      <span>{copy("confirmCancelRun")}</span>
                      <button type="button" class="is-danger" onClick={() => void cancelRun()} disabled={cancelBusy()}>{copy("confirm")}</button>
                      <button type="button" onClick={() => setCancelConfirmOpen(false)}>{copy("back")}</button>
                    </span>
                  }
                >
                  <button type="button" class="nexum-chat-button is-danger" onClick={() => setCancelConfirmOpen(true)}>{copy("cancelRun")}</button>
                </Show>
              </Show>
              <button type="button" class="nexum-chat-primary is-send" aria-label={copy("send")} disabled={!props.sessionID || !prompt().trim() || busy() || fileBusy() || inputLocked() || Boolean(props.composerDisabledHint)} onClick={() => void sendPrompt()}>{busy() ? "…" : "↑"}</button>
            </div>
            <Show when={permissionOpen()}>
              <div class="nexum-chat-policy-pop" role="dialog" aria-label={copy("policyDialog")}>
                <div class="nexum-chat-policy-head">
                  <strong>{copy("policyQuestion")}</strong>
                  <button type="button" class="nexum-chat-policy-close" aria-label={copy("close")} onClick={() => setPermissionOpen(false)}>✕</button>
                </div>
                <div class="nexum-chat-policy-list" role="radiogroup" aria-label={copy("policyDialog")}>
                  <For each={permissionOptions()}>{(option) => (
                    <button
                      type="button"
                      role="radio"
                      aria-checked={permissionMode() === option.value}
                      class="nexum-chat-policy-option"
                      classList={{ "is-active": permissionMode() === option.value }}
                      disabled={permissionBusy()}
                      onClick={() => void applyPermissionMode(option.value)}
                    >
                      <span class="nexum-chat-policy-icon" aria-hidden="true">{option.icon}</span>
                      <span class="nexum-chat-policy-copy">
                        <strong>{option.label}</strong>
                        <small>{option.description}</small>
                      </span>
                      <Show when={permissionMode() === option.value}>
                        <span class="nexum-chat-policy-check" aria-hidden="true">✓</span>
                      </Show>
                    </button>
                  )}</For>
                </div>
                <Show when={permissionExtraGrants() > 0}>
                  <p class="nexum-chat-policy-extra">{copy("extraGrants", { count: permissionExtraGrants() })}</p>
                </Show>
                <Show when={permissionError()}>
                  <p class="nexum-chat-policy-error" role="alert">{permissionError()}</p>
                </Show>
              </div>
            </Show>
          </div>
        </div>
      </div>

      <div class="nexum-chat-footer"><span>{notice()}</span><Show when={contextSources().length > 0}><span>{copy("contextSources", { count: contextSources().length })}</span><For each={contextSources()}>{(source) => <span class="nexum-chat-context-source">{source.path}</span>}</For></Show><Show when={tokenUsage().calls > 0}><span class="nexum-chat-usage">Token {formatTokenCount(tokenUsage().prompt + tokenUsage().completion)} · {copy("inputTokens", { value: formatTokenCount(tokenUsage().prompt) })} · {copy("outputTokens", { value: formatTokenCount(tokenUsage().completion) })}{contextTokens() !== undefined ? ` · ${copy("contextTokens", { value: formatTokenCount(contextTokens() ?? 0) })}` : ""}</span></Show><div><Show when={props.footerExtras}><span class="nexum-chat-footer-extras">{props.footerExtras}</span></Show><span class={`nexum-chat-status-pill pill-${statusPillClass(status())}`}>{activity() ? copy("runtimePhase", { value: runtimePhaseLabel(activity()!.phase, locale()) }) : statusLabel(status(), locale())}</span><Show when={continueAvailable()}><button type="button" class="nexum-chat-button" disabled={continueBusy()} onClick={() => void continueRun()}>{copy("continueRun")}</button></Show></div></div>
      </div>
      <SubagentRail
        items={subagents()}
        activity={subagentActivity()}
        results={subagentResults()}
        permissions={subagentPermissions()}
        locale={locale()}
        liveTarget={subagentLiveTarget()}
        onToggleLive={toggleSubagentLive}
      />
      <SubagentTranscriptModal
        item={subagents().find((item) => item.childSessionID === subagentLiveTarget())}
        items={subagentTranscriptItems()[subagentLiveTarget()] ?? []}
        result={subagentResults()[subagentLiveTarget()]}
        loading={subagentTranscriptLoading() === subagentLiveTarget()}
        error={subagentTranscriptErrors()[subagentLiveTarget()] ?? ""}
        locale={locale()}
        permissions={subagentPermissions()[subagentLiveTarget()] ?? []}
        permissionError={subagentPermissionError()}
        busy={subagentBusy()}
        onClose={closeSubagentTranscript}
        onPermission={(childSessionID, requestID, decision) => void replySubagentPermission(childSessionID, requestID, decision)}
      />
      <Show when={previewImage()}>
        {(image) => (
          <div class="nexum-chat-image-modal" role="presentation" onClick={() => setPreviewImage(undefined)}>
            <section class="nexum-chat-image-dialog" role="dialog" aria-modal="true" aria-label={image().name} onClick={(event) => event.stopPropagation()}>
              <header class="nexum-chat-image-dialog-head">
                <span title={image().name}>{image().name}</span>
                <button type="button" class="nexum-chat-subagent-transcript-close" aria-label={copy("close")} onClick={() => setPreviewImage(undefined)}>✕</button>
              </header>
              <img class="nexum-chat-image-dialog-img" src={image().src} alt={image().name} />
            </section>
          </div>
        )}
      </Show>
      </div>
    </section>
  )
}

/** 执行行/子代理状态字符：运行中转圈、等待权限、失败、完成。 */
function executionGlyph(status: ChatItem["status"]): string {
  if (status === "running" || status === "streaming") return "◐"
  if (status === "waiting") return "✚"
  if (status === "failed") return "✗"
  if (status === "cancelled") return "✕"
  return "✓"
}

/** 时间线尾部的实时状态：最后一个仍处活动态的工具/权限条目（无则 undefined）。
    assistant 流式条目自身就是实时信号（流式文本），不需要尾行代言；
    思考状态行代言"纯思考无推理流"的阶段；不足 8 字的碎片推理不可见，
    也由尾行代言（否则会形成无信号的死区）。 */
function liveTailFromItems(items: readonly ChatItem[]): ChatItem | undefined {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i]
    if (item.kind === "user") continue
    if (item.kind === "assistant") return undefined
    const active = item.status === "running" || item.status === "streaming" || item.status === "waiting"
    if (item.kind === "reasoning") {
      if ((item.content ?? "").trim().length >= 8) return undefined
      return active ? item : undefined
    }
    if (item.kind !== "execution" && !(item.kind === "status" && item.thinking)) continue
    if (active) return item
    return undefined
  }
  return undefined
}

/** 尾行条目在时间线里是否有可见形态：碎片推理（<8 字）渲染为空，需要尾行显示。 */
function tailItemSelfVisible(item: ChatItem): boolean {
  return item.kind !== "reasoning" || (item.content ?? "").trim().length >= 8
}

/** 末尾条目已在列表中可见时不重复渲染尾行，仅碎片推理或尾行不在末尾时才补。 */
export function shouldShowTailIndicator(items: readonly ChatItem[], tail: ChatItem | undefined): boolean {
  if (!tail) return false
  if (items.at(-1)?.id !== tail.id) return true
  return !tailItemSelfVisible(tail)
}

/** 向上滚动才视为用户主动离开底部，向下滚动不打断自动跟随。 */
export function shouldBreakFollowOnWheel(deltaY: number): boolean {
  return deltaY < 0
}

/** 忽略思考心跳的内容刷新：心跳只更新计时，不应增加未读活动数。 */
export function chatActivityMarker(item: ChatItem | undefined): string | undefined {
  if (!item) return undefined
  return `${item.id}:${item.eventType === "assistant.thinking" ? "" : (item.content ?? "")}`
}

/** 流式中的推理统一用带标题的面板承载，避免半截代码片段以裸文本内联展示；完成后的短句才内联。 */
export function isCompactReasoning(content: string, live: boolean): boolean {
  return !live && content.trim().length < 32
}

/** 状态计时刷新间隔：200ms 保持 0.2s 步进，同时将主线程唤醒次数较 100ms 减半。 */
export const LIVE_ELAPSED_INTERVAL_MS = 200

/** 判断滚动位置是否接近底部（用于推理框仅在贴底时跟随新输出）。 */
export function isNearScrollBottom(scrollHeight: number, scrollTop: number, clientHeight: number, threshold = 48): boolean {
  return scrollHeight - scrollTop - clientHeight <= threshold
}

/** 字符串集合内容一致时复用旧引用，避免无关流式更新触发行级重算。 */
export function reuseStringSet(previous: ReadonlySet<string>, next: ReadonlySet<string>): ReadonlySet<string> {
  if (previous.size === next.size && [...next].every((item) => previous.has(item))) return previous
  return next
}

export interface VisibilityIntervalHost {
  readonly isHidden: () => boolean
  readonly onVisibilityChange: (listener: () => void) => () => void
  readonly setInterval: (callback: () => void, ms: number) => unknown
  readonly clearInterval: (handle: unknown) => void
}

/** 页面隐藏时暂停周期任务，恢复可见时重启；未提供宿主时直接对接浏览器 API。 */
export function createVisibilityInterval(tick: () => void, intervalMs: number, host?: VisibilityIntervalHost): () => void {
  const target: VisibilityIntervalHost = host ?? {
    isHidden: () => typeof document !== "undefined" && document.hidden,
    onVisibilityChange: (listener) => {
      if (typeof document === "undefined") return () => {}
      document.addEventListener("visibilitychange", listener)
      return () => document.removeEventListener("visibilitychange", listener)
    },
    setInterval: (callback, ms) => globalThis.setInterval(callback, ms),
    clearInterval: (handle) => globalThis.clearInterval(handle as ReturnType<typeof globalThis.setInterval>),
  }
  let handle: unknown
  const stopTimer = () => {
    if (handle === undefined) return
    target.clearInterval(handle)
    handle = undefined
  }
  const startTimer = () => {
    if (handle !== undefined || target.isHidden()) return
    handle = target.setInterval(tick, intervalMs)
  }
  const unsubscribe = target.onVisibilityChange(() => {
    if (target.isHidden()) {
      stopTimer()
      return
    }
    startTimer()
  })
  startTimer()
  return () => {
    unsubscribe()
    stopTimer()
  }
}

export interface ReplayedReasoning {
  readonly runID: string
  readonly content: string
  readonly startedAt?: string
  readonly sequence: number
}

const concludedReasoningEvents: ReadonlySet<string> = new Set(["assistant.text", "tool.request", "run.settled", "session.completed", "session.failed", "session.cancelled"])

/** 在打开抽屉时的历史回放窗口内累积最新一轮推理，避免进行中的长推理从中间半句开始。 */
export function accumulateReplayedReasoning(
  previous: ReplayedReasoning | undefined,
  event: NexumEvent,
  knownSequence: number,
): ReplayedReasoning | undefined {
  if (event.sequence > knownSequence) return previous
  if (event.type === "assistant.reasoning") {
    const chunk = eventDataOf(event.data).content
    if (typeof chunk !== "string" || !chunk) return previous
    const base = previous?.runID === event.runID ? previous : { runID: event.runID, content: "", startedAt: event.occurredAt, sequence: event.sequence }
    return { ...base, content: base.content + chunk }
  }
  if (previous && event.runID === previous.runID && concludedReasoningEvents.has(event.type)) return undefined
  return previous
}

/** 时间线里是否存在任何活动态条目（含 reasoning/assistant 流式）。 */
function hasActiveChatItem(items: readonly ChatItem[]): boolean {
  return items.some((item) => item.status === "running" || item.status === "streaming" || item.status === "waiting")
}

/** 思考状态行：✻ 动画、实时秒数、呼吸点与推理摘要。 */
function ThinkingStatusView(props: { readonly item: ChatItem; readonly locale?: string; readonly phaseLabel?: string }) {
  const running = () => props.item.status === "streaming" || props.item.status === "running"
  const [elapsed, setElapsed] = createSignal(0)
  createEffect(() => {
    if (!running()) return
    const startedAt = Date.now()
    onCleanup(createVisibilityInterval(() => setElapsed((Date.now() - startedAt) / 1000), LIVE_ELAPSED_INTERVAL_MS))
  })
  return <div class="thinking-card">
    <div class="nexum-chat-status-item thinking-status">
      <Show when={running()} fallback={<span class="thinking-stars" aria-hidden="true">✻</span>}>
        <span class="nexum-chat-loading-spinner" aria-hidden="true" />
      </Show>
      <span>{props.item.eventType === undefined && running() && props.phaseLabel ? props.phaseLabel : (props.item.content || (running() ? chatSurfaceText(props.locale, "thinkingNow") : props.item.title))}</span>
      <Show when={running()}>
        <span class="thinking-elapsed">{elapsed().toFixed(1)}s</span>
        <span class="thinking-dots" aria-hidden="true"><i>·</i><i>·</i><i>·</i></span>
      </Show>
      <Show when={!running() && props.item.thinkingStatus && props.item.thinkingStatus !== props.item.content}>
        <small>{props.item.thinkingStatus}</small>
      </Show>
    </div>
  </div>
}

/** 时间线尾部的实时工作状态行：跟随当前活动（Thinking / 工具 / 权限）。 */
function LiveTailIndicator(props: { readonly item: ChatItem | undefined; readonly locale?: string }) {
  const [elapsed, setElapsed] = createSignal(0)
  let activeID: string | undefined
  let startedAt = 0
  // 心跳会替换 item 对象引用，只在条目 id 变化时重置计时，避免秒数周期性跳回 0。
  createEffect(() => {
    const id = props.item?.id
    if (id === activeID) return
    activeID = id
    startedAt = Date.now()
    setElapsed(0)
  })
  onCleanup(createVisibilityInterval(() => {
    if (activeID) setElapsed((Date.now() - startedAt) / 1000)
  }, LIVE_ELAPSED_INTERVAL_MS))
  return <Show when={props.item}>
    {(item) => <div class="nexum-chat-live-tail" role="status">
      <Switch>
        <Match when={item().eventType === "permission.requested"}>
          <span class="tail-glyph is-wait" aria-hidden="true">✚</span>
          <span>{item().title}</span>
        </Match>
        <Match when={item().kind === "execution"}>
          <span class="tail-glyph" aria-hidden="true">◐</span>
          <span>{item().title}</span>
          <span class="tail-sum">{item().content}</span>
        </Match>
        <Match when={true}>
          <span class="tail-stars" aria-hidden="true">✻</span>
          <span>{item().content || "Thinking"}</span>
          <span class="thinking-elapsed">{elapsed().toFixed(1)}s</span>
          <span class="thinking-dots" aria-hidden="true"><i>·</i><i>·</i><i>·</i></span>
        </Match>
      </Switch>
    </div>}
  </Show>
}

/** 消息流内的运行阶段兜底行：只要本轮未结束且没有可见流式输出，就持续给出当前阶段反馈。 */
function RuntimePhaseStatusView(props: { readonly label: string }) {
  const [elapsed, setElapsed] = createSignal(0)
  const startedAt = Date.now()
  onCleanup(createVisibilityInterval(() => setElapsed((Date.now() - startedAt) / 1000), LIVE_ELAPSED_INTERVAL_MS))
  return <div class="nexum-chat-live-tail" data-testid="runtime-phase-status" role="status" aria-live="polite">
    <span class="nexum-chat-loading-spinner" aria-hidden="true" />
    <span>{props.label}</span>
    <span class="thinking-elapsed">{elapsed().toFixed(1)}s</span>
    <span class="thinking-dots" aria-hidden="true"><i>·</i><i>·</i><i>·</i></span>
  </div>
}

function HistoryAttachmentImage(props: { readonly sessionID: ChatSessionID; readonly messageIndex: number; readonly attachmentIndex?: number; readonly name: string; readonly locale?: string; readonly load: NonNullable<ChatProtocolAdapter["loadMessageAttachment"]>; readonly onPreviewImage?: (image: { readonly src: string; readonly name: string }) => void }) {
  const [src, setSrc] = createSignal<string>()
  let requestedKey = ""
  createEffect(() => {
    const key = `${props.sessionID}:${props.messageIndex}:${props.attachmentIndex ?? 0}`
    if (requestedKey === key) return
    requestedKey = key
    let active = true
    void props.load({ sessionID: props.sessionID, messageIndex: props.messageIndex, attachmentIndex: props.attachmentIndex }).then((image) => {
      if (active && image) setSrc(imageDataUrl(image))
    })
    onCleanup(() => { active = false })
  })
  return (
    <Show
      when={src()}
      fallback={
        <div class="nexum-chat-user-attachment" aria-label={chatSurfaceText(props.locale, "attachedFile", { name: props.name })}>
          <span aria-hidden="true">📄</span> {chatSurfaceText(props.locale, "attachedFileLabel", { name: props.name })}
        </div>
      }
    >
      {(url) => (
        <button type="button" class="nexum-chat-user-image" aria-label={`${chatSurfaceText(props.locale, "previewImage")}: ${props.name}`} title={props.name} onClick={() => props.onPreviewImage?.({ src: url(), name: props.name })}>
          <img src={url()} alt={props.name} loading="lazy" />
          <span>{props.name}</span>
        </button>
      )}
    </Show>
  )
}

function ChatItemView(props: { readonly item: ChatItem; readonly sessionID?: ChatSessionID; readonly loadMessageAttachment?: ChatProtocolAdapter["loadMessageAttachment"]; readonly isNew?: boolean; readonly isLiveTail?: boolean; readonly phaseLabel?: string; readonly locale?: string; readonly turnStart?: boolean; readonly turnStats?: { tools: number; failed: number; waiting: number }; readonly transcript?: boolean; readonly subagentActivity?: string; readonly subagentPermissions?: readonly ChatSubagentPermission[]; readonly reasoningStreakCount?: number; readonly reasoningHidden?: boolean; readonly onToggleStreak?: () => void; readonly onSubagentPermission?: (childSessionID: string, requestID: string, decision: "allow_once" | "allow_always" | "deny") => void; readonly onOpenSubagent?: (childSessionID: string) => void; readonly onPreviewImage?: (image: { readonly src: string; readonly name: string }) => void }) {
  /** 过长的用户问题默认限高折叠，点击展开（回答不折）。 */
  const [userExpanded, setUserExpanded] = createSignal(false)
  /** 短内容不折叠：测量气泡实际高度，未超出限高时移除折叠态与按钮。 */
  const [bubbleNeverOverflows, setBubbleNeverOverflows] = createSignal(false)
  let bubbleEl: HTMLDivElement | undefined
  createEffect(() => {
    props.item.content
    const element = bubbleEl
    if (!element) return
    setBubbleNeverOverflows(element.scrollHeight <= element.clientHeight + 1)
  })
  return <Switch>
    <Match when={props.item.kind === "user"}>
      <article class={`nexum-chat-item chat-message user status-${props.item.status}`} classList={{ "is-new": props.isNew }}>
        <div ref={(element) => { bubbleEl = element }} class="nexum-chat-user-bubble" classList={{ "is-clamped": !userExpanded() && !bubbleNeverOverflows(), "is-expanded": userExpanded() }}>
          <For each={splitAttachmentDerived(props.item.content ?? "")}>{(segment) => (
            <Show
              when={segment.derived}
              fallback={<MarkdownView content={segment.text} />}
            >
              <AttachmentDerivedBlock content={segment.text} locale={props.locale} />
            </Show>
          )}</For>
          <Show when={props.item.attachmentViews && props.item.attachmentViews.length > 0}>
            <div class="nexum-chat-user-attachments" classList={{ "is-compact": props.item.attachmentViews!.length > 1 }}>
              <For each={props.item.attachmentViews}>{(attachment) => (
                <Show
                  when={attachment.imageUrl}
                  fallback={
                    <Show
                      when={attachment.messageIndex !== undefined && props.sessionID && props.loadMessageAttachment}
                      fallback={
                        <div class="nexum-chat-user-attachment" aria-label={chatSurfaceText(props.locale, "attachedFile", { name: attachment.name })}>
                          <span aria-hidden="true">📄</span> {chatSurfaceText(props.locale, "attachedFileLabel", { name: attachment.name })}
                        </div>
                      }
                    >
                      <HistoryAttachmentImage sessionID={props.sessionID!} messageIndex={attachment.messageIndex!} attachmentIndex={attachment.attachmentIndex} name={attachment.name} locale={props.locale} load={props.loadMessageAttachment!} onPreviewImage={props.onPreviewImage} />
                    </Show>
                  }
                >
                  {(src) => (
                    <button type="button" class="nexum-chat-user-image" aria-label={`${chatSurfaceText(props.locale, "previewImage")}: ${attachment.name}`} title={attachment.name} onClick={() => props.onPreviewImage?.({ src: src(), name: attachment.name })}>
                      <img src={src()} alt={attachment.name} loading="lazy" />
                      <span>{attachment.name}</span>
                    </button>
                  )}
                </Show>
              )}</For>
            </div>
          </Show>
          <Show when={props.item.attachmentImageUrl}>
            {(src) => (
              <button type="button" class="nexum-chat-user-image" aria-label={`${chatSurfaceText(props.locale, "previewImage")}: ${props.item.attachmentName ?? ""}`} title={props.item.attachmentName} onClick={() => props.onPreviewImage?.({ src: src(), name: props.item.attachmentName ?? "" })}>
                <img src={src()} alt={props.item.attachmentName ?? ""} loading="lazy" />
                <span>{props.item.attachmentName}</span>
              </button>
            )}
          </Show>
          <Show when={!props.item.attachmentViews && !props.item.attachmentImageUrl && props.item.attachmentMessageIndex !== undefined && props.sessionID && props.loadMessageAttachment}>
            <HistoryAttachmentImage sessionID={props.sessionID!} messageIndex={props.item.attachmentMessageIndex!} name={props.item.attachmentName ?? ""} locale={props.locale} load={props.loadMessageAttachment!} onPreviewImage={props.onPreviewImage} />
          </Show>
          <Show when={!props.item.attachmentViews && !props.item.attachmentImageUrl && props.item.attachmentMessageIndex === undefined && props.item.attachmentName}>
            <div class="nexum-chat-user-attachment" aria-label={chatSurfaceText(props.locale, "attachedFile", { name: props.item.attachmentName ?? "" })}>
              <span aria-hidden="true">📄</span> {chatSurfaceText(props.locale, "attachedFileLabel", { name: props.item.attachmentName ?? "" })}
            </div>
          </Show>
          <Show when={props.item.skillIDs?.length}><div class="nexum-chat-chips"><For each={props.item.skillIDs}>{(id) => <span class="nexum-chat-chip">@{id}</span>}</For></div></Show>
          <button type="button" class="nexum-chat-user-bubble-toggle" aria-expanded={userExpanded()} onClick={() => setUserExpanded((current) => !current)}>{chatSurfaceText(props.locale, userExpanded() ? "showLess" : "showMore")}</button>
        </div>
        <div class="nexum-chat-user-meta">
          <span>{props.item.localTime}</span>
          <MessageCopyButton text={props.item.content ?? ""} locale={props.locale} />
        </div>
      </article>
    </Match>
    <Match when={AGENT_TURN_KINDS.has(props.item.kind)}>
      <article
        class={`nexum-chat-item chat-message ${props.item.kind} status-${props.item.status}`}
        classList={{ "is-new": props.isNew, "is-turn-start": props.turnStart !== false }}
        style={props.item.kind === "subagent" && (props.item.subagentDepth ?? 1) > 1 ? { "margin-left": `${((props.item.subagentDepth ?? 1) - 1) * 18}px` } : undefined}
      >
        <Show when={props.turnStart !== false && !props.transcript && (props.turnStats?.tools ?? 0) > 0}>
          <div class="nexum-chat-turn-head">
            <span class="nexum-chat-turn-rule" aria-hidden="true" />
            <span class="nexum-chat-turn-stats" classList={{ "has-failed": (props.turnStats?.failed ?? 0) > 0 }}>
              {chatSurfaceText(props.locale, "turnStats", { tools: props.turnStats?.tools ?? 0, failed: props.turnStats?.failed ?? 0 })}
              <Show when={(props.turnStats?.waiting ?? 0) > 0}>
                <span class="is-waiting">{chatSurfaceText(props.locale, "turnWaiting", { count: props.turnStats?.waiting ?? 0 })}</span>
              </Show>
            </span>
          </div>
        </Show>
        <div class={props.turnStart === false ? "nexum-chat-turn-continuation" : "nexum-chat-turn"}>
          <div class="nexum-chat-turn-main">
            <AgentItemBody item={props.item} locale={props.locale} transcript={props.transcript} isLiveTail={props.isLiveTail} subagentActivity={props.subagentActivity} subagentPermissions={props.subagentPermissions} reasoningStreakCount={props.reasoningStreakCount} reasoningHidden={props.reasoningHidden} onToggleStreak={props.onToggleStreak} onSubagentPermission={props.onSubagentPermission} onOpenSubagent={props.onOpenSubagent} />
          </div>
        </div>
        <Show when={props.item.kind === "assistant" && (props.item.content ?? "").trim().length > 0 && props.item.status !== "streaming" && props.item.status !== "running"}>
          <div class="nexum-chat-item-footer">
            <MessageCopyButton text={props.item.content ?? ""} locale={props.locale} />
          </div>
        </Show>
      </article>
    </Match>
    <Match when={props.item.kind === "status"}>
      <Show
        when={props.item.thinking}
        fallback={<Show
          when={props.item.markdown}
          fallback={<div class="nexum-chat-status-item">{props.item.content || props.item.title}</div>}
        >
          {/* runtime 注入的结算报告（Markdown）按排版渲染，不套分隔条样式 */}
          <MarkdownView class="nexum-chat-settlement nexum-chat-copy" content={props.item.content ?? ""} />
        </Show>}
      >
        <ThinkingStatusView item={props.item} locale={props.locale} phaseLabel={props.phaseLabel} />
      </Show>
    </Match>
  </Switch>
}

/** 回合内单个条目的正文：思考折叠行、执行记录、子代理卡或 Markdown 输出。 */
function AgentItemBody(props: { readonly item: ChatItem; readonly locale?: string; readonly transcript?: boolean; readonly isLiveTail?: boolean; readonly subagentActivity?: string; readonly subagentPermissions?: readonly ChatSubagentPermission[]; readonly reasoningStreakCount?: number; readonly reasoningHidden?: boolean; readonly onToggleStreak?: () => void; readonly onSubagentPermission?: (childSessionID: string, requestID: string, decision: "allow_once" | "allow_always" | "deny") => void; readonly onOpenSubagent?: (childSessionID: string) => void }) {
  /** 已结算的长回答默认限高折叠，点击展开全文。 */
  const [copyExpanded, setCopyExpanded] = createSignal(false)
  /** 短回答不折叠：测量实际高度，未超出限高时移除折叠态与按钮。 */
  const [copyNeverOverflows, setCopyNeverOverflows] = createSignal(false)
  let copyClampEl: HTMLDivElement | undefined
  createEffect(() => {
    const status = props.item.status
    const element = copyClampEl
    if (!element || status === "streaming") return
    setCopyNeverOverflows(element.scrollHeight <= element.clientHeight + 1)
  })
  return <Switch>
    <Match when={props.item.kind === "assistant"}>
      {/* 流式期间边输出边排版：空行分隔的稳定块走缓存 HTML，只有尾块
          纯文本更新；结算后一次性切换为完整 Markdown 排版。 */}
      <Show
        when={props.item.status === "streaming"}
        fallback={props.transcript ? (
          /* 抽屉里的长回答默认限高折叠，点击展开全文；主界面保持完整渲染 */
          <div ref={(element) => { copyClampEl = element }} class="nexum-chat-copy-clamp" classList={{ "is-clamped": !copyExpanded() && !copyNeverOverflows(), "is-expanded": copyExpanded() }}>
            <MarkdownView class="nexum-chat-copy" content={props.item.content ?? ""} />
            <button type="button" class="nexum-chat-copy-clamp-toggle" aria-expanded={copyExpanded()} onClick={() => setCopyExpanded((current) => !current)}>{chatSurfaceText(props.locale, copyExpanded() ? "showLess" : "showMore")}</button>
          </div>
        ) : (
          <MarkdownView class="nexum-chat-copy" content={props.item.content ?? ""} />
        )}
      >
        <LiveMarkdownView class="nexum-chat-copy" content={props.item.content ?? ""} />
        {/* 只有时间线最后一个流式块显示光标：中间过渡块同时闪烁会显得整屏在闪 */}
        <Show when={props.isLiveTail}>
          <span class="nexum-chat-cursor" aria-hidden="true" />
        </Show>
      </Show>
      <Show when={props.item.skillIDs?.length}><div class="nexum-chat-chips"><For each={props.item.skillIDs}>{(id) => <span class="nexum-chat-chip">@{id}</span>}</For></div></Show>
    </Match>
    <Match when={props.item.kind === "reasoning"}>
      <Show when={!props.reasoningHidden} fallback={null}>
        <ReasoningView item={props.item} locale={props.locale} defaultOpen={props.transcript} streakCount={props.reasoningStreakCount} onToggleStreak={props.onToggleStreak} />
      </Show>
    </Match>
    <Match when={props.item.kind === "execution"}>
      <ExecutionRow item={props.item} locale={props.locale} />
    </Match>
    <Match when={props.item.kind === "subagent"}>
      <div class="nexum-chat-subagent-card">
        <button type="button" class="nexum-chat-subagent-receipt" title={chatSurfaceText(props.locale, "subagentOpen")} onClick={() => props.item.subagentID && props.onOpenSubagent?.(props.item.subagentID)}>
          <span class="nexum-chat-exec-glyph" aria-hidden="true">{executionGlyph(props.item.status)}</span>
          <span class="nexum-chat-subagent-receipt-main">
            <strong>{props.item.title}</strong>
            <span>{props.subagentActivity || props.item.content}</span>
          </span>
          <em>{statusLabel(props.item.status, props.locale)}</em>
          <Show when={props.item.elapsedMs !== undefined}>
            <small>{formatElapsed(props.item.elapsedMs ?? 0)}</small>
          </Show>
        </button>
        <Show when={props.subagentPermissions && props.subagentPermissions.length > 0}>
          <div class="nexum-chat-subagent-inline-perms" aria-live="assertive">
            <For each={props.subagentPermissions}>{(permission) => (
              <div class="nexum-chat-subagent-inline-perm">
                <span title={`${permission.action} · ${permission.resource}`}>{permission.action} · {permission.resource}</span>
                <div>
                  <button type="button" class="nexum-chat-button" disabled={!props.onSubagentPermission} onClick={() => props.item.subagentID && props.onSubagentPermission?.(props.item.subagentID ?? "", permission.id, "allow_once")}>{chatSurfaceText(props.locale, "subagentAllowOnce")}</button>
                  <button type="button" class="nexum-chat-button" disabled={!props.onSubagentPermission} onClick={() => props.item.subagentID && props.onSubagentPermission?.(props.item.subagentID ?? "", permission.id, "allow_always")}>{chatSurfaceText(props.locale, "subagentAllowAlways")}</button>
                  <button type="button" class="nexum-chat-button is-danger" disabled={!props.onSubagentPermission} onClick={() => props.item.subagentID && props.onSubagentPermission?.(props.item.subagentID ?? "", permission.id, "deny")}>{chatSurfaceText(props.locale, "subagentDeny")}</button>
                </div>
              </div>
            )}</For>
          </div>
        </Show>
      </div>
    </Match>
  </Switch>
}

/** 执行行：整行可点击展开/收起输出详情（有 detail 时）。 */
function ExecutionRow(props: { readonly item: ChatItem; readonly locale?: string }) {
  const [open, setOpen] = createSignal(false)
  const toggle = () => {
    if (props.item.detail) setOpen((current) => !current)
  }
  return (
    <div
      class="nexum-chat-execution act-row"
      classList={{ "is-model-process": props.item.eventType === "model.attempt" || props.item.eventType === "model.retry", "is-open": open(), "is-clickable": Boolean(props.item.detail) }}
      role={props.item.detail ? "button" : undefined}
      tabindex={props.item.detail ? 0 : undefined}
      aria-expanded={props.item.detail ? open() : undefined}
      onClick={toggle}
      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle() } }}
    >
      <span class="nexum-chat-exec-glyph" aria-hidden="true">{executionGlyph(props.item.status)}</span>
      <strong>{props.item.title}</strong>
      <span>{props.item.content}</span>
      <em>{statusLabel(props.item.status, props.locale)}</em>
      <Show when={props.item.detail}>
        <span class="nexum-chat-execution-chev" title={chatSurfaceText(props.locale, "viewDetails")} aria-hidden="true">▸</span>
      </Show>
      <Show when={props.item.detail && open()}>
        <pre onClick={(event) => event.stopPropagation()}>{props.item.detail}</pre>
      </Show>
    </div>
  )
}

type SubagentEventType = "subagent.started" | "subagent.completed" | "subagent.failed" | "subagent.cancelled" | "subagent.inactive" | "subagent.heartbeat" | "subagent.progress" | "subagent.fallback.started" | "subagent.close.requested" | "subagent.closed"

const AGENT_TURN_KINDS: ReadonlySet<ChatItemKind> = new Set(["reasoning", "execution", "assistant", "subagent"])

/** 标记每个 Agent 回合的第一个条目：回合头（头像与名称）只挂在它上面，后续条目缩进跟随。 */
export function turnStartIDs(items: readonly ChatItem[]): ReadonlySet<string> {
  const starts = new Set<string>()
  let previous: ChatItem | undefined
  for (const item of items) {
    const agentSide = AGENT_TURN_KINDS.has(item.kind)
    const sameTurn = agentSide
      && previous !== undefined
      && AGENT_TURN_KINDS.has(previous.kind)
      && item.runID !== undefined
      && item.runID === previous.runID
    if (agentSide && !sameTurn) starts.add(item.id)
    previous = item
  }
  return starts
}

/** 子代理面板只消费 parent summary event，不把 child transcript 混入父聊天流。 */
export function projectSubagentEvent(items: readonly ChatSubagentCatalogItem[], event: NexumEvent): ChatSubagentCatalogItem[] {
  if (!isSubagentEvent(event)) return [...items]
  const data = eventDataOf(event.data)
  const childSessionID = stringValue(data.childSessionID)
  const parentSessionID = stringValue(data.parentSessionID)
  const name = stringValue(data.name)
  const mode = subagentMode(data.mode)
  if (!childSessionID) return [...items]
  if (event.type === "subagent.closed") {
    const existing = items.find((item) => item.childSessionID === childSessionID)
    if (!existing || existing.mode === "one_shot") return items.filter((item) => item.childSessionID !== childSessionID)
    return [...items]
  }
  if (!parentSessionID || !name || !mode) return [...items]
  const existing = items.find((item) => item.childSessionID === childSessionID)
  const status = subagentStatusFromEvent(event.type, existing?.status ?? "running")
  const activityState = subagentActivityState(data.activityState)
  const next: ChatSubagentCatalogItem = {
    ...(existing ?? {}),
    parentSessionID,
    childSessionID,
    name,
    ...(stringValue(data.taskPreview) ? { taskPreview: stringValue(data.taskPreview) } : {}),
    mode,
    status,
    depth: numberValue(data.depth, existing?.depth ?? 1),
    createdAt: existing?.createdAt ?? event.occurredAt,
    updatedAt: event.occurredAt,
    ...(stringValue(data.executionID) ? { lastExecutionID: stringValue(data.executionID) } : {}),
    ...(stringValue(data.runID) ? { lastRunID: stringValue(data.runID) } : {}),
    ...(stringValue(data.failureCode) ? { failureCode: stringValue(data.failureCode) } : {}),
    ...(activityState ? { activityState } : {}),
    ...(typeof data.executionEpoch === "number" ? { executionEpoch: data.executionEpoch } : {}),
    ...(typeof data.attempt === "number" ? { attempt: data.attempt } : {}),
    ...(typeof data.missedAttempts === "number" ? { missedAttempts: data.missedAttempts } : {}),
    ...(stringValue(data.lastEventAt) ? { lastEventAt: stringValue(data.lastEventAt) } : {}),
    ...(stringValue(data.closedAt) ? { closedAt: stringValue(data.closedAt) } : {}),
    ...(typeof data.elapsedMs === "number" ? { elapsedMs: data.elapsedMs } : {}),
  }
  if (!existing) return [...items, next]
  return items.map((item) => item.childSessionID === childSessionID ? next : item)
}

/** 合并目录刷新与实时事件，保留时间更新较新的状态。 */
export function mergeSubagentCatalog(
  current: readonly ChatSubagentCatalogItem[],
  incoming: readonly ChatSubagentCatalogItem[],
): ChatSubagentCatalogItem[] {
  const currentByID = new Map(current.map((item) => [item.childSessionID, item]))
  return incoming.map((item) => {
    const previous = currentByID.get(item.childSessionID)
    if (!previous) return item
    return Date.parse(previous.updatedAt) > Date.parse(item.updatedAt) ? previous : item
  })
}

/** 活动目录只保留运行中的 child 和允许继续交互的 continuable child。 */
export function retainVisibleSubagents(items: readonly ChatSubagentCatalogItem[]): ChatSubagentCatalogItem[] {
  return items.filter((item) => item.status === "starting" || item.status === "running" || (item.mode === "continuable" && (item.status === "completed" || item.status === "failed")))
}

function isSubagentEvent(event: NexumEvent): event is NexumEvent<SubagentEventType> {
  return event.type === "subagent.started" || event.type === "subagent.completed" || event.type === "subagent.failed" || event.type === "subagent.cancelled" || event.type === "subagent.inactive" || event.type === "subagent.heartbeat" || event.type === "subagent.progress" || event.type === "subagent.fallback.started" || event.type === "subagent.close.requested" || event.type === "subagent.closed"
}

function isSubagentResultReadyEvent(event: NexumEvent): event is NexumEvent<"subagent.result.ready"> {
  return event.type === "subagent.result.ready"
}

function subagentStatusFromEvent(type: SubagentEventType, fallback: ChatSubagentCatalogItem["status"] = "running"): ChatSubagentCatalogItem["status"] {
  if (type === "subagent.started") return "running"
  if (type === "subagent.completed") return "completed"
  if (type === "subagent.failed") return "failed"
  if (type === "subagent.cancelled") return "cancelled"
  if (type === "subagent.inactive") return "inactive"
  return fallback
}

/** 消息流内联 receipt 复用 ChatStatus 词表：inactive 视为已停止。 */
function subagentReceiptStatus(type: SubagentEventType, fallback: ChatStatus = "running"): ChatStatus {
  if (type === "subagent.completed") return "completed"
  if (type === "subagent.failed") return "failed"
  if (type === "subagent.cancelled" || type === "subagent.inactive") return "cancelled"
  return type === "subagent.started" || type === "subagent.fallback.started" ? "running" : fallback
}

function subagentResultReceiptStatus(status: string, fallback: ChatStatus = "running"): ChatStatus {
  if (status === "completed") return "completed"
  if (status === "failed") return "failed"
  if (status === "cancelled" || status === "inactive") return "cancelled"
  return fallback
}

function childActivityFromEvent(type: string, data: Record<string, unknown>, locale?: string): string | undefined {
  if (type === "permission.requested") return chatSurfaceText(locale, "subagentWaitingPermission")
  if (type === "assistant.text") return compactSummary(stringValue(data.content)) || chatSurfaceText(locale, "outputLive")
  if (type === "assistant.reasoning" || type === "assistant.thinking") return chatSurfaceText(locale, "thinkingLive", { count: 0 })
  if (type === "tool.request") return `${chatSurfaceText(locale, "toolCall")} · ${stringValue(data.toolName) || stringValue(data.action) || "…"}`
  if (type === "tool.result") return data.ok === false ? chatSurfaceText(locale, "toolFailed") : chatSurfaceText(locale, "toolCompleted")
  if (type === "run.retry" || type === "model.retry") return chatSurfaceText(locale, "retrying")
  if (type === "run.settled") return stringValue(data.result) || chatSurfaceText(locale, "completed")
  return undefined
}

function childActivityStateFromEvent(type: string): ChatSubagentCatalogItem["activityState"] | undefined {
  if (type === "permission.requested") return "waiting_permission"
  if (type === "permission.resolved" || type === "assistant.text" || type === "assistant.reasoning" || type === "assistant.thinking" || type === "tool.request" || type === "tool.result" || type === "model.attempt" || type === "model.retry" || type === "run.retry") return "active"
  return undefined
}

/** 子代理实时消息尾巴中的一条压缩条目。 */
export type ChatSubagentActivityEntry = {
  readonly id: string
  readonly kind: "model" | "think" | "tool" | "ok" | "fail" | "text"
  readonly title: string
  readonly body?: string
  readonly time: string
}

const SUBAGENT_ACTIVITY_LIMIT = 20

/** 把 child 观察流事件压缩成实时消息条目；不关心的类型返回 undefined。 */
export function projectSubagentActivityEntry(event: NexumEvent, locale = "zh-CN"): ChatSubagentActivityEntry | undefined {
  const data = eventDataOf(event.data)
  const value = (key: string) => stringValue(data[key])
  const time = formatLocalTime(event.occurredAt)
  const id = `${event.sessionID}:${event.sequence}`
  if (event.type === "model.attempt") return { id, kind: "model", title: chatSurfaceText(locale, "modelAttempt"), body: chatSurfaceText(locale, "modelCall", { value: String(numberValue(data.attempt, 1)) }), time }
  if (event.type === "model.retry") return { id, kind: "model", title: chatSurfaceText(locale, "modelRetry"), body: chatSurfaceText(locale, "retryAfter", { value: String(numberValue(data.delayMs, 0)) }), time }
  if (event.type === "assistant.thinking" || event.type === "assistant.reasoning") return { id, kind: "think", title: chatSurfaceText(locale, "agentThinking"), time }
  if (event.type === "tool.request") return { id, kind: "tool", title: `${chatSurfaceText(locale, "toolCall")} · ${value("toolName") || value("action") || "…"}`, time }
  if (event.type === "tool.result") {
    const body = compactSummary(value("output"))
    return { id, kind: data.ok === false ? "fail" : "ok", title: `${chatSurfaceText(locale, "toolResult")} · ${value("toolName") || value("action") || "…"}`, ...(body ? { body } : {}), time }
  }
  if (event.type === "permission.requested") {
    const resource = value("resource") || value("action")
    return { id, kind: "tool", title: chatSurfaceText(locale, "permissionRequest"), ...(resource ? { body: resource } : {}), time }
  }
  if (event.type === "assistant.text") {
    const body = compactSummary(value("content"))
    return body ? { id, kind: "text", title: chatSurfaceText(locale, "outputLive"), body, time } : undefined
  }
  return undefined
}

/** 追加实时消息条目：按 id 去重、连续的思考/输出条目合并、每个 child 只保留最近 20 条。 */
export function appendSubagentActivityLog(
  log: Readonly<Record<string, readonly ChatSubagentActivityEntry[]>>,
  childSessionID: string,
  entry: ChatSubagentActivityEntry,
): Record<string, readonly ChatSubagentActivityEntry[]> {
  const current = log[childSessionID] ?? []
  if (current.some((item) => item.id === entry.id)) return { ...log }
  const last = current.at(-1)
  if (last?.kind === "think" && entry.kind === "think") return { ...log }
  if (last?.kind === "text" && entry.kind === "text") {
    const merged: ChatSubagentActivityEntry = { ...last, body: compactSummary(`${last.body ?? ""} ${entry.body ?? ""}`), time: entry.time }
    return { ...log, [childSessionID]: [...current.slice(0, -1), merged] }
  }
  return { ...log, [childSessionID]: [...current, entry].slice(-SUBAGENT_ACTIVITY_LIMIT) }
}

function subagentResultStatus(status: ChatSubagentResult["status"], locale?: string): string {
  if (status === "completed") return chatSurfaceText(locale, "completed")
  if (status === "failed") return chatSurfaceText(locale, "failed")
  return status === "cancelled" ? chatSurfaceText(locale, "cancelled") : chatSurfaceText(locale, "idle")
}

function subagentMode(value: unknown): ChatSubagentCatalogItem["mode"] | undefined {
  return value === "continuable" || value === "one_shot" ? value : undefined
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

function subagentActivityState(value: unknown): ChatSubagentCatalogItem["activityState"] | undefined {
  return value === "queued" || value === "active" || value === "waiting_permission" || value === "waiting_response" || value === "fallback" || value === "closed" ? value : undefined
}

function subagentNotice(type: SubagentEventType, locale?: string): string {
  const key: Record<SubagentEventType, ChatSurfaceCopyKey> = {
    "subagent.started": "subagentStarted",
    "subagent.completed": "subagentCompleted",
    "subagent.failed": "subagentFailed",
    "subagent.cancelled": "subagentCancelled",
    "subagent.inactive": "subagentInactive",
    "subagent.heartbeat": "subagentStarted",
    "subagent.progress": "subagentStarted",
    "subagent.fallback.started": "subagentFallback",
    "subagent.close.requested": "subagentClosed",
    "subagent.closed": "subagentClosed",
  }
  return chatSurfaceText(locale, key[type])
}

function SubagentPanel(props: {
  readonly items: readonly ChatSubagentCatalogItem[]
  readonly activity: Readonly<Record<string, string>>
  readonly results: Readonly<Record<string, ChatSubagentResult>>
  readonly permissions: Readonly<Record<string, readonly ChatSubagentPermission[]>>
  readonly activityLog: Readonly<Record<string, readonly ChatSubagentActivityEntry[]>>
  readonly liveTarget: string
  readonly locale: string
  readonly prompt: string
  readonly promptTarget: string
  readonly busy: string
  readonly error: string
  readonly onPromptChange: (value: string) => void
  readonly onPromptTargetChange: (value: string) => void
  readonly onOpen: (childSessionID: string) => void | Promise<void>
  readonly onToggleLive: (childSessionID: string) => void
  readonly onPrompt: (childSessionID: string) => void | Promise<void>
  readonly onPermission: (childSessionID: string, requestID: string, decision: "allow_once" | "allow_always" | "deny") => void | Promise<void>
}) {
  const [collapsed, setCollapsed] = createSignal(false)
  const waitingCount = () => props.items.reduce((count, item) => count + (props.permissions[item.childSessionID]?.length ?? 0), 0)
  return (
    <Show when={props.items.length > 0}>
      <section class="nexum-chat-subagents" classList={{ "is-collapsed": collapsed() }} data-testid="subagent-panel" aria-label={chatSurfaceText(props.locale, "subagents") }>
        <div class="nexum-chat-subagents-heading">
          <button type="button" class="nexum-chat-subagents-toggle" aria-expanded={!collapsed()} onClick={() => setCollapsed((current) => !current)}>
            <strong>{chatSurfaceText(props.locale, "subagents")}</strong>
            <span>{props.items.length}</span>
            <Show when={waitingCount() > 0}>
              <span class="nexum-chat-subagents-waiting">✚ {waitingCount()}</span>
            </Show>
            <span class="nexum-chat-subagents-chevron" aria-hidden="true">{collapsed() ? "▸" : "▾"}</span>
          </button>
        </div>
        <Show when={!collapsed()}>
        <div class="nexum-chat-subagents-list">
          <For each={props.items}>{(item) => {
            const isBusy = () => props.busy.endsWith(`:${item.childSessionID}`)
            const waitingPermission = () => (props.permissions[item.childSessionID] ?? []).length > 0
            const canPrompt = () => item.mode === "continuable" && (item.status === "completed" || item.status === "failed")
            return (
              <article class={`nexum-chat-subagent status-${item.status}`} data-child-session-id={item.childSessionID} style={item.depth > 1 ? { "margin-left": `${(item.depth - 1) * 18}px` } : undefined}>
                <div class="nexum-chat-subagent-main">
                  <button type="button" class="nexum-chat-subagent-open" data-subagent-live aria-expanded={props.liveTarget === item.childSessionID} onClick={() => props.onToggleLive(item.childSessionID)}>
                    <strong>{item.label || item.name}</strong>
                    <span>{props.results[item.childSessionID]?.summary ? item.taskPreview || item.name : props.activity[item.childSessionID] || item.taskPreview || item.name}</span>
                  </button>
                  <span class="nexum-chat-subagent-status">{waitingPermission() ? chatSurfaceText(props.locale, "subagentWaitingPermission") : subagentDisplayLabel(item, props.locale)}</span>
                  <Show when={item.elapsedMs !== undefined}>
                    <small>{chatSurfaceText(props.locale, "subagentElapsed", { value: formatElapsed(item.elapsedMs ?? 0) })}</small>
                  </Show>
                  <span class="nexum-chat-subagent-chevron" aria-hidden="true">{props.liveTarget === item.childSessionID ? "▲" : "▼"}</span>
                </div>
                <Show when={props.results[item.childSessionID]?.summary}>
                  <p class="nexum-chat-subagent-result">{props.results[item.childSessionID]?.summary}</p>
                </Show>
                <Show when={(props.permissions[item.childSessionID] ?? []).length > 0}>
                  <div class="nexum-chat-subagent-permission" role="alert">
                    <strong>{chatSurfaceText(props.locale, "subagentWaitingPermission")}</strong>
                    <For each={props.permissions[item.childSessionID] ?? []}>{(permission) => (
                      <div class="nexum-chat-subagent-permission-request">
                        <span title={`${permission.action} · ${permission.resource}`}>{permission.action} · {permission.resource}</span>
                        <Show when={permission.reason}><small>{permission.reason}</small></Show>
                        <div class="nexum-chat-subagent-permission-actions">
                          <button type="button" class="nexum-chat-button" disabled={Boolean(props.busy)} onClick={() => void props.onPermission(item.childSessionID, permission.id, "allow_once")}>{chatSurfaceText(props.locale, "subagentAllowOnce")}</button>
                          <button type="button" class="nexum-chat-button" disabled={Boolean(props.busy)} onClick={() => void props.onPermission(item.childSessionID, permission.id, "allow_always")}>{chatSurfaceText(props.locale, "subagentAllowAlways")}</button>
                          <button type="button" class="nexum-chat-button is-danger" disabled={Boolean(props.busy)} onClick={() => void props.onPermission(item.childSessionID, permission.id, "deny")}>{chatSurfaceText(props.locale, "subagentDeny")}</button>
                        </div>
                      </div>
                    )}</For>
                  </div>
                </Show>
                <Show when={props.liveTarget === item.childSessionID}>
                  <span class="nexum-chat-subagent-selected-hint" data-subagent-live>{chatSurfaceText(props.locale, "subagentOpenFull")}</span>
                </Show>
                <div class="nexum-chat-subagent-actions">
                  <Show when={canPrompt()}>
                    <button type="button" class="nexum-chat-button" disabled={Boolean(props.busy)} onClick={() => props.onPromptTargetChange(props.promptTarget === item.childSessionID ? "" : item.childSessionID)}>{chatSurfaceText(props.locale, "subagentPrompt")}</button>
                  </Show>
                </div>
                <Show when={props.promptTarget === item.childSessionID}>
                  <div class="nexum-chat-subagent-followup">
                    <textarea value={props.prompt} onInput={(event) => props.onPromptChange(event.currentTarget.value)} placeholder={chatSurfaceText(props.locale, "subagentPromptPlaceholder")} aria-label={chatSurfaceText(props.locale, "subagentPromptPlaceholder")} />
                    <button type="button" class="nexum-chat-primary" disabled={!props.prompt.trim() || Boolean(props.busy)} onClick={() => void props.onPrompt(item.childSessionID)}>{isBusy() ? chatSurfaceText(props.locale, "processing") : chatSurfaceText(props.locale, "subagentSendPrompt")}</button>
                  </div>
                </Show>
              </article>
            )
          }}</For>
        </div>
        <Show when={props.error}><p class="nexum-chat-subagent-error" role="alert">{props.error}</p></Show>
        </Show>
      </section>
    </Show>
  )
}

/** 宽屏右侧的子代理列表；窄屏由顶部 SubagentPanel 接管（CSS container query 切换）。 */
function SubagentRail(props: {
  readonly items: readonly ChatSubagentCatalogItem[]
  readonly activity: Readonly<Record<string, string>>
  readonly results: Readonly<Record<string, ChatSubagentResult>>
  readonly permissions: Readonly<Record<string, readonly ChatSubagentPermission[]>>
  readonly locale: string
  readonly liveTarget: string
  readonly onToggleLive: (childSessionID: string) => void
}) {
  return (
    <Show when={props.items.length > 0}>
      <aside class="nexum-chat-subagent-rail" data-testid="subagent-rail" aria-label={chatSurfaceText(props.locale, "subagents")}>
        <div class="nexum-chat-subagent-rail-heading">
          <strong>{chatSurfaceText(props.locale, "subagents")}</strong>
          <span class="nexum-chat-subagent-rail-count">{chatSurfaceText(props.locale, "subagentRunningCount", { count: props.items.filter((item) => item.status === "starting" || item.status === "running").length })}</span>
        </div>
        <div class="nexum-chat-subagent-rail-list">
          <For each={props.items}>{(item) => (
            <button
              type="button"
              class={`nexum-chat-subagent-rail-item status-${item.status}`}
              classList={{ "is-active": props.liveTarget === item.childSessionID }}
              data-child-session-id={item.childSessionID}
              data-subagent-live
              onClick={() => props.onToggleLive(item.childSessionID)}
            >
              <span
                class={`nexum-chat-subagent-rail-glyph${item.status === "starting" || item.status === "running" ? " is-spinner" : ""}`}
                aria-hidden="true"
              >
                {item.status === "starting" || item.status === "running" ? "" : railGlyph(item.status)}
              </span>
              <span class="nexum-chat-subagent-rail-info">
                <strong>{item.label || item.name}</strong>
                <span>{props.results[item.childSessionID]?.summary ? item.taskPreview || item.name : props.activity[item.childSessionID] || item.taskPreview || item.name}</span>
              </span>
              <span class="nexum-chat-subagent-rail-meta">{item.elapsedMs !== undefined && item.status !== "running" && item.status !== "starting" ? formatElapsed(item.elapsedMs) : subagentDisplayLabel(item, props.locale, props.permissions[item.childSessionID])}</span>
              <Show when={props.permissions[item.childSessionID]?.length}>
                <span class="nexum-chat-subagent-rail-perm">✚ {chatSurfaceText(props.locale, "subagentWaitingPermission")}</span>
              </Show>
            </button>
          )}</For>
        </div>
        <div class="nexum-chat-subagent-rail-footnote">{chatSurfaceText(props.locale, "subagentRailHint")}</div>
      </aside>
    </Show>
  )
}

/** 子代理栏状态字符：starting 视为运行中（转圈），inactive 视为已停止。 */
function railGlyph(status: ChatSubagentCatalogItem["status"]): string {
  if (status === "starting" || status === "running") return "◐"
  if (status === "failed") return "✗"
  if (status === "cancelled" || status === "inactive") return "✕"
  return "✓"
}

/** 选中子代理后的只读 transcript modal：先展示最近 10 条，再继续追加实时事件。 */
const DRAWER_THINKING_TAIL: ChatItem = { id: "drawer-thinking-tail", kind: "status", status: "streaming", title: "Thinking", content: "Thinking", localTime: "" }

function SubagentTranscriptModal(props: {
  readonly item: ChatSubagentCatalogItem | undefined
  readonly items: readonly ChatItem[]
  readonly result: ChatSubagentResult | undefined
  readonly loading: boolean
  readonly error: string
  readonly permissionError: string
  readonly locale: string
  readonly permissions: readonly ChatSubagentPermission[]
  readonly busy: string
  readonly onClose: () => void
  readonly onPermission: (childSessionID: string, requestID: string, decision: "allow_once" | "allow_always" | "deny") => void
}) {
  let body: HTMLDivElement | undefined
  const [following, setFollowing] = createSignal(true)
  const [unread, setUnread] = createSignal(0)
  const turns = createMemo(
    (previous: ReadonlySet<string>) => reuseStringSet(previous, turnStartIDs(props.items)),
    new Set<string>(),
  )
  // 行身份按条目 id 固定：推理流式更新只经行内信号下发，不重挂载 DOM，
  // 避免推理折叠的 grid-rows 过渡反复重播造成页面抖动。
  const drawerRowMap = new Map<string, { readonly id: string; readonly item: Accessor<ChatItem>; readonly set: (item: ChatItem) => void }>()
  const drawerRows = createMemo(() => props.items.map((item) => {
    const existing = drawerRowMap.get(item.id)
    if (existing) return existing
    const [get, set] = createSignal(item)
    const row = { id: item.id, item: get, set }
    drawerRowMap.set(item.id, row)
    return row
  }))
  createRenderEffect(() => {
    const items = props.items
    const seen = new Set<string>()
    for (const item of items) {
      seen.add(item.id)
      drawerRowMap.get(item.id)?.set(item)
    }
    for (const id of [...drawerRowMap.keys()]) {
      if (!seen.has(id)) drawerRowMap.delete(id)
    }
  })
  // 头部实时统计与回合序号：长跑 child 的扫描锚点；计数与回合集合未变时复用旧对象。
  const drawerStats = createMemo((previous: { tools: number; failed: number; runNumbers: Map<string, number> } | undefined) => {
    let tools = 0
    let failed = 0
    const runNumbers = new Map<string, number>()
    for (const item of props.items) {
      if (item.kind === "execution" && item.eventType !== "permission.requested") {
        tools += 1
        if (item.status === "failed") failed += 1
      }
      const runID = item.runID
      if (runID && !runNumbers.has(runID)) runNumbers.set(runID, runNumbers.size + 1)
    }
    if (previous && previous.tools === tools && previous.failed === failed && previous.runNumbers.size === runNumbers.size && [...runNumbers.keys()].every((id) => previous.runNumbers.has(id))) return previous
    return { tools, failed, runNumbers }
  }, undefined)
  const receipt = createMemo(() => {
    const item = props.item
    if (!item || (item.status !== "completed" && item.status !== "failed" && item.status !== "cancelled" && item.status !== "inactive")) return undefined
    const summary = props.result?.summary
    if (!summary) return undefined
    return { failed: item.status === "failed", summary }
  })
  const tailItem = createMemo(() => liveTailFromItems(props.items))
  let programmaticScroll = false
  let userScrollIntentAt = 0
  const tailScrollBatch = createFrameBatch(() => {
    if (!following() || !body) return
    scrollToTail()
  })
  function scrollToTail() {
    if (!body) return
    setBodyScrollTop(body.scrollHeight)
    // content-visibility 的估算高度会在底部条目物化后修正 scrollHeight，下一帧再对齐一次。
    requestAnimationFrame(() => {
      if (following() && body) setBodyScrollTop(body.scrollHeight)
    })
  }
  function setBodyScrollTop(value: number) {
    if (!body) return
    if (body.scrollHeight - body.scrollTop - body.clientHeight < 2) return
    programmaticScroll = true
    body.scrollTop = value
    requestAnimationFrame(() => { programmaticScroll = false })
  }
  createEffect(() => {
    if (!following()) {
      tailScrollBatch.clear()
      return
    }
    props.items
    tailScrollBatch.push(undefined)
  })
  const markUserScrollIntent = () => { userScrollIntentAt = Date.now() }
  function observeDrawerContent(element: HTMLDivElement) {
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => {
      if (following()) tailScrollBatch.push(undefined)
    })
    observer.observe(element)
    onCleanup(() => observer.disconnect())
  }
  // 打开抽屉时若 child 已在思考/执行（开始事件早于打开时刻，回放不含运行态条目），
  // 用稳定的合成条目补一条 Thinking 尾行，避免尾部空白；
  // 流里已有任何活动态条目（含 reasoning 流式）时不补，避免与自身实时视图重复。
  const genericTail = createMemo(() => {
    if (tailItem() || hasActiveChatItem(props.items) || !props.item) return undefined
    if (props.item.status !== "running" && props.item.status !== "starting") return undefined
    return DRAWER_THINKING_TAIL
  })
  const showTail = createMemo(() => shouldShowTailIndicator(props.items, tailItem() ?? genericTail()))
  let lastActivityMarker: string | undefined
  createEffect(() => {
    const marker = chatActivityMarker(props.items.at(-1))
    if (!body) return
    if (following()) {
      lastActivityMarker = marker
      setUnread(0)
      return
    }
    // 思考心跳不增加未读数，只有真实的新条目或内容进展才提示。
    if (marker === lastActivityMarker) return
    lastActivityMarker = marker
    setUnread((current) => current + 1)
  })
  const handleScroll = (event: Event) => {
    const target = event.currentTarget
    if (!(target instanceof HTMLElement)) return
    if (programmaticScroll) {
      programmaticScroll = false
      return
    }
    // 无用户滚动意图的 scroll 事件来自 scroll anchoring 或 content-visibility 物化，不改变跟随状态。
    if (Date.now() - userScrollIntentAt > 600) return
    const atBottom = target.scrollHeight - target.scrollTop - target.clientHeight < 96
    setFollowing(atBottom)
    if (atBottom) setUnread(0)
  }
  return (
    <Show when={props.item}>
      {(item) => (
        <div class="nexum-chat-subagent-transcript-modal" role="presentation" data-subagent-live>
          <section class="nexum-chat-subagent-transcript-drawer nexum-chat-subagent-transcript-readonly" role="dialog" aria-modal="true" aria-label={item().label || item().name} data-subagent-live>
            <header class="nexum-chat-subagent-transcript-header">
              <div>
                <h2>{item().label || item().name}</h2>
                <span class={`nexum-chat-subagent-transcript-status status-${item().status}`}><i aria-hidden="true" />{subagentDisplayLabel(item(), props.locale, props.permissions)}<Show when={item().elapsedMs !== undefined}> · {formatElapsed(item().elapsedMs ?? 0)}</Show><Show when={drawerStats().tools > 0}> · {chatSurfaceText(props.locale, "turnStats", { tools: drawerStats().tools, failed: drawerStats().failed })}</Show></span>
              </div>
              <button type="button" class="nexum-chat-subagent-transcript-close" aria-label={chatSurfaceText(props.locale, "close")} onClick={props.onClose}>✕</button>
            </header>
            <Show when={receipt()}>
              {(receiptItem) => <div class="nexum-chat-subagent-transcript-receipt" classList={{ "is-failed": receiptItem().failed }} role="status">
                {/* 结算摘要即子代理最终报告（Markdown），按排版渲染而不是纯文本铺原始标记 */}
                <MarkdownView class="nexum-chat-copy" content={receiptItem().summary} />
              </div>}
            </Show>
            <div
              class="nexum-chat-subagent-transcript-body"
              ref={(element) => { body = element }}
              onScroll={handleScroll}
              onWheel={(event) => { if (shouldBreakFollowOnWheel(event.deltaY)) markUserScrollIntent() }}
              onTouchMove={markUserScrollIntent}
              onKeyDown={(event) => { if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) markUserScrollIntent() }}
            >
              <div ref={observeDrawerContent}>
              <Show when={!props.loading} fallback={<p class="nexum-chat-subagent-transcript-state">{chatSurfaceText(props.locale, "loadingChat")}</p>}>
                <Show when={!props.error} fallback={<p class="nexum-chat-subagent-transcript-state" role="alert">{props.error}</p>}>
                  <Show when={props.items.length > 0} fallback={<p class="nexum-chat-subagent-transcript-state">{chatSurfaceText(props.locale, "subagentLiveEmpty")}</p>}>
                    <For each={drawerRows()}>{(row, index) => {
                      const entry = row.item()
                      const isLiveTail = () => {
                        const items = props.items
                        const last = items.at(-1)
                        return last !== undefined && last.id === entry.id && last.kind === "assistant" && last.status === "streaming"
                      }
                      return <>
                        <Show when={index() > 0 && entry.runID !== undefined && entry.runID !== props.items[index() - 1]?.runID}>
                          <div class="nexum-chat-subagent-run-sep" aria-hidden="true">
                            <span class="nexum-chat-subagent-run-sep-rule" />
                            <span class="nexum-chat-subagent-run-sep-label">run {drawerStats().runNumbers.get(entry.runID ?? "") ?? index() + 1}</span>
                            <span class="nexum-chat-subagent-run-sep-rule" />
                          </div>
                        </Show>
                        <div class={`nexum-chat-subagent-transcript-entry status-${entry.status} ${entry.kind === "user" ? "is-user" : "is-agent"}`}>
                          <ChatItemView item={entry} locale={props.locale} turnStart={turns().has(entry.id)} isLiveTail={isLiveTail()} transcript />
                        </div>
                      </>
                    }}</For>
                    <Show when={showTail()}>
                      <LiveTailIndicator item={tailItem() ?? genericTail()} locale={props.locale} />
                    </Show>
                  </Show>
                </Show>
              </Show>
              </div>
            </div>
            <Show when={unread() > 0}>
              <button type="button" class="nexum-chat-subagent-transcript-new" onClick={() => { setFollowing(true); setUnread(0); scrollToTail() }}>{chatSurfaceText(props.locale, "subagentNewActivity", { count: unread() })} ↓</button>
            </Show>
            <Show when={props.permissionError}>
              <p class="nexum-chat-subagent-transcript-permission-error" role="alert">{props.permissionError}</p>
            </Show>
            <Show when={props.permissions.length > 0}>
              <section class="nexum-chat-subagent-transcript-permissions" aria-live="assertive">
                <For each={props.permissions}>{(permission) => (
                  <div class="nexum-chat-subagent-transcript-permission">
                    <span title={`${permission.action} · ${permission.resource}`}>{permission.action} · {permission.resource}</span>
                    <div>
                      <button type="button" class="nexum-chat-button" disabled={Boolean(props.busy)} onClick={() => props.onPermission(item().childSessionID, permission.id, "allow_once")}>{chatSurfaceText(props.locale, "subagentAllowOnce")}</button>
                      <button type="button" class="nexum-chat-button" disabled={Boolean(props.busy)} onClick={() => props.onPermission(item().childSessionID, permission.id, "allow_always")}>{chatSurfaceText(props.locale, "subagentAllowAlways")}</button>
                      <button type="button" class="nexum-chat-button is-danger" disabled={Boolean(props.busy)} onClick={() => props.onPermission(item().childSessionID, permission.id, "deny")}>{chatSurfaceText(props.locale, "subagentDeny")}</button>
                    </div>
                  </div>
                )}</For>
              </section>
            </Show>
          </section>
        </div>
      )}
    </Show>
  )
}

function subagentStatusLabel(status: ChatSubagentCatalogItem["status"], locale?: string): string {
  const key: Record<ChatSubagentCatalogItem["status"], ChatSurfaceCopyKey> = {
    starting: "subagentStarting",
    running: "executing",
    completed: "completed",
    failed: "failed",
    cancelled: "cancelled",
    inactive: "subagentInactive",
  }
  return chatSurfaceText(locale, key[status])
}

function subagentDisplayLabel(item: ChatSubagentCatalogItem, locale?: string, permissions: readonly ChatSubagentPermission[] = []): string {
  if (permissions.length > 0) return chatSurfaceText(locale, "subagentWaitingPermission")
  if (item.activityState === "queued") return chatSurfaceText(locale, "subagentQueued")
  if (item.activityState === "waiting_permission") return chatSurfaceText(locale, "subagentWaitingPermission")
  if (item.activityState === "waiting_response") return chatSurfaceText(locale, "subagentWaitingResponse", { missed: item.missedAttempts ?? 0 })
  if (item.activityState === "fallback") return chatSurfaceText(locale, "subagentFallback")
  if (item.activityState === "closed") return chatSurfaceText(locale, "subagentClosed")
  return subagentStatusLabel(item.status, locale)
}

function formatElapsed(value: number): string {
  const seconds = Math.max(0, Math.round(value / 1000))
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

/** 思考过程生命周期面板：占位（尚无文本）→ 流式 → 折叠/展开。 */
function ReasoningView(props: { readonly item: ChatItem; readonly locale?: string; readonly defaultOpen?: boolean; readonly streakCount?: number; readonly onToggleStreak?: () => void }) {
  const live = () => props.item.status === "streaming"
  const [touched, setTouched] = createSignal(false)
  const [userOpen, setUserOpen] = createSignal(Boolean(props.defaultOpen))
  const open = () => (touched() ? userOpen() : live())
  const chars = () => (props.item.content ?? "").length
  // 空白内容（空格/换行构成的占位推理）不渲染，避免出现裸 ✻。
  const text = () => (props.item.content ?? "").trim()
  // 渐进显露：不足 8 字的残句碎片（常被工具调用打断的半句话）不渲染；
  // 流式期间用带标题的折叠面板，完成后的 8~31 字短句按行内文字渲染。
  const compact = () => !props.item.pluginID && isCompactReasoning(text(), live())
  const hasDisplayableText = () => props.item.pluginID ? text().length > 0 : text().length >= 8
  const [foldEntered, setFoldEntered] = createSignal(false)
  // 从紧凑片段切换为卡片的首帧先保持 0fr，下一帧再展开，避免高度突变。
  createEffect(() => {
    if (compact()) return
    const frame = requestAnimationFrame(() => setFoldEntered(true))
    onCleanup(() => cancelAnimationFrame(frame))
  })
  let copyElement: HTMLDivElement | undefined
  let followCopyTail = true
  const copyScrollBatch = createFrameBatch(() => {
    if (copyElement && followCopyTail) copyElement.scrollTop = copyElement.scrollHeight
  })
  /** 流式且展开时跟随尾部滚动；用户上翻阅读推理前文时不强制拉回底部。 */
  createEffect(() => {
    chars()
    if (!live() || !open() || compact()) {
      copyScrollBatch.clear()
      return
    }
    copyScrollBatch.push(undefined)
  })
  onCleanup(() => copyScrollBatch.clear())
  return (
    <Show when={hasDisplayableText()} fallback={null}>
    <Show when={!compact()} fallback={<div class={`nexum-chat-reasoning is-compact ${live() ? "is-live" : ""}`}><span class="nexum-chat-reasoning-stars" aria-hidden="true">✻</span><span class="reasoning-inline">{text()}</span></div>}>
      <div class={`nexum-chat-reasoning ${live() ? "is-live" : ""} ${chars() === 0 ? "is-empty" : ""}`}>
      <button type="button" class="nexum-chat-reasoning-head" aria-expanded={open()} onClick={() => { followCopyTail = true; setTouched(true); setUserOpen(!open()) }}>
        <span class="nexum-chat-reasoning-stars" aria-hidden="true">✻</span>
        <Show
          when={live()}
          fallback={<span>{props.item.pluginID ? `${props.item.title} · ` : ""}{props.item.elapsedMs !== undefined ? chatSurfaceText(props.locale, "thinkingDone", { value: Math.max(1, Math.round((props.item.elapsedMs ?? 0) / 1000)) }) : chatSurfaceText(props.locale, "thinkingSummary", { count: chars() })}</span>}
        >
          <span>{props.item.pluginID ? `${props.item.title} · ` : ""}{chatSurfaceText(props.locale, "thinkingLive", { count: chars() })}</span>
        </Show>
      </button>
      <Show when={(props.streakCount ?? 0) > 0}>
        <button type="button" class="nexum-chat-reasoning-streak" onClick={() => props.onToggleStreak?.()}>
          {chatSurfaceText(props.locale, "reasoningStreakMore", { count: props.streakCount ?? 0 })} <span aria-hidden="true">▸</span>
        </button>
      </Show>
      <div class="nexum-chat-reasoning-fold" classList={{ "is-open": open() && foldEntered() }}>
        <div class="nexum-chat-reasoning-fold-inner">
          <Show when={chars() > 0} fallback={<div class="reasoning-copy reasoning-empty-copy">{chatSurfaceText(props.locale, "thinkingEmpty")}</div>}>
            <div
              class="reasoning-copy"
              ref={(element) => { copyElement = element; copyScrollBatch.push(undefined) }}
              onScroll={(event) => { followCopyTail = isNearScrollBottom(event.currentTarget.scrollHeight, event.currentTarget.scrollTop, event.currentTarget.clientHeight) }}
            >
              {/* 思考文本常带列表/强调等 Markdown 标记：流式边输出边排版，完成后整体排版 */}
              <Show when={live()} fallback={<MarkdownView class="nexum-chat-copy" content={props.item.content ?? ""} />}>
                <LiveMarkdownView class="nexum-chat-copy" content={props.item.content ?? ""} />
              </Show>
            </div>
          </Show>
        </div>
      </div>
      </div>
    </Show>
    </Show>
  )
}

export function historyItemsFromMessages(messages: NexumSessionMessages["messages"], locale = "zh-CN"): ChatItem[] {
  // 历史项统一 at=0，并保留 canonical index；同一历史页的顺序由 index 决定，实时项仍以时间戳为跨 run 回退。
  // 工具结果沿用上一个 assistant 消息的 runID，与同回合的工具调用渲染在一起。
  let lastAssistantRunID: string | undefined
  return [...messages].sort((a, b) => a.index - b.index).reduce<ChatItem[]>((items, entry) => {
    const message = entry.message
    if (message.role === "user") {
      lastAssistantRunID = undefined
      if (message.source === "runtime") {
        return [...items, { id: `history:runtime:${entry.index}`, kind: "status", title: "子代理结算", content: message.content, status: "completed", localTime: chatSurfaceText(locale, "history"), at: 0, historyIndex: entry.index, markdown: true }]
      }
      const attachmentViews = message.attachments?.map((attachment, attachmentIndex) => ({
        name: attachment.name,
        ...(attachment.kind === "image" ? { messageIndex: entry.index, attachmentIndex } : {}),
      }))
      return [...items, { ...userChatItem(message.content, `history:user:${entry.index}`, chatSurfaceText(locale, "history"), message.skills ?? [], attachmentViews?.[0]?.name, undefined, attachmentViews), ...(message.attachments?.[0]?.kind === "image" ? { attachmentMessageIndex: entry.index } : {}), at: 0, historyIndex: entry.index }]
    }
    if (message.role === "assistant") {
      const next = [...items]
      const runID = `history:${entry.index}`
      lastAssistantRunID = runID
      if (message.reasoningContent !== undefined) next.push({ id: `history:reasoning:${entry.index}`, kind: "reasoning", title: chatSurfaceText(locale, "thinking"), content: message.reasoningContent, status: "completed", localTime: chatSurfaceText(locale, "history"), runID, at: 0, historyIndex: entry.index })
      if (message.content !== undefined) next.push({ id: `history:assistant:${entry.index}`, kind: "assistant", title: "Agent", content: message.content, status: "completed", localTime: chatSurfaceText(locale, "history"), runID, at: 0, historyIndex: entry.index })
      message.toolCalls?.forEach((toolCall) => next.push({ id: `history:tool-call:${entry.index}:${toolCall.id}`, kind: "execution", title: `${chatSurfaceText(locale, "toolCall")} · ${toolCall.name}`, content: "", detail: JSON.stringify(toolCall.input, null, 2), status: "completed", localTime: chatSurfaceText(locale, "history"), runID, at: 0, historyIndex: entry.index }))
      return next
    }
    if (message.role === "tool") return [...items, { id: `history:tool-result:${entry.index}:${message.toolCallID}`, kind: "execution", title: chatSurfaceText(locale, "toolResult"), content: historyToolSummary(message.content, locale), detail: message.content, status: "completed", localTime: chatSurfaceText(locale, "history"), runID: lastAssistantRunID ?? `history:${entry.index}`, at: 0, historyIndex: entry.index }]
    return [...items, { id: `history:system:${entry.index}`, kind: "execution", title: message.sourceID === "context:summary" ? chatSurfaceText(locale, "contextCompaction") : chatSurfaceText(locale, "projectContextLoaded"), content: message.sourceID === "context:summary" ? chatSurfaceText(locale, "contextCompactionCompleted") : chatSurfaceText(locale, "projectContextDescription"), detail: message.content, status: "completed", localTime: chatSurfaceText(locale, "history"), at: 0, historyIndex: entry.index }]
  }, [])
}

/**
 * 按 canonical index、run-local sequence 和时间戳稳定排序聊天项。延迟到达的旧运行事件
 * （occurredAt 早于新发送的消息）在跨 run 比较时仍落回旧输出之前。
 * 未带时间戳的本地项（待处理交互等）排在最后。
 */
export function orderChatItems(items: readonly ChatItem[]): ChatItem[] {
  return [...items].sort((a, b) => {
    if (a.historyIndex !== undefined && b.historyIndex !== undefined && a.historyIndex !== b.historyIndex) return a.historyIndex - b.historyIndex
    if (a.runID !== undefined && a.runID === b.runID && a.eventSequence !== undefined && b.eventSequence !== undefined && a.eventSequence !== b.eventSequence) return a.eventSequence - b.eventSequence
    return (a.at ?? Number.MAX_SAFE_INTEGER) - (b.at ?? Number.MAX_SAFE_INTEGER)
  })
}

function userChatItem(content: string, id: string, localTime: string, skills: readonly NexumSkillReference[] = [], attachmentName?: string, attachmentImage?: { readonly name: string; readonly mime: string; readonly base64: string }, attachmentViews?: readonly { readonly name: string; readonly imageUrl?: string; readonly messageIndex?: number; readonly attachmentIndex?: number }[]): ChatItem {
  const display = parseChatPrompt(content)
  return {
    id,
    kind: "user",
    title: "你",
    content: display.text,
    sourceContent: content,
    ...((display.fileName ?? attachmentName) ? { attachmentName: display.fileName ?? attachmentName } : {}),
    ...(attachmentImage ? { attachmentImageUrl: imageDataUrl(attachmentImage) } : {}),
    ...(attachmentViews && attachmentViews.length > 0 ? { attachmentViews } : {}),
    skillIDs: skills.map((skill) => skill.id),
    status: "completed",
    localTime,
  }
}

function parseChatPrompt(content: string): { readonly text: string; readonly fileName?: string } {
  const contextStart = content.indexOf(CHAT_FILE_CONTEXT_START)
  if (contextStart >= 0) {
    const context = content.slice(contextStart)
    const fileName = context.match(/^文件名：(.+)$/m)?.[1]?.trim()
    return { text: content.slice(0, contextStart).trimEnd(), ...(fileName ? { fileName } : {}) }
  }

  const legacyStart = content.indexOf(`\n\n${LEGACY_CHAT_FILE_NAME_PREFIX}`)
  if (legacyStart < 0 || !content.endsWith(`\n${LEGACY_CHAT_FILE_END_MARKER}`)) return { text: content }
  const nameStart = legacyStart + 2 + LEGACY_CHAT_FILE_NAME_PREFIX.length
  const nameEnd = content.indexOf("】", nameStart)
  if (nameEnd < 0) return { text: content }
  return { text: content.slice(0, legacyStart).trimEnd(), fileName: content.slice(nameStart, nameEnd) }
}

/**
 * 合并状态快照中的待处理交互，不覆盖已经渲染的对话内容。
 *
 * @param items - 当前已经渲染的聊天项
 * @param state - Session 状态快照
 * @returns 保留现有聊天项并补充新的待处理交互
 * @author lvdaxianer@yeah.net
 * @date 2026-11-26
 */
export function mergePendingChatItems(items: readonly ChatItem[], state: ChatStateSnapshot, locale = "zh-CN"): ChatItem[] {
  const existingIDs = new Set(items.map((item) => item.id))
  // 快照恢复出的待处理交互按合并时刻排序：无 at 会被 orderChatItems 排到最后，
  // 导致运行结束后批准的权限卡片出现在运行完成标记之后。
  const at = Date.now()
  const pending = [
    ...state.pendingPermissions.map((request) => ({ ...permissionChatItem(request, locale), at })),
    ...state.pendingQuestions.map((request) => ({ ...questionChatItem(request, locale), at })),
  ]
  return [...items, ...pending.filter((item) => !existingIDs.has(item.id))]
}

export function mergeHistoryItems(current: readonly ChatItem[], incoming: readonly ChatItem[]): ChatItem[] {
  const existingIDs = new Set(current.map((item) => item.id))
  const matchedLiveUserIDs = new Set<string>()
  const matchedHistoryIndexes = new Map<string, number>()
  const boundLiveUserIDsByIndex = new Map<number, string>()
  for (const item of current) {
    const boundIndex = canonicalLiveUserIndex(item)
    if (boundIndex !== undefined && !boundLiveUserIDsByIndex.has(boundIndex)) boundLiveUserIDsByIndex.set(boundIndex, item.id)
  }
  const history = incoming.filter((item) => {
    if (existingIDs.has(item.id)) return false
    if (item.kind !== "user" || item.sourceContent === undefined || item.historyIndex === undefined) return true
    const boundLiveUserID = boundLiveUserIDsByIndex.get(item.historyIndex)
    if (boundLiveUserID !== undefined && !matchedLiveUserIDs.has(boundLiveUserID)) {
      matchedLiveUserIDs.add(boundLiveUserID)
      matchedHistoryIndexes.set(boundLiveUserID, item.historyIndex)
      return false
    }
    const matchedLiveUser = current.find((currentItem) => currentItem.kind === "user" && currentItem.id.startsWith("user:") && canonicalLiveUserIndex(currentItem) === undefined && !matchedLiveUserIDs.has(currentItem.id) && currentItem.sourceContent === item.sourceContent)
    if (matchedLiveUser) {
      matchedLiveUserIDs.add(matchedLiveUser.id)
      matchedHistoryIndexes.set(matchedLiveUser.id, item.historyIndex)
      return false
    }
    return true
  })
  const coveredLiveIDs = new Set<string>()
  const liveAtByHistoryID = new Map<string, number>()
  const coveredIndexByCurrentID = new Map<string, number>()
  for (const historyItem of history) {
    const covered = current.find((currentItem) => !coveredLiveIDs.has(currentItem.id) && historyCoversLiveItem(historyItem, currentItem))
    if (!covered) continue
    coveredLiveIDs.add(covered.id)
    if (historyItem.historyIndex !== undefined) coveredIndexByCurrentID.set(covered.id, historyItem.historyIndex)
    if (covered.at !== undefined) liveAtByHistoryID.set(historyItem.id, covered.at)
  }
  const retainedCurrent = current
    .filter((item) => !coveredLiveIDs.has(item.id))
    .map((item) => {
      const historyIndex = matchedHistoryIndexes.get(item.id) ?? canonicalLiveUserIndex(item)
      if (historyIndex !== undefined) {
        const anchorAt = item.historyAnchorAt ?? item.at
        return { ...item, historyIndex, boundHistoryIndex: historyIndex, ...(anchorAt !== undefined ? { historyAnchorAt: anchorAt } : {}) }
      }
      return item.id.startsWith("history:") && item.historyIndex !== undefined ? item : { ...item, historyIndex: undefined }
    })
  for (const item of retainedCurrent) {
    if (!item.id.startsWith("history:tool-") || item.historyIndex === undefined || liveAtByHistoryID.has(item.id)) continue
    const liveTool = current.find((currentItem) => currentItem.id === `tool:${item.id.split(":").at(-1)}`)
    if (liveTool?.at !== undefined) liveAtByHistoryID.set(item.id, liveTool.at)
  }
  const combined = [...history, ...retainedCurrent]
  const anchored = combined.filter((item) => item.historyIndex !== undefined).map((item) => {
    const anchorAt = liveAtByHistoryID.get(item.id) ?? item.historyAnchorAt
    return anchorAt === undefined ? item : { ...item, historyAnchorAt: anchorAt }
  })
  const unplaced = combined.filter((item) => item.historyIndex === undefined)
  const canonicalIndexByCurrentID = new Map<string, number>()
  for (const item of current) {
    const canonicalIndex = coveredIndexByCurrentID.get(item.id) ?? matchedHistoryIndexes.get(item.id) ?? (item.id.startsWith("history:") ? item.historyIndex : canonicalLiveUserIndex(item))
    if (canonicalIndex !== undefined) canonicalIndexByCurrentID.set(item.id, canonicalIndex)
  }
  return orderChatItems([...anchored, ...placeLiveItemsInHistory(anchored, unplaced, current, canonicalIndexByCurrentID)])
}

function canonicalLiveUserIndex(item: ChatItem): number | undefined {
  if (item.kind !== "user" || !item.id.startsWith("user:")) return undefined
  if (item.boundHistoryIndex !== undefined) return item.boundHistoryIndex
  return item.historyIndex !== undefined && Number.isInteger(item.historyIndex) ? item.historyIndex : undefined
}

function historyCoversLiveItem(history: ChatItem, current: ChatItem): boolean {
  if (current.id.startsWith("history:") || history.kind !== current.kind) return false
  if (history.kind === "assistant" || history.kind === "reasoning") return history.content === current.content
  if (history.kind !== "execution" || !history.id.startsWith("history:tool-")) return false
  const toolCallID = history.id.split(":").at(-1)
  return toolCallID !== undefined && current.id === `tool:${toolCallID}`
}

/**
 * 未被历史覆盖的实时项按自身时间戳与当前列表顺序插值到历史锚点之间。
 * 未绑定 live user/assistant 落在当前历史窗口之前的间隙或窗口尾部，不直接与历史项的 at=0 比较而沉到尾部。
 */
function placeLiveItemsInHistory(anchored: readonly ChatItem[], unplaced: readonly ChatItem[], current: readonly ChatItem[], canonicalIndexByCurrentID: ReadonlyMap<string, number>): ChatItem[] {
  if (anchored.length === 0) return unplaced.map((item) => ({ ...item, historyIndex: undefined }))
  const sorted = anchored.map((item, position) => ({ item, position, index: item.historyIndex ?? 0, liveAt: item.historyAnchorAt })).sort((a, b) => a.index - b.index || a.position - b.position)
  const known = sorted.filter((entry) => entry.liveAt !== undefined)
  const minHistoryIndex = sorted.find((entry) => entry.item.id.startsWith("history:"))?.index ?? sorted[0]!.index
  const positionByCurrentID = new Map(current.map((item, position) => [item.id, position]))
  const currentCanonical = current.flatMap((item, position) => {
    const index = canonicalIndexByCurrentID.get(item.id)
    return index === undefined ? [] : [{ position, index }]
  })

  return unplaced.map((item) => {
    if (item.id.startsWith("history:")) return { ...item, historyIndex: undefined }
    const currentPosition = positionByCurrentID.get(item.id)
    const before = currentPosition === undefined ? undefined : currentCanonical.filter((entry) => entry.position < currentPosition).at(-1)?.index
    const after = currentPosition === undefined ? undefined : currentCanonical.find((entry) => entry.position > currentPosition)?.index
    const prev = item.at === undefined ? undefined : known.filter((entry) => entry.liveAt! <= item.at!).at(-1)
    const next = item.at === undefined ? undefined : known.find((entry) => entry.liveAt! > item.at!)
    let historyIndex: number
    if (prev && next) {
      const span = next.index - prev.index
      const timeSpan = next.liveAt! - prev.liveAt!
      const ratio = timeSpan > 0 ? Math.min(0.999, Math.max(0.001, (item.at! - prev.liveAt!) / timeSpan)) : 0.5
      historyIndex = prev.index + span * ratio
      if (next.index > prev.index && (historyIndex <= prev.index || historyIndex >= next.index)) historyIndex = prev.index + (next.index - prev.index) / 2
      if (span <= 0) historyIndex = prev.index + 0.001
    } else if (next) {
      if (item.kind !== "user" && item.kind !== "assistant") {
        const low = sorted.map((entry) => entry.index).filter((index) => index < next.index).at(-1)
        historyIndex = low !== undefined && next.index > low ? low + (next.index - low) / 2 : next.index - 0.5
      } else {
        const upper = Math.min(after !== undefined ? Math.min(after, next.index) : next.index, minHistoryIndex)
        historyIndex = upper - 0.5
      }
    } else if (prev) {
      const high = sorted.map((entry) => entry.index).find((index) => index > prev.index)
      historyIndex = high !== undefined && high > prev.index ? prev.index + (high - prev.index) / 2 : prev.index + 0.5
    } else if (before !== undefined && after !== undefined && after > before) {
      historyIndex = before + (after - before) / 2
    } else if (before !== undefined) {
      const high = sorted.map((entry) => entry.index).find((index) => index > before)
      historyIndex = high !== undefined && high > before ? before + (high - before) / 2 : before + 0.5
    } else if (after !== undefined) {
      historyIndex = after - 0.5
    } else {
      historyIndex = minHistoryIndex - 0.5
    }
    const turnRunID = (AGENT_TURN_KINDS.has(item.kind) ? next?.item.runID ?? prev?.item.runID : undefined)
    return { ...item, historyIndex, ...(turnRunID !== undefined ? { runID: turnRunID } : {}) }
  })
}

/**
 * 恢复事件间隙时保留当前界面中的用户 Prompt，并让权威快照继续覆盖 Agent 条目。
 *
 * @param current 当前已渲染的聊天项
 * @param recovered 从历史与状态恢复的权威聊天项
 * @returns 合并后的恢复聊天项
 * @author lvdaxianer@yeah.net
 * @date 2026-12-12
 */
function mergeRecoveredChatItems(current: readonly ChatItem[], recovered: readonly ChatItem[]): ChatItem[] {
  return mergeHistoryItems(current.filter((item) => item.kind === "user"), recovered)
}

export function projectChatEvent(items: ChatItem[], event: NexumEvent, locale = "zh-CN"): ChatItem[] {
  const existingIDs = new Set(items.map((item) => item.id))
  const at = Date.parse(event.occurredAt)
  const next = projectChatEventChanges(items, event, locale)
  return next.map((item) => {
    if (existingIDs.has(item.id)) return item
    const stamped = Number.isNaN(at) || item.at !== undefined ? item : { ...item, at }
    // 新建条目统一盖上事件所属 run：同一 run 的连续 agent 条目渲染为一个回合。
    return {
      ...stamped,
      ...(stamped.eventSequence === undefined ? { eventSequence: event.sequence } : {}),
      ...(AGENT_TURN_KINDS.has(item.kind) && item.runID === undefined ? { runID: event.runID } : {}),
    }
  })
}

export function projectBrowserChatEvent(items: ChatItem[], event: NexumEvent, locale = "zh-CN"): ChatItem[] {
  const type = String(event.type)
  if (!type.startsWith("browser.")) return items
  const data = eventDataOf(event.data)
  const timestamp = formatLocalTime(event.occurredAt)
  const detail = JSON.stringify(data, null, 2)
  const value = (key: string) => stringValue(data[key])
  if (type === "browser.page.observed") return upsertChatItem(items, {
    id: `browser-observation:${value("observationID") || event.sequence}`,
    kind: "execution",
    title: "Browser 快照",
    content: `页面状态已更新 · revision ${String(data.revision ?? "")}`,
    detail,
    status: "completed",
    localTime: timestamp,
    eventType: event.type,
  })
  if (type === "browser.action.started" || type === "browser.action.completed" || type === "browser.action.failed") {
    const failed = type === "browser.action.failed" || data.status === "failed"
    const completed = type === "browser.action.completed"
    return upsertChatItem(items, {
      id: `browser-action:${value("actionID") || event.sequence}`,
      kind: "execution",
      title: `Browser ${value("actionType") || "action"}`,
      content: failed ? "Browser 动作失败" : completed ? "Browser 动作已完成" : "Browser 动作执行中",
      detail,
      status: failed ? "failed" : completed ? "completed" : "running",
      localTime: timestamp,
      eventType: event.type,
    })
  }
  if (type === "browser.console.error" || type === "browser.network.failed") return upsertChatItem(items, {
    id: `browser-diagnostic:${type}:${event.sequence}`,
    kind: "execution",
    title: type === "browser.console.error" ? "Browser Console Error" : "Browser Network Failure",
    content: value("message") || "Browser 诊断错误",
    detail,
    status: "failed",
    localTime: timestamp,
    eventType: event.type,
  })
  if (type === "browser.session.created" || type === "browser.page.created") return upsertChatItem(items, {
    id: `browser-lifecycle:${type}:${value("browserSessionID")}:${event.sequence}`,
    kind: "status",
    title: "Browser Runtime",
    content: type === "browser.session.created" ? "Browser Session 已就绪" : "Browser Page 已创建",
    detail,
    status: "completed",
    localTime: timestamp,
    eventType: event.type,
  })
  const artifact = eventDataOf(data.artifact)
  const artifactValue = (key: string) => value(key) || stringValue(artifact?.[key])
  if (type.endsWith(".created")) return upsertChatItem(items, {
    id: `browser-artifact:${artifactValue("contentRef") || artifactValue("artifactID") || event.sequence}`,
    kind: "status",
    title: "Browser Artifact",
    content: artifactValue("contentRef") || artifactValue("screenshotRef") || artifactValue("domRef") || "Browser Artifact 已生成",
    detail,
    status: "completed",
    localTime: timestamp,
    eventType: event.type,
  })
  return items
}

function projectChatEventChanges(items: ChatItem[], event: NexumEvent, locale = "zh-CN"): ChatItem[] {
  const data = eventDataOf(event.data)
  const timestamp = formatLocalTime(event.occurredAt)
  const detail = JSON.stringify(data, null, 2)
  const value = (key: string) => stringValue(data[key])
  const terminalItemID = `run:${event.runID}:terminal`
  const pluginModel = readChatPluginModelEvent(event)
  const browserItems = projectBrowserChatEvent(items, event, locale)
  if (browserItems !== items) return browserItems
  if (pluginModel) {
    const plugin = pluginModel.data
    const pluginTitle = `${chatSurfaceText(locale, "pluginReasoning")} · ${plugin.pluginID}`
    if (pluginModel.event.type === "plugin.model.started") {
      if (items.some((item) => item.pluginInvocationID === plugin.invocationID)) return items
      return upsertChatItem(removeTransientThinking(items), {
        id: `plugin-thinking:${plugin.invocationID}`,
        kind: "status",
        title: pluginTitle,
        content: plugin.purpose || chatSurfaceText(locale, "pluginReasoningWaiting"),
        thinking: true,
        thinkingStatus: chatSurfaceText(locale, "pluginReasoningWaiting"),
        startedAt: pluginModel.event.occurredAt,
        status: "streaming",
        localTime: timestamp,
        eventType: pluginModel.event.type,
      })
    }
    if (pluginModel.event.type === "plugin.model.reasoning") {
      const delta = stringValue(plugin.delta)
      if (!delta) return items
      const active = removeTransientThinking(items)
      const existing = active.find((item) => item.kind === "reasoning" && item.pluginInvocationID === plugin.invocationID)
      if (existing) return updateChatItem(active, existing.id, { content: `${existing.content ?? ""}${delta}`, status: "streaming", localTime: timestamp, eventType: pluginModel.event.type })
      const placeholder = items.find((item) => item.id === `plugin-thinking:${plugin.invocationID}`)
      return [...active, {
        id: chatPluginModelItemID(plugin.invocationID),
        kind: "reasoning",
        title: pluginTitle,
        content: delta,
        pluginID: plugin.pluginID,
        pluginInvocationID: plugin.invocationID,
        status: "streaming",
        startedAt: placeholder?.startedAt ?? pluginModel.event.occurredAt,
        localTime: timestamp,
        eventType: pluginModel.event.type,
      }]
    }
    if (pluginModel.event.type === "plugin.model.reasoning.unavailable") {
      return closePluginReasoning(items, plugin.invocationID, "completed", pluginModel.event.occurredAt)
    }
    if (pluginModel.event.type === "plugin.model.completed" || pluginModel.event.type === "plugin.model.failed") {
      return closePluginReasoning(items, plugin.invocationID, pluginModel.event.type === "plugin.model.failed" ? "failed" : "completed", pluginModel.event.occurredAt)
    }
    return items
  }
  if (event.type === "assistant.thinking") {
    const hasActiveTool = items.some((item) => item.eventType === "tool.request" && (item.status === "running" || item.status === "waiting"))
    const hasSettledRun = items.some((item) => item.id === `run:${event.runID}:terminal`)
    const hasActiveReasoning = items.some((item) => item.kind === "reasoning" && item.id.startsWith(`reasoning:${event.runID}:`) && (item.status === "running" || item.status === "streaming"))
    if (hasActiveTool || hasSettledRun || hasActiveReasoning) return items
    const message = value("message") || chatSurfaceText(locale, "thinkingNow")
    const placeholder = items.find((item) => item.thinking && !item.eventType?.startsWith("context.compaction."))
    return upsertChatItem(items, { id: placeholder?.id ?? `thinking:${event.runID}`, kind: "status", title: chatSurfaceText(locale, "agentThinking"), content: message, thinking: true, thinkingStatus: `${message} · ${chatSurfaceText(locale, "reasoningStatus")}`, status: "streaming", localTime: timestamp, eventType: event.type })
  }
  if (event.type === "assistant.reasoning") {
    const content = value("content")
    if (!content) return items
    const active = removeTransientThinking(items)
    const last = active.at(-1)
    if (last?.kind === "reasoning" && last.id.startsWith(`reasoning:${event.runID}:`)) return updateChatItem(active, last.id, { content: `${last.content ?? ""}${content}`, status: "streaming", localTime: timestamp, eventType: event.type })
    return [...active, { id: `reasoning:${event.runID}:${event.sequence}`, kind: "reasoning", title: chatSurfaceText(locale, "thinking"), content, status: "streaming", startedAt: event.occurredAt, localTime: timestamp, eventType: event.type }]
  }
  if (event.type === "assistant.text") {
    const active = closeReasoning(removeTransientThinking(items), event.runID, event.occurredAt)
    const last = active.at(-1)
    if (last?.kind === "assistant" && last.id.startsWith(`assistant:${event.runID}:`)) return updateChatItem(active, last.id, { content: `${last.content ?? ""}${value("content")}`, status: "streaming", localTime: timestamp, eventType: event.type })
    return [...active, { id: `assistant:${event.runID}:${event.sequence}`, kind: "assistant", title: "Agent", content: value("content"), status: "streaming", localTime: timestamp, eventType: event.type }]
  }
  if (event.type === "tool.request" || event.type === "tool.result") {
    const errorCode = value("errorCode")
    const content = event.type === "tool.request"
      ? chatSurfaceText(locale, "toolRunning")
      : errorCode === "timeout"
        ? chatSurfaceText(locale, "toolTimeout")
        : errorCode === "cancelled"
          ? chatSurfaceText(locale, "toolCancelled")
          : data.ok === false
            ? chatSurfaceText(locale, "toolFailed")
            : toolResultSummary(value("output")) || chatSurfaceText(locale, "toolCompleted")
    return upsertChatItem(closeReasoning(removeTransientThinking(items), event.runID, event.occurredAt), { id: `tool:${value("toolCallID")}`, kind: "execution", title: `${event.type === "tool.request" ? chatSurfaceText(locale, "toolCall") : chatSurfaceText(locale, "toolResult")} · ${value("toolName") || shortToolCallID(value("toolCallID")) || chatSurfaceText(locale, "toolCall")}`, content, detail, status: event.type === "tool.request" ? "running" : data.ok === false ? "failed" : "completed", localTime: timestamp, eventType: event.type })
  }
  if (event.type === "permission.requested") return upsertChatItem(items, { id: `permission:${value("requestID")}`, kind: "execution", title: `${chatSurfaceText(locale, "permissionRequest")} · ${value("action") || chatSurfaceText(locale, "toolCall")}`, content: value("reason") || chatSurfaceText(locale, "waitingPermission"), detail, status: "waiting", localTime: timestamp, eventType: event.type })
  if (event.type === "question.request") return upsertChatItem(items, { id: `question:${value("requestID")}`, kind: "execution", title: chatSurfaceText(locale, "questionRequest"), content: chatSurfaceText(locale, "waitingQuestion"), detail, status: "waiting", localTime: timestamp, eventType: event.type })
  if (event.type === "question.result" || event.type === "question.cancelled") return updateChatItem(items, `question:${value("requestID")}`, { status: event.type === "question.result" ? "completed" : "cancelled", content: event.type === "question.result" ? chatSurfaceText(locale, "questionSubmitted") : chatSurfaceText(locale, "questionCancelled"), localTime: timestamp })
  if (isSubagentResultReadyEvent(event)) {
    const childSessionID = value("childSessionID")
    if (!childSessionID) return items
    const existing = items.find((item) => item.id === `subagent:${childSessionID}`)
    if (!existing) return items
    return updateChatItem(items, existing.id, { status: subagentResultReceiptStatus(value("status"), existing.status), eventType: event.type, localTime: timestamp })
  }
  if (isSubagentEvent(event)) {
    const childSessionID = value("childSessionID")
    if (event.type === "subagent.closed") return items.filter((item) => item.id !== `subagent:${childSessionID}`)
    const name = value("name")
    const mode = subagentMode(data.mode)
    if (!childSessionID || !value("parentSessionID") || !name || !mode) return items
    const existing = items.find((item) => item.id === `subagent:${childSessionID}`)
    const elapsedMs = typeof data.elapsedMs === "number" ? data.elapsedMs : existing?.elapsedMs
    return upsertChatItem(items, {
      id: `subagent:${childSessionID}`,
      kind: "subagent",
      title: value("label") || existing?.title || name,
      content: value("taskPreview") || existing?.content || name,
      subagentID: childSessionID,
      subagentDepth: numberValue(data.depth, existing?.subagentDepth ?? 1),
      ...(elapsedMs !== undefined ? { elapsedMs } : {}),
      status: subagentReceiptStatus(event.type, existing?.status),
      localTime: existing?.localTime ?? timestamp,
      eventType: event.type,
    })
  }
  if (event.type === "context.compaction.started") {
    return upsertChatItem(removeTransientThinking(items), {
      id: `context:${event.runID}`,
      kind: "status",
      title: chatSurfaceText(locale, "contextCompaction"),
      content: chatSurfaceText(locale, "contextCompactionThinking"),
      thinkingStatus: chatSurfaceText(locale, "contextCompaction"),
      thinking: true,
      status: "running",
      localTime: timestamp,
      eventType: event.type,
      detail,
    })
  }
  if (event.type === "context.compaction.completed" || event.type === "context.compaction.failed") {
    const status = event.type === "context.compaction.failed" ? "failed" : "completed"
    return upsertChatItem(removeTransientThinking(items), {
      id: `context:${event.runID}`,
      kind: "execution",
      title: chatSurfaceText(locale, "contextCompaction"),
      content: value("message") || (status === "failed" ? chatSurfaceText(locale, "contextCompactionFailed") : chatSurfaceText(locale, "contextCompactionCompleted")),
      detail,
      thinking: false,
      status,
      localTime: timestamp,
      eventType: event.type,
    })
  }
  if (event.type === "context.project.loaded") return [...items, { id: `context-source:${event.sequence}`, kind: "execution", title: chatSurfaceText(locale, "projectContextLoaded"), content: chatSurfaceText(locale, "projectContextDescription"), detail, status: "completed", localTime: timestamp, eventType: event.type }]
  if (event.type === "skill.activated" || event.type === "skill.failed") return upsertChatItem(items, { id: `skill:${value("skillID")}`, kind: "execution", title: `${chatSurfaceText(locale, "skillLabel")} · ${value("name") || value("skillID") || chatSurfaceText(locale, "skillLabel")}`, content: event.type === "skill.activated" ? chatSurfaceText(locale, "skillAttached") : value("code") || chatSurfaceText(locale, "skillFailed"), detail, status: event.type === "skill.activated" ? "completed" : "failed", localTime: timestamp, eventType: event.type })
  if (event.type === "model.attempt" || event.type === "model.retry") return upsertChatItem(items, { id: `${event.type}:${event.runID}`, kind: "execution", title: event.type === "model.attempt" ? chatSurfaceText(locale, "modelAttempt") : chatSurfaceText(locale, "modelRetry"), content: event.type === "model.attempt" ? chatSurfaceText(locale, "modelCall", { value: String(data.attempt ?? "") }) : chatSurfaceText(locale, "retryAfter", { value: String(data.delayMs ?? 0) }), detail, status: "running", localTime: timestamp, eventType: event.type })
  if ((event.type as string) === "session.recovery.pending") {
    const outcome = chatRunOutcomeFromEvent(event.type, data)
    if (!outcome) return items
    const status = outcome === "needs_attention" || outcome === "blocked_failure" || outcome === "goal_blocked" ? "failed" : "waiting"
    return upsertChatItem(items, { id: `session:${event.runID}:recovery`, kind: "status", title: chatSurfaceText(locale, "runSettled"), content: chatSurfaceText(locale, runOutcomeNoticeKey(outcome)), status, localTime: timestamp, eventType: event.type })
  }
  if (event.type === "run.settled") {
    if (data.result === "recovery_waiting") return settleRunItems(items, event.runID, "waiting", event.occurredAt)
    const result = runResultFromEvent(data)
    if (!result) return items
    const outcome = chatRunOutcomeFromEvent(event.type, data)
    const content = outcome ? chatSurfaceText(locale, runOutcomeNoticeKey(outcome)) : typedErrorSummary(data, locale) || (result === "failed" ? chatSurfaceText(locale, "runFailedNoContinue") : result === "completed" ? chatSurfaceText(locale, "runCompleted") : chatSurfaceText(locale, "runCancelled"))
    return upsertChatItem(settleRunItems(items, event.runID, result, event.occurredAt), { id: terminalItemID, kind: "status", title: chatSurfaceText(locale, "runSettled"), content, status: result, localTime: timestamp, eventType: event.type })
  }
  if (event.type === "session.completed" || event.type === "session.failed" || event.type === "session.cancelled") {
    const result = event.type === "session.failed" ? "failed" : event.type === "session.cancelled" ? "cancelled" : "completed"
    const outcome = chatRunOutcomeFromEvent(event.type, data)
    const content = outcome ? chatSurfaceText(locale, runOutcomeNoticeKey(outcome)) : typedErrorSummary(data, locale) || (result === "failed" ? value("message") || chatSurfaceText(locale, "runFailedNoContinue") : result === "cancelled" ? chatSurfaceText(locale, "runStopped") : chatSurfaceText(locale, "taskCompleted"))
    return upsertChatItem(settleRunItems(items, event.runID, result, event.occurredAt), { id: terminalItemID, kind: "status", title: result === "failed" ? chatSurfaceText(locale, "failed") : result === "cancelled" ? chatSurfaceText(locale, "runCancelled") : chatSurfaceText(locale, "runCompleted"), content, status: result, localTime: timestamp, eventType: event.type })
  }
  return items
}

function eventDataOf(data: unknown): Record<string, unknown> {
  return data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : {}
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : ""
}

/** 将公共结构化错误投影为可操作的安全提示，不读取原始异常字段。 */
function typedErrorSummary(data: Record<string, unknown>, locale: string): string {
  const error = data.error
  if (!error || typeof error !== "object" || Array.isArray(error)) return ""
  const record = error as Record<string, unknown>
  const message = stringValue(record.message)
  const type = stringValue(record.type)
  const code = stringValue(record.code)
  const action = stringValue(record.recoveryAction)
  if (!message || !type || !code || !action) return ""
  return chatSurfaceText(locale, "typedError", { message, type, code, action, traceId: stringValue(record.traceId) || "-" })
}

function runtimePhaseLabel(phase: ChatRuntimePhase, locale?: string): string {
  const key: Record<ChatRuntimePhase, ChatSurfaceCopyKey> = {
    preparing: "runtimePhasePreparing",
    compacting: "runtimePhaseCompacting",
    waiting_model: "runtimePhaseWaitingModel",
    streaming_reasoning: "runtimePhaseStreamingReasoning",
    streaming_text: "runtimePhaseStreamingText",
    waiting_tool: "runtimePhaseWaitingTool",
    running_tool: "runtimePhaseRunningTool",
    waiting_permission: "runtimePhaseWaitingPermission",
    waiting_question: "runtimePhaseWaitingQuestion",
    retrying: "runtimePhaseRetrying",
    settling: "runtimePhaseSettling",
  }
  return chatSurfaceText(locale, key[phase])
}

/** token 数展示：过万转 k 保留一位小数，其余千分位。 */
function formatTokenCount(value: number): string {
  if (value >= 10000) return `${(value / 1000).toFixed(1)}k`
  return value.toLocaleString("en-US")
}

function formatLocalTime(value = new Date().toISOString()): string {
  return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })
}

function statusLabel(value: SurfaceStatus | ChatStatus, locale?: string): string {
  const key: Record<SurfaceStatus | ChatStatus, ChatSurfaceCopyKey> = {
    streaming: "outputting",
    running: "executing",
    waiting: "waiting",
    completed: "completed",
    failed: "failed",
    cancelled: "cancelled",
    idle: "idle",
    "no session": "noSession",
    retrying: "retrying",
    recovering: "eventRecovering",
    "awaiting permission": "awaitingPermission",
    "awaiting question": "awaitingQuestion",
  }
  return chatSurfaceText(locale, key[value])
}

const runOutcomeNoticeKeys: Record<ChatRunOutcome, ChatSurfaceCopyKey> = {
  running: "executing",
  waiting_user_input: "awaitingQuestion",
  waiting_permission: "awaitingPermission",
  recovering: "eventRecovering",
  retryable_failure: "runFailedContinue",
  blocked_failure: "runFailedNoContinue",
  goal_blocked: "goalBlocked",
  checking_goal: "goalChecking",
  continuing_goal: "goalContinuing",
  needs_attention: "goalNeedsAttention",
  completed: "runCompleted",
  verified: "taskVerified",
  cancelled: "runCancelled",
}

/**
 * 将运行结果映射为统一的界面提示 key。
 *
 * @param outcome - Core 投影出的运行结果
 * @returns 国际化文案 key
 */
function runOutcomeNoticeKey(outcome: ChatRunOutcome): ChatSurfaceCopyKey {
  return runOutcomeNoticeKeys[outcome]
}

/**
 * 判断事件是否仍可更新已经结束的 Session。
 *
 * @param currentStatus - 当前 Session 状态
 * @param eventType - 即将应用的事件类型
 * @returns 是否允许应用事件
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function isEventGapError(error: unknown): error is ChatProtocolError {
  return error instanceof ChatProtocolError && error.code === NEXUM_EVENT_GAP_CODE
}

function statusPillClass(value: SurfaceStatus): string {
  return value.replace(/\s+/g, "-")
}

function thinkingChatItem(id: string, locale?: string): ChatItem {
  return { id, kind: "status", title: chatSurfaceText(locale, "agentThinking"), content: chatSurfaceText(locale, "thinkingNow"), thinkingStatus: chatSurfaceText(locale, "thinkingDescription"), thinking: true, status: "running", localTime: formatLocalTime() }
}

function failureChatItem(content: string, locale?: string): ChatItem {
  return { id: `status:failure:${Date.now()}`, kind: "status", title: chatSurfaceText(locale, "messageSendFailed"), content, status: "failed", localTime: formatLocalTime() }
}

/**
 * 将 Runtime 状态快照转换为状态询问结果卡片。
 *
 * @param state - Runtime 返回的 Session 状态快照
 * @param locale - 当前界面语言
 * @returns 状态询问结果卡片
 * @author lvdaxianer@yeah.net
 * @date 2026-12-20
 */
function statusQueryChatItem(state: ChatStateSnapshot, locale?: string): ChatItem {
  const task = taskSummaryFromUnknown(state.task)
  const taskElapsed = task?.taskElapsedMs ?? (task?.taskStartedAt ? Math.max(0, Date.now() - Date.parse(task.taskStartedAt)) : undefined)
  const waiting = state.pendingPermissions.length + state.pendingQuestions.length
  const queued = state.queuedPrompts?.filter((item) => item.status === "queued" || item.status === "steered" || item.status === "delivering").length ?? 0
  const details = [
    chatSurfaceText(locale, "statusQueryStatus", { value: statusLabel(state.session.status, locale) }),
    ...(taskElapsed === undefined ? [] : [chatSurfaceText(locale, "statusQueryElapsed", { value: formatTaskElapsed(taskElapsed) })]),
    ...(waiting === 0 ? [] : [chatSurfaceText(locale, "statusQueryWaiting", { value: waiting })]),
    ...(queued === 0 ? [] : [chatSurfaceText(locale, "statusQueryQueued", { value: queued })]),
  ]
  return {
    id: `status:query:${Date.now()}`,
    kind: "status",
    title: chatSurfaceText(locale, "statusQueryTitle"),
    content: details.join(" · "),
    status: state.session.status === "cancelled" ? "cancelled" : state.session.status === "failed" ? "failed" : "completed",
    localTime: formatLocalTime(),
  }
}

function permissionChatItem(request: PermissionRequest, locale = "zh-CN"): ChatItem {
  return { id: `permission:${request.id}`, kind: "execution", title: `${chatSurfaceText(locale, "permissionRequest")} · ${request.action}`, content: request.reason || chatSurfaceText(locale, "waitingPermission"), status: "waiting", localTime: chatSurfaceText(locale, "current") }
}

function questionChatItem(request: QuestionRequest, locale = "zh-CN"): ChatItem {
  return { id: `question:${request.id}`, kind: "execution", title: chatSurfaceText(locale, "questionRequest"), content: chatSurfaceText(locale, "waitingQuestion"), status: "waiting", localTime: chatSurfaceText(locale, "current") }
}

function permissionFromEvent(data: Record<string, unknown>, sessionID: string): PermissionRequest | undefined {
  const id = stringValue(data.requestID)
  const action = stringValue(data.action)
  const resource = stringValue(data.resource)
  if (!id || !action || !resource) return undefined
  return { id, sessionID, action, resource, ...(stringValue(data.reason) ? { reason: stringValue(data.reason) } : {}) }
}

function questionFromEvent(data: Record<string, unknown>, sessionID: string): QuestionRequest | undefined {
  const id = stringValue(data.requestID)
  if (!id || !Array.isArray(data.questions)) return undefined
  const questions = data.questions.filter(isQuestion)
  if (questions.length === 0) return undefined
  return { id, sessionID, toolCallID: stringValue(data.toolCallID), questions }
}

function isQuestion(value: unknown): value is QuestionRequest["questions"][number] {
  if (!value || typeof value !== "object") return false
  const question = value as Record<string, unknown>
  return typeof question.header === "string" && typeof question.question === "string" && Array.isArray(question.options) && question.options.every(isQuestionOption)
}

function isQuestionOption(value: unknown): value is { readonly label: string; readonly description: string } {
  if (!value || typeof value !== "object") return false
  const option = value as Record<string, unknown>
  return typeof option.label === "string" && typeof option.description === "string"
}

function upsertRequest<T extends { readonly id: string }>(requests: readonly T[], request: T): T[] {
  const existing = requests.some((item) => item.id === request.id)
  return existing ? requests.map((item) => item.id === request.id ? request : item) : [...requests, request]
}

function updateChatItem(items: ChatItem[], id: string, patch: Partial<ChatItem>): ChatItem[] {
  return items.map((item) => item.id === id ? { ...item, ...patch } : item)
}

function upsertChatItem(items: ChatItem[], item: ChatItem): ChatItem[] {
  return items.some((current) => current.id === item.id) ? updateChatItem(items, item.id, item) : [...items, item]
}

function closeReasoning(items: ChatItem[], runID: string, occurredAt?: string): ChatItem[] {
  const last = items.at(-1)
  if (last?.kind !== "reasoning" || !last.id.startsWith(`reasoning:${runID}:`)) return items
  const elapsedMs = last.startedAt ? Math.max(0, new Date(occurredAt ?? Date.now()).getTime() - new Date(last.startedAt).getTime()) : undefined
  return updateChatItem(items, last.id, { status: "completed", ...(elapsedMs !== undefined ? { elapsedMs } : {}) })
}

/**
 * 只收口指定 Plugin 调用的推理条目，不影响同一 run 中其他并发调用。
 *
 * @param items - 当前聊天时间线投影
 * @param invocationID - 需要收口的 Plugin 模型调用标识
 * @param status - 调用的最终状态
 * @param occurredAt - 收口事件时间
 * @returns 收口后的聊天时间线投影
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
function closePluginReasoning(items: ChatItem[], invocationID: string, status: "completed" | "failed", occurredAt?: string): ChatItem[] {
  return removeTransientThinking(items).map((item) => {
    if (item.kind !== "reasoning" || item.pluginInvocationID !== invocationID) return item
    const elapsedMs = item.startedAt ? Math.max(0, new Date(occurredAt ?? Date.now()).getTime() - new Date(item.startedAt).getTime()) : undefined
    return { ...item, status, ...(elapsedMs !== undefined ? { elapsedMs } : {}) }
  })
}

/**
 * 清理临时思考占位，同时保留尚未结束的上下文压缩状态。
 *
 * @param items 当前聊天投影项
 * @returns 清理后的聊天投影项
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function removeTransientThinking(items: readonly ChatItem[]): ChatItem[] {
  return items.filter((item) => !item.thinking || item.eventType?.startsWith("context.compaction."))
}

/**
 * 将同一 run 的瞬时投影项收敛到终态。
 *
 * @param items 当前聊天投影项
 * @param runID 需要收敛的运行 ID
 * @param result 运行的终态
 * @param occurredAt 运行终态事件时间
 * @returns 收敛后的聊天投影项
 * @author lvdaxianer@yeah.net
 * @date 2026-11-24
 */
function settleRunItems(items: ChatItem[], runID: string, result: "completed" | "failed" | "cancelled" | "waiting", occurredAt?: string): ChatItem[] {
  return removeTransientThinking(items)
    .filter((item) => item.kind !== "subagent")
    .map((item) => {
      if (item.kind === "reasoning" && (item.id.startsWith(`reasoning:${runID}:`) || item.runID === runID)) {
        const elapsedMs = item.startedAt ? Math.max(0, new Date(occurredAt ?? Date.now()).getTime() - new Date(item.startedAt).getTime()) : undefined
        return { ...item, status: result, ...(elapsedMs !== undefined ? { elapsedMs } : {}) }
      }
      if (item.kind === "assistant" && item.id.startsWith(`assistant:${runID}:`)) return { ...item, status: result }
      if (item.kind === "execution" && (item.eventType === "model.attempt" || item.eventType === "model.retry") && item.id.endsWith(`:${runID}`)) return { ...item, status: result }
      return item
    })
}

function compactSummary(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, 120)
}

/** 工具调用 ID 的短形态：长随机 ID 只保留头尾，行内标题不再被随机串占满。 */
export function shortToolCallID(value: string): string {
  if (value.length <= 15) return value
  return `${value.slice(0, 8)}…${value.slice(-5)}`
}

/**
 * 工具输出的行内摘要：JSON 报文给出关键字段或体积，curl 命令给出方法与路径，
 * 其余走压缩文本。完整内容始终在展开详情里。
 */
export function toolResultSummary(output: string): string {
  const trimmed = output.trim()
  if (!trimmed) return ""
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed)
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>
        const parts: string[] = []
        if (record.success === true) parts.push("success")
        else if (record.success === false) parts.push("failed")
        for (const key of ["message", "error", "errorCode", "code"] as const) {
          const candidate = record[key]
          if (typeof candidate === "string" && candidate.trim()) {
            parts.push(compactSummary(candidate).slice(0, 60))
            break
          }
        }
        if (parts.length > 0) return parts.join(" · ")
      }
    } catch {
      // 非严格 JSON，回落到体积标签
    }
    const bytes = new TextEncoder().encode(trimmed).length
    return `JSON · ${bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`}`
  }
  if (trimmed.startsWith("curl") || trimmed.includes("$(curl")) {
    const method = /-X\s+(\w+)/.exec(trimmed)?.[1]?.toUpperCase() ?? "GET"
    const target = /(https?:\/\/[^\s'"$]+|\/[^\s'"$]+)/.exec(trimmed)?.[1]
    if (target) {
      const path = target.replace(/https?:\/\/[^/]+/, "").split("?")[0] || target
      const label = `${method} ${path}`
      return label.length > 80 ? `${label.slice(0, 77)}…` : label
    }
  }
  return compactSummary(trimmed)
}

/** 历史工具结果的摘要：JSON 输出（如子代理 receipt）不铺原始报文，细节留在「查看详情」里。 */
function historyToolSummary(content: string, locale: string): string {
  const summary = compactSummary(content)
  if (!summary) return chatSurfaceText(locale, "toolCompleted")
  if (summary.startsWith("{") || summary.startsWith("[")) return toolResultSummary(content)
  return summary
}

function runResultFromEvent(data: Record<string, unknown>): "completed" | "failed" | "cancelled" | undefined {
  return data.result === "completed" || data.result === "failed" || data.result === "cancelled" ? data.result : undefined
}

function sourcesFromEvent(data: Record<string, unknown>): ContextSource[] {
  if (!Array.isArray(data.sources)) return []
  return data.sources.filter(isContextSource)
}

function isContextSource(value: unknown): value is ContextSource {
  if (!value || typeof value !== "object") return false
  const source = value as Record<string, unknown>
  return typeof source.sourceID === "string" && typeof source.kind === "string" && typeof source.path === "string"
}

function isSnapshotError(error: unknown): boolean {
  return error instanceof Error && "code" in error && (error.code === "NEXUM_INVALID_REQUEST" || error.code === "NEXUM_HISTORY_SNAPSHOT_EXPIRED")
}

function messageFrom(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback
  if (error instanceof ChatProtocolError && error.traceId) return `${error.message}（追踪 ID: ${error.traceId}）`
  return error.message
}

function escapeAttribute(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
}

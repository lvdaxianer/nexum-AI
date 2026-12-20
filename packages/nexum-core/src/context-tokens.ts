/**
 * Nexum Core 的本地上下文 token 估算契约与 fallback。
 */

import type {
  ModelInputAttachment,
  ModelMessage,
  ModelPrompt,
  ModelToolDefinition,
  ToolResult,
} from "./index.js"
import {
  NEXUM_FALLBACK_CONTEXT_WINDOW,
  NEXUM_FALLBACK_MAX_OUTPUT_TOKENS,
  NEXUM_GLOBAL_MAX_OUTPUT_TOKENS,
} from "./model-capacity.js"

const TOKENS_PER_TEXT_UNIT = 4
const MESSAGE_PROTOCOL_OVERHEAD = 3
const PROMPT_PROTOCOL_OVERHEAD = 2
const IMAGE_ATTACHMENT_TOKENS = 85
const AUDIO_ATTACHMENT_TOKENS = 256
const FILE_ATTACHMENT_TOKENS = 128
const COMPACTION_OUTPUT_RESERVE_RATIO = 0.2
const COMPACTION_INPUT_RATIO = 0.8
const MIN_COMPACTION_THRESHOLD = 8_000

/** 本地上下文 token 估算来源。 */
export type NexumContextTokenSource = "provider" | "protocol" | "heuristic"

/** 本地上下文 token 估算置信度。 */
export type NexumContextTokenConfidence = "exact" | "conservative"

/** 估算结果的受限安全分项；不包含原始 prompt 内容。 */
export interface NexumContextTokenBreakdown {
  readonly messages: number
  readonly reasoning: number
  readonly toolCalls: number
  readonly toolResults: number
  readonly tools: number
  readonly attachments: number
  readonly toolChoice: number
  readonly protocolOverhead: number
}

/** 完整 ModelPrompt 的本地 token 估算结果。 */
export interface NexumContextTokenEstimate {
  readonly inputTokens: number
  readonly source: NexumContextTokenSource
  readonly confidence: NexumContextTokenConfidence
  readonly breakdown: NexumContextTokenBreakdown
}

/** 同步、本地且不触发网络请求的 ModelPrompt 估算器。 */
export type NexumContextTokenEstimator = (input: ModelPrompt) => NexumContextTokenEstimate

/** 动态上下文压缩阈值的本地策略输入。 */
export interface NexumCompactionThresholdOptions {
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly explicitThreshold?: number
}

/**
 * 本地输出预算计算的模型容量与输入估算。
 */
export interface NexumOutputTokenBudgetOptions {
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
  readonly inputTokens: number
  readonly safetyReserve?: number
  readonly globalMaxOutputTokens?: number
}

/**
 * 根据模型容量和输出预留计算上下文压缩阈值。
 *
 * @param input - 模型容量、输出上限和可选显式阈值
 * @returns 自动压缩阈值；显式关闭时返回 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
export function resolveNexumCompactionThreshold(input: NexumCompactionThresholdOptions): number | undefined {
  if (input.explicitThreshold !== undefined) return normalizeThreshold(input.explicitThreshold)
  const knownContextWindow = normalizePositiveInteger(input.contextWindow)
  const contextWindow = knownContextWindow ?? NEXUM_FALLBACK_CONTEXT_WINDOW
  const maxOutputTokens = normalizePositiveInteger(input.maxOutputTokens) ?? (knownContextWindow === undefined ? NEXUM_FALLBACK_MAX_OUTPUT_TOKENS : undefined)
  const outputReserve = resolveOutputReserve(contextWindow, maxOutputTokens)
  const effectiveContext = contextWindow - outputReserve
  return Math.min(effectiveContext, Math.max(MIN_COMPACTION_THRESHOLD, Math.floor(effectiveContext * COMPACTION_INPUT_RATIO)))
}

/**
 * 在发送前根据本地容量元数据计算安全的最大输出预算。
 */
export function resolveNexumOutputTokenBudget(input: NexumOutputTokenBudgetOptions): number | undefined {
  const knownContextWindow = normalizePositiveInteger(input.contextWindow)
  const contextWindow = knownContextWindow ?? NEXUM_FALLBACK_CONTEXT_WINDOW
  const globalLimit = normalizePositiveInteger(input.globalMaxOutputTokens) ?? NEXUM_GLOBAL_MAX_OUTPUT_TOKENS
  const inputTokens = normalizeNonNegativeInteger(input.inputTokens) ?? 0
  const safetyReserve = normalizeNonNegativeInteger(input.safetyReserve) ?? 0
  const remainingContext = contextWindow - inputTokens - safetyReserve
  if (remainingContext < 1) return undefined
  const providerLimit = normalizePositiveInteger(input.maxOutputTokens) ?? (knownContextWindow === undefined ? NEXUM_FALLBACK_MAX_OUTPUT_TOKENS : remainingContext)
  return Math.min(providerLimit, remainingContext, globalLimit)
}

/**
 * 规范化显式压缩阈值。
 *
 * @param value - 显式阈值
 * @returns 正整数阈值或关闭标记
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function normalizeThreshold(value: number): number | undefined {
  if (!Number.isFinite(value) || value <= 0) return undefined
  return Math.max(1, Math.floor(value))
}

/**
 * 规范化模型容量字段。
 *
 * @param value - 待校验的容量
 * @returns 正整数容量或 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function normalizePositiveInteger(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isInteger(value) || !Number.isFinite(value) || value <= 0) return undefined
  return value
}

/**
 * 将可选安全余量规范化为非负整数。
 */
function normalizeNonNegativeInteger(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isInteger(value) || !Number.isFinite(value) || value < 0) return undefined
  return value
}

/**
 * 计算模型输出预留空间。
 *
 * @param contextWindow - 模型上下文窗口
 * @param maxOutputTokens - 模型最大输出 token 数
 * @returns 输出预留 token 数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function resolveOutputReserve(contextWindow: number, maxOutputTokens: number | undefined): number {
  const explicitReserve = normalizePositiveInteger(maxOutputTokens)
  if (explicitReserve !== undefined && explicitReserve < contextWindow) return explicitReserve
  return Math.max(1, Math.floor(contextWindow * COMPACTION_OUTPUT_RESERVE_RATIO))
}

/**
 * 使用 Core heuristic 同步估算完整 ModelPrompt。
 *
 * @param input - 即将交给模型端口的完整输入
 * @returns 不包含原始内容的 token 估算结果
 * @author lvdaxianer@yeah.net
 */
export function estimateNexumContextTokens(input: ModelPrompt): NexumContextTokenEstimate {
  const messages = input.messages ?? fallbackMessages(input)
  const messageBreakdown = messages.map(estimateMessage).reduce(addBreakdown, emptyBreakdown())
  const usesExplicitMessages = input.messages !== undefined
  const breakdown = {
    ...messageBreakdown,
    attachments: messageBreakdown.attachments + (usesExplicitMessages ? 0 : estimateAttachments(input.attachments)),
    toolResults: messageBreakdown.toolResults + (usesExplicitMessages ? 0 : estimateToolResults(input.toolResults)),
    tools: estimateTools(input.tools),
    toolChoice: estimateToolChoice(input.tools, input.toolChoice),
    protocolOverhead: PROMPT_PROTOCOL_OVERHEAD + messages.length * MESSAGE_PROTOCOL_OVERHEAD,
  }
  return {
    inputTokens: sumBreakdown(breakdown),
    source: "heuristic",
    confidence: "conservative",
    breakdown,
  }
}

/**
 * 为缺少协议 estimator 的模型端口解析 Core fallback。
 *
 * @param estimator - 可选的协议或 Provider 本地 estimator
 * @returns 可同步执行的本地 estimator
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
export function resolveNexumContextTokenEstimator(estimator?: NexumContextTokenEstimator): NexumContextTokenEstimator {
  if (!estimator) return estimateNexumContextTokens
  return (input) => {
    try {
      return estimator(input)
    } catch {
      return estimateNexumContextTokens(input)
    }
  }
}

/**
 * 生成没有显式消息列表时的协议中立用户消息。
 *
 * @param input - 完整模型输入
 * @returns 供 fallback 计数的消息列表
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function fallbackMessages(input: ModelPrompt): readonly ModelMessage[] {
  return [{ role: "user", content: input.text }]
}

/**
 * 估算单条协议中立消息的分项。
 *
 * @param message - 待估算消息
 * @returns 消息对应的安全分项
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function estimateMessage(message: ModelMessage): NexumContextTokenBreakdown {
  if (message.role === "assistant") return estimateAssistantMessage(message)
  if (message.role === "tool") return estimateToolMessage(message)
  return {
    ...emptyBreakdown(),
    messages: textTokens(message.content),
    attachments: "attachments" in message ? estimateAttachments(message.attachments) : 0,
  }
}

/**
 * 估算 assistant 的文本、推理和工具调用内容。
 *
 * @param message - assistant 消息
 * @returns assistant 对应的安全分项
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function estimateAssistantMessage(message: Extract<ModelMessage, { readonly role: "assistant" }>): NexumContextTokenBreakdown {
  return {
    ...emptyBreakdown(),
    messages: textTokens(message.content),
    reasoning: textTokens(message.reasoningContent),
    toolCalls: (message.toolCalls ?? []).map(estimateToolCall).reduce((sum, value) => sum + value, 0),
  }
}

/**
 * 估算工具结果消息的标识与输出。
 *
 * @param message - tool 消息
 * @returns tool result 对应的安全分项
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function estimateToolMessage(message: Extract<ModelMessage, { readonly role: "tool" }>): NexumContextTokenBreakdown {
  return { ...emptyBreakdown(), toolResults: textTokens(message.toolCallID) + textTokens(message.content) }
}

/**
 * 估算单个工具调用的标识、名称和 JSON 参数。
 *
 * @param call - 工具调用
 * @returns 工具调用 token 数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function estimateToolCall(call: { readonly id: string; readonly name: string; readonly input: Record<string, unknown> }): number {
  return textTokens(call.id) + textTokens(call.name) + jsonTokens(call.input)
}

/**
 * 估算 ModelPrompt 顶层工具结果。
 *
 * @param results - 工具结果列表
 * @returns 工具结果 token 数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function estimateToolResults(results: readonly ToolResult[] | undefined): number {
  return (results ?? []).map((result) => textTokens(result.toolCallID) + textTokens(result.output) + 1).reduce((sum, value) => sum + value, 0)
}

/**
 * 估算工具定义及其参数 schema。
 *
 * @param tools - 工具定义列表
 * @returns 工具定义 token 数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function estimateTools(tools: readonly ModelToolDefinition[] | undefined): number {
  return (tools ?? []).map((tool) => textTokens(tool.name) + textTokens(tool.description) + jsonTokens(tool.parameters)).reduce((sum, value) => sum + value, 0)
}

/**
 * 估算工具选择字段的协议开销。
 *
 * @param choice - 工具选择策略
 * @returns 工具选择 token 数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function estimateToolChoice(tools: ModelPrompt["tools"], choice: ModelPrompt["toolChoice"]): number {
  return tools && tools.length > 0 ? textTokens(choice ?? "auto") : 0
}

/**
 * 估算附件的固定模态预算，不读取 base64 内容长度。
 *
 * @param attachments - 附件列表
 * @returns 附件 token 数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function estimateAttachments(attachments: readonly ModelInputAttachment[] | undefined): number {
  return (attachments ?? []).map((attachment) => attachmentTokens(attachment)).reduce((sum, value) => sum + value, 0)
}

/**
 * 为附件模态选择固定的本地预算。
 *
 * @param attachment - 单个附件
 * @returns 附件 token 数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function attachmentTokens(attachment: ModelInputAttachment): number {
  // 图片使用固定视觉预算，避免 base64 长度泄露到 token 估算。
  if (attachment.mime.startsWith("image/")) return IMAGE_ATTACHMENT_TOKENS
  // 音频使用独立的保守预算，供后续协议 estimator 覆盖。
  if (attachment.mime.startsWith("audio/")) return AUDIO_ATTACHMENT_TOKENS
  return FILE_ATTACHMENT_TOKENS
}

/**
 * 估算文本的本地启发式 token 数。
 *
 * @param value - 待估算文本
 * @returns 非负 token 数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function textTokens(value: string | undefined): number {
  if (!value) return 0
  return Math.max(1, Math.ceil(Array.from(replaceInlineBinary(value)).length / TOKENS_PER_TEXT_UNIT))
}

/**
 * 估算 JSON 可见结构的文本 token 数。
 *
 * @param value - JSON 结构
 * @returns 非负 token 数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function jsonTokens(value: unknown): number {
  return textTokens(JSON.stringify(redactInlineBinary(value)))
}

function replaceInlineBinary(value: string): string {
  const marker = value.indexOf(";base64,")
  if (value.startsWith("data:") && marker >= 0) return `${value.slice(0, marker + ";base64,".length)}<inline-binary>`
  return value
}

function redactInlineBinary(value: unknown, key?: string): unknown {
  if (typeof value === "string") {
    if (key === "base64" || key === "data") return "<inline-binary>"
    return replaceInlineBinary(value)
  }
  if (Array.isArray(value)) return value.map((entry) => redactInlineBinary(entry))
  if (!value || typeof value !== "object") return value
  return Object.fromEntries(Object.entries(value).map(([entryKey, entry]) => [entryKey, redactInlineBinary(entry, entryKey)]))
}

/**
 * 创建空的安全分项。
 *
 * @returns 全部为零的分项
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function emptyBreakdown(): NexumContextTokenBreakdown {
  return {
    messages: 0,
    reasoning: 0,
    toolCalls: 0,
    toolResults: 0,
    tools: 0,
    attachments: 0,
    toolChoice: 0,
    protocolOverhead: 0,
  }
}

/**
 * 合并两组安全分项。
 *
 * @param total - 当前累计值
 * @param current - 当前消息值
 * @returns 合并后的分项
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function addBreakdown(
  total: NexumContextTokenBreakdown,
  current: NexumContextTokenBreakdown,
): NexumContextTokenBreakdown {
  return {
    messages: total.messages + current.messages,
    reasoning: total.reasoning + current.reasoning,
    toolCalls: total.toolCalls + current.toolCalls,
    toolResults: total.toolResults + current.toolResults,
    tools: total.tools + current.tools,
    attachments: total.attachments + current.attachments,
    toolChoice: total.toolChoice + current.toolChoice,
    protocolOverhead: total.protocolOverhead + current.protocolOverhead,
  }
}

/**
 * 计算安全分项的总 token 数。
 *
 * @param breakdown - 安全分项
 * @returns 总 token 数
 * @author lvdaxianer@yeah.net
 * @date 2026-12-14
 */
function sumBreakdown(breakdown: NexumContextTokenBreakdown): number {
  return Object.values(breakdown).reduce((sum, value) => sum + value, 0)
}

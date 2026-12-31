/**
 * Nexum Integration 的 Chat Completions 协议实现。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */

import type {
  ModelChunk,
  ModelInputAttachment,
  ModelMessage,
  ModelPort,
  ModelPrompt,
  ModelToolCall,
  NexumModelSnapshot,
  NexumModelErrorCode,
  NexumModelErrorDetails,
  NexumModelUsage,
  NexumModelProtocol,
  NexumModelProtocolOptions,
  NexumContextTokenEstimate,
} from "@nexum/core"
import { createHash } from "node:crypto"
import {
  NEXUM_DEFAULT_MODEL_ADAPTER_ID,
  NEXUM_DEFAULT_MODEL_PRESET_ID,
  NEXUM_DEFAULT_MODEL_PROTOCOL,
  NexumModelError,
  isModelImageAttachment,
} from "@nexum/core"
import { estimateSerializedNexumPrompt, prepareNexumPromptForSerialization } from "./model-adapters/context-token-estimator.ts"

/**
 * Chat Completions 协议创建 ModelPort 时的运行时依赖。
 */
export type ChatCompletionsModelPortOptions = NexumModelProtocolOptions

/**
 * 可替换的标准 HTTP fetch 端口。
 */
export type { NexumFetch, NexumModelErrorCode } from "@nexum/core"

/**
 * 流式响应中按 index 逐步组装的工具调用。
 */
interface PendingToolCall {
  id: string
  name: string
  arguments: string
}

/**
 * 创建只访问一个活动 Base URL 的 ModelPort。
 *
 * 请求始终带 `stream: true`；上游按 SSE 推送时逐增量产出文本，
 * 忽略流式选项、直接返回 JSON 的网关走非流式解析兜底。
 *
 * @param options - 模型配置和可替换 fetch 实现
 * @returns Chat Completions 模型端口
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
export function createChatCompletionsModelPort(options: ChatCompletionsModelPortOptions): ModelPort {
  const fetcher = options.fetch ?? fetch

  return {
    estimateContextTokens: estimateChatCompletionsContextTokens,
    async *prompt(input) {
      const modelID = options.modelID ?? input.modelSnapshot?.modelID
      const config = modelID ? await options.config.getById(modelID) : await options.config.get()
      if (!config) throw new NexumModelError("not_configured", "模型尚未配置")
      if (config.protocol !== NEXUM_DEFAULT_MODEL_PROTOCOL) {
        throw new NexumModelError("unavailable", "模型配置未使用 Chat Completions 协议")
      }
      if (input.modelSnapshot && !matchesModelSnapshot(config, input.modelSnapshot)) {
        throw new NexumModelError("not_configured", "Session 固定的模型配置当前不可用")
      }

      const credential = await options.config.resolveCredential(modelID)
      const headers: Record<string, string> = {
        accept: "application/json",
        "content-type": "application/json",
      }
      if (credential) headers.authorization = `Bearer ${credential}`

      const requestBody = JSON.stringify(createChatCompletionBody(config.model, input))
      const requestBytes = new TextEncoder().encode(requestBody).byteLength
      let response: Response
      try {
        response = await fetcher(`${config.baseUrl}/chat/completions`, {
          method: "POST",
          headers,
          body: requestBody,
          signal: input.signal,
        })
      } catch (error) {
        if (input.signal?.aborted) {
          throw new NexumModelError("timeout", "模型请求已取消", {
            phase: "fetch",
            errorName: safeErrorName(error),
            requestBytes,
          })
        }
        throw new NexumModelError("network_error", "模型服务不可达", {
          phase: "fetch",
          errorName: safeErrorName(error),
          requestBytes,
        })
      }

      const providerRequestID = readProviderRequestID(response)
      if (response.status === 401 || response.status === 403) {
        throw new NexumModelError("authentication_failed", "模型认证失败", {
          status: response.status,
          ...(providerRequestID ? { providerRequestID } : {}),
        })
      }
      if (!response.ok) {
        const error = await readResponseError(response, credential)
        const retryAfterMs = readRetryAfterMs(response)
        const code = classifyResponseError(response.status, error.detail)
        throw new NexumModelError(
          code,
          modelErrorMessage(code),
          {
            status: response.status,
            ...(error.providerCode ? { providerCode: error.providerCode } : {}),
            ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
            ...(providerRequestID ? { providerRequestID } : {}),
          },
        )
      }

      if (isEventStream(response)) {
        try {
          yield* readStreamedModelResult(response, input.signal, { requestBytes, providerRequestID })
        } catch (error) {
          throw enrichModelError(error, { phase: "stream", requestBytes, ...(providerRequestID ? { providerRequestID } : {}) })
        }
        return
      }

      let result: ModelResult
      try {
        result = await readModelResult(response)
      } catch (error) {
        throw enrichModelError(error, { phase: "response", requestBytes, ...(providerRequestID ? { providerRequestID } : {}) })
      }
      if (result.reasoningContent !== undefined) {
        yield { type: "reasoning", reasoningContent: result.reasoningContent }
      }
      if (result.content !== undefined) yield { type: "text", content: result.content }
      if (result.toolCalls.length > 0) {
        yield toolCallChunk(result.toolCalls, result.reasoningContent, result.usage)
        return
      }
      yield {
        type: "completed",
        ...(result.finishReason ? { finishReason: result.finishReason } : {}),
        ...(result.usage ? { usage: result.usage } : {}),
      }
    },
  }
}

/**
 * 创建可注册到 Core 协议表的 Chat Completions 实现。
 */
export function createChatCompletionsProtocol(): NexumModelProtocol {
  return {
    id: NEXUM_DEFAULT_MODEL_PROTOCOL,
    estimateContextTokens: estimateChatCompletionsContextTokens,
    createModelPort: createChatCompletionsModelPort,
  }
}

/** 估算 Chat Completions serializer 实际发送的本地 prompt。 */
export function estimateChatCompletionsContextTokens(input: ModelPrompt): NexumContextTokenEstimate {
  const prompt = prepareNexumPromptForSerialization(input)
  return estimateSerializedNexumPrompt(input, createChatCompletionBody("", prompt))
}

function matchesModelSnapshot(
  config: {
    readonly id?: string
    readonly adapterID?: string
    readonly presetID?: string
    readonly kind?: string
    readonly modelType?: string
    readonly inputModalities?: readonly string[]
    readonly outputModalities?: readonly string[]
    readonly capabilities?: readonly string[]
    readonly protocol?: string
    readonly baseUrl: string
    readonly model: string
    readonly contextWindow?: number
    readonly maxOutputTokens?: number
  },
  snapshot: NexumModelSnapshot,
): boolean {
  if (config.id !== snapshot.modelID || config.kind !== snapshot.kind) return false
  if ((snapshot.protocol ?? NEXUM_DEFAULT_MODEL_PROTOCOL) !== (config.protocol ?? NEXUM_DEFAULT_MODEL_PROTOCOL)) {
    return false
  }
  if (snapshot.adapterID !== undefined && snapshot.adapterID !== (config.adapterID ?? NEXUM_DEFAULT_MODEL_ADAPTER_ID)) return false
  if (snapshot.presetID !== undefined && snapshot.presetID !== (config.presetID ?? NEXUM_DEFAULT_MODEL_PRESET_ID)) return false
  if (snapshot.modelType !== undefined && snapshot.modelType !== (config.modelType ?? (config.kind === "multimodal" ? "multimodal-generation" : "text-generation"))) return false
  if (`sha256:${currentModelConfigDigest(config)}` === snapshot.configDigest) return true
  if (`sha256:${previousModelConfigDigest(config)}` === snapshot.configDigest) return true
  return snapshot.protocol === undefined && `sha256:${legacyModelConfigDigest(config)}` === snapshot.configDigest
}

function currentModelConfigDigest(
  config: {
    readonly id?: string
    readonly adapterID?: string
    readonly presetID?: string
    readonly modelType?: string
    readonly inputModalities?: readonly string[]
    readonly outputModalities?: readonly string[]
    readonly kind?: string
    readonly capabilities?: readonly string[]
    readonly protocol?: string
    readonly baseUrl: string
    readonly model: string
    readonly contextWindow?: number
    readonly maxOutputTokens?: number
  },
): string {
  return createHash("sha256").update(JSON.stringify({
    id: config.id,
    adapterID: config.adapterID ?? NEXUM_DEFAULT_MODEL_ADAPTER_ID,
    presetID: config.presetID ?? NEXUM_DEFAULT_MODEL_PRESET_ID,
    protocol: config.protocol,
    kind: config.kind,
    modelType: config.modelType ?? (config.kind === "multimodal" ? "multimodal-generation" : "text-generation"),
    inputModalities: [...(config.inputModalities ?? (config.kind === "multimodal" ? ["text", "image"] : ["text"]))].sort(),
    outputModalities: [...(config.outputModalities ?? ["text"])].sort(),
    capabilities: [...(config.capabilities ?? [])].sort(),
    baseUrl: config.baseUrl,
    model: config.model,
    contextWindow: config.contextWindow,
    maxOutputTokens: config.maxOutputTokens,
  })).digest("hex")
}

function previousModelConfigDigest(config: {
  readonly id?: string
  readonly kind?: string
  readonly capabilities?: readonly string[]
  readonly protocol?: string
  readonly baseUrl: string
  readonly model: string
}): string {
  return createHash("sha256").update(JSON.stringify({
    id: config.id,
    protocol: config.protocol,
    kind: config.kind,
    capabilities: [...(config.capabilities ?? [])].sort(),
    baseUrl: config.baseUrl,
    model: config.model,
  })).digest("hex")
}

function legacyModelConfigDigest(config: {
  readonly id?: string
  readonly kind?: string
  readonly capabilities?: readonly string[]
  readonly baseUrl: string
  readonly model: string
}): string {
  return createHash("sha256").update(JSON.stringify({
    id: config.id,
    kind: config.kind,
    capabilities: [...(config.capabilities ?? [])].sort(),
    baseUrl: config.baseUrl,
    model: config.model,
  })).digest("hex")
}

interface ResponseError {
  readonly detail: string
  readonly providerCode?: string
}

async function readResponseError(response: Response, credential: string | undefined): Promise<ResponseError> {
  const body = await response.text().catch(() => "")
  if (!body) return { detail: "" }
  const sanitizedBody = credential ? body.replaceAll(credential, "[redacted]") : body
  const detail = sanitizedBody
    .replaceAll(/Bearer\s+[^\s"']+/gi, "Bearer [redacted]")
    .replaceAll(/\s+/g, " ")
    .trim()
    .slice(0, 240)
  const providerCode = readProviderCode(body)
  return { detail, ...(providerCode ? { providerCode } : {}) }
}

/**
 * 从 Chat Completions 错误 JSON 中读取不含凭据的供应商错误码。
 *
 * @param body - 上游原始错误体
 * @returns 供应商错误码，无法解析时返回 undefined
 */
function readProviderCode(body: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(body)
    if (!isRecord(parsed)) return undefined
    const error = isRecord(parsed.error) ? parsed.error : parsed
    return typeof error.code === "string" ? safeDiagnosticIdentifier(error.code) : undefined
  } catch {
    return undefined
  }
}

function readProviderRequestID(response: Response): string | undefined {
  const requestID = ["x-request-id", "x-oneapi-request-id", "request-id"]
    .map((name) => response.headers.get(name)?.trim())
    .find((value): value is string => Boolean(value))
  return requestID ? safeDiagnosticIdentifier(requestID) : undefined
}

function safeErrorName(error: unknown): string {
  if (error instanceof Error && error.name) return safeDiagnosticIdentifier(error.name) ?? "Error"
  return safeDiagnosticIdentifier(typeof error) ?? "UnknownError"
}

/**
 * 校验可公开的 provider 标识符。
 *
 * @param value - 待校验的字符串
 * @returns 安全标识符或 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function safeDiagnosticIdentifier(value: string): string | undefined {
  return /^[A-Za-z0-9._:-]{1,128}$/.test(value) && !/(authorization|cookie|password|secret|token|api[-_]?key|bearer)/i.test(value)
    ? value
    : undefined
}

/**
 * 返回稳定的模型错误消息，禁止使用 provider 原始文本。
 *
 * @param code - 模型错误码
 * @returns 稳定中文错误消息
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function modelErrorMessage(code: NexumModelErrorCode): string {
  if (code === "authentication_failed") return "模型认证失败"
  if (code === "network_error") return "模型服务不可达"
  if (code === "timeout") return "模型请求已取消"
  if (code === "rate_limited") return "模型服务请求受到限流"
  if (code === "upstream_error") return "模型服务暂时不可用"
  if (code === "invalid_request") return "模型请求无效"
  if (code === "context_overflow") return "模型上下文已超出限制"
  if (code === "invalid_response") return "模型响应格式无效"
  return "模型错误"
}

/**
 * 为适配器异常补充阶段和安全 diagnostics。
 *
 * @param error - 原始异常
 * @param details - 适配器安全 diagnostics
 * @returns 带稳定消息和详情的模型错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function enrichModelError(error: unknown, details: NexumModelErrorDetails): NexumModelError {
  if (error instanceof NexumModelError) {
    return new NexumModelError(error.code, modelErrorMessage(error.code), { ...error.details, ...details })
  }
  return new NexumModelError("invalid_response", modelErrorMessage("invalid_response"), { errorName: safeErrorName(error), ...details })
}

/**
 * 把 HTTP 错误映射为 Core 可执行重试策略的稳定错误码。
 *
 * @param status - 上游 HTTP 状态码
 * @param detail - 已脱敏的错误摘要
 * @returns 稳定模型错误码
 */
function classifyResponseError(status: number, detail: string): NexumModelErrorCode {
  if (isContextOverflowResponse(status, detail)) return "context_overflow"
  if (status === 408 || status === 504) return "timeout"
  if (status === 429) return "rate_limited"
  if (status >= 500) return "upstream_error"
  return "invalid_request"
}

/**
 * 解析 Retry-After 的秒数或 HTTP 日期格式。
 *
 * @param response - 上游 HTTP 响应
 * @returns 等待毫秒数，缺失或无效时返回 undefined
 */
function readRetryAfterMs(response: Response): number | undefined {
  const value = response.headers.get("retry-after")?.trim()
  if (!value) return undefined
  const seconds = Number(value)
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1_000)
  const timestamp = Date.parse(value)
  if (Number.isNaN(timestamp)) return undefined
  return Math.max(0, timestamp - Date.now())
}

/**
 * 判断上游错误是否明确表示上下文窗口不足。
 *
 * @param status - 上游 HTTP 状态码
 * @param detail - 已脱敏的上游错误摘要
 * @returns 是否属于上下文窗口错误
 */
function isContextOverflowResponse(status: number, detail: string): boolean {
  if (status === 413) return true
  if (status !== 400 && status !== 422) return false
  return /context|token|maximum.{0,12}(length|limit)|too long/i.test(detail)
}

function createChatCompletionBody(model: string, input: ModelPrompt): Record<string, unknown> {
  const messages = input.messages?.map(serializeMessage) ?? [
    {
      role: "user",
      content: serializeUserContent(input.text, input.attachments),
    },
    ...(input.toolResults ?? []).map((result, index) => ({
      role: "tool",
      tool_call_id: result.toolCallID ?? `tool-result-${index + 1}`,
      content: result.output,
    })),
  ]
  return {
    model,
    stream: true,
    messages,
    ...(input.tools && input.tools.length > 0
      ? {
          tools: input.tools.map((tool) => ({
            type: "function",
            function: {
              name: tool.name,
              description: tool.description,
              parameters: tool.parameters,
            },
          })),
          tool_choice: input.toolChoice ?? "auto",
        }
      : {}),
  }
}

function serializeMessage(message: ModelMessage): Record<string, unknown> {
  if (message.role === "system") return { role: "system", content: message.content }
  if (message.role === "user") return { role: "user", content: serializeUserContent(message.content, message.attachments) }
  if (message.role === "tool") {
    return { role: "tool", tool_call_id: message.toolCallID, content: message.content }
  }
  return {
    role: "assistant",
    ...(message.content !== undefined ? { content: message.content } : { content: null }),
    ...(message.reasoningContent !== undefined ? { reasoning_content: message.reasoningContent } : {}),
    ...(message.toolCalls
      ? {
          tool_calls: message.toolCalls.map((toolCall) => ({
            id: toolCall.id,
            type: "function",
            function: { name: toolCall.name, arguments: JSON.stringify(toolCall.input) },
          })),
        }
      : {}),
  }
}

function serializeUserContent(text: string, attachments?: readonly ModelInputAttachment[]) {
  if (!attachments || attachments.length === 0) return text
  requireImageAttachments(attachments)
  return [
    { type: "text", text },
    ...attachments.map((attachment) => ({
      type: "image_url",
      image_url: { url: `data:${attachment.mime};base64,${attachment.base64}` },
    })),
  ]
}

function requireImageAttachments(attachments: readonly ModelInputAttachment[]): void {
  if (attachments.some((attachment) => !isModelImageAttachment(attachment))) {
    throw new NexumModelError("multimodal_unsupported", "当前模型不支持通用文件附件")
  }
}

function isEventStream(response: Response): boolean {
  return response.headers.get("content-type")?.includes("text/event-stream") ?? false
}

function toolCallChunk(
  toolCalls: readonly ModelToolCall[],
  reasoningContent?: string,
  usage?: NexumModelUsage,
): ModelChunk {
  const first = toolCalls[0]
  return {
    type: "tool-call",
    toolCalls,
    ...(reasoningContent !== undefined ? { reasoningContent } : {}),
    ...(usage ? { usage } : {}),
    ...(toolCalls.length === 1 && first
      ? { toolCallID: first.id, toolName: first.name, toolInput: first.input }
      : {}),
  }
}

/**
 * 从 Chat Completions SSE 响应中逐增量产出文本。
 *
 * 文本 delta 即时 yield；工具调用 delta 按 index 累积，
 * 在 `[DONE]` 或流结束时组装成单个 tool-call chunk 产出。
 *
 * @param response - 已确认状态码的流式模型响应
 * @returns 模型增量序列
 * @author lvdaxianer@yeah.net
 * @date 2026-11-21
 */
async function* readStreamedModelResult(
  response: Response,
  signal?: AbortSignal,
  diagnostics?: { readonly requestBytes: number; readonly providerRequestID?: string },
): AsyncGenerator<ModelChunk, void> {
  if (!response.body) throw new NexumModelError("invalid_response", "模型响应格式无效")
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const pending = new Map<number, PendingToolCall>()
  let reasoningContent = ""
  let buffer = ""
  let sawPayload = false
  let finished = false
  let finishReason: string | undefined
  let usage: NexumModelUsage | undefined
  let aborted = signal?.aborted ?? false
  const onAbort = () => {
    aborted = true
    void reader.cancel().catch(() => {})
  }
  signal?.addEventListener("abort", onAbort, { once: true })
  try {
    while (!finished) {
      if (aborted || signal?.aborted) throw new NexumModelError("timeout", "模型请求已取消")
      let read: Awaited<ReturnType<typeof reader.read>>
      try {
        read = await reader.read()
      } catch (error) {
        if (aborted || signal?.aborted) throw new NexumModelError("timeout", "模型请求已取消")
        throw new NexumModelError("network_error", "模型流读取失败", {
          phase: "stream",
          errorName: safeErrorName(error),
          ...(diagnostics?.requestBytes !== undefined ? { requestBytes: diagnostics.requestBytes } : {}),
          ...(diagnostics?.providerRequestID ? { providerRequestID: diagnostics.providerRequestID } : {}),
        })
      }
      if (aborted || signal?.aborted) throw new NexumModelError("timeout", "模型请求已取消")
      finished = read.done
      buffer += decoder
        .decode(read.value, { stream: !read.done })
        .replaceAll("\r\n", "\n")
        .replaceAll("\r", "\n")
      if (read.done) buffer += "\n"
      let boundary = buffer.indexOf("\n\n")
      while (boundary >= 0) {
        const block = buffer.slice(0, boundary)
        buffer = buffer.slice(boundary + 2)
        boundary = buffer.indexOf("\n\n")
        for (const payload of streamDataPayloads(block)) {
          sawPayload = true
          if (payload === "[DONE]") {
            finished = true
            break
          }
          const parsed = parseStreamPayload(payload)
          const streamedUsage = parseUsage(parsed.usage)
          if (streamedUsage) usage = streamedUsage
          const streamedFinishReason = streamFinishReason(parsed)
          if (streamedFinishReason !== undefined) finishReason = streamedFinishReason
          const delta = streamDelta(parsed)
          const reasoning = delta?.reasoning_content
          if (typeof reasoning === "string" && reasoning) {
            reasoningContent += reasoning
            yield { type: "reasoning", reasoningContent: reasoning }
          }
          const text = deltaText(delta)
          if (text) yield { type: "text", content: text }
          accumulateToolCallDeltas(delta, pending)
        }
      }
    }
  } finally {
    signal?.removeEventListener("abort", onAbort)
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
  if (aborted || signal?.aborted) throw new NexumModelError("timeout", "模型请求已取消")
  const toolCalls = resolvePendingToolCalls(pending)
  if (toolCalls.length > 0) {
    yield toolCallChunk(toolCalls, reasoningContent, usage)
    return
  }
  if (!sawPayload) throw new NexumModelError("invalid_response", "模型响应格式无效")
  yield { type: "completed", ...(finishReason ? { finishReason } : {}), ...(usage ? { usage } : {}) }
}

/**
 * 提取一个 SSE 事件块中的全部 data 负载。
 */
function streamDataPayloads(block: string): string[] {
  return block
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trimStart())
}

function parseStreamPayload(payload: string): Record<string, unknown> {
  let parsed: unknown
  try {
    parsed = JSON.parse(payload)
  } catch (error) {
    throw new NexumModelError("invalid_response", modelErrorMessage("invalid_response"), { errorName: safeErrorName(error) })
  }
  if (!isRecord(parsed)) throw new NexumModelError("invalid_response", "模型响应格式无效")
  return parsed
}

/**
 * 读取 chunk 的第一个 choices 项的 delta；心跳或无 choices 的负载返回 undefined。
 */
function streamDelta(chunk: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!Array.isArray(chunk.choices) || chunk.choices.length === 0) return undefined
  const first = chunk.choices[0]
  return isRecord(first) && isRecord(first.delta) ? first.delta : undefined
}

/**
 * 提取一个 SSE 事件块中的完成原因，用于识别输出被模型截断。
 *
 * @param chunk - 解析后的 SSE 事件
 * @returns 模型完成原因
 */
function streamFinishReason(chunk: Record<string, unknown>): string | undefined {
  if (!Array.isArray(chunk.choices) || chunk.choices.length === 0) return undefined
  const first = chunk.choices[0]
  if (!isRecord(first)) return undefined
  return typeof first.finish_reason === "string" ? first.finish_reason : undefined
}

function deltaText(delta: Record<string, unknown> | undefined): string {
  const content = delta?.content
  return typeof content === "string" ? content : ""
}

/**
 * 按 index 累积流式工具调用碎片，id/name/arguments 都可能分片到达。
 */
function accumulateToolCallDeltas(
  delta: Record<string, unknown> | undefined,
  pending: Map<number, PendingToolCall>,
): void {
  if (!delta || !Array.isArray(delta.tool_calls)) return
  for (const raw of delta.tool_calls) {
    if (!isRecord(raw)) continue
    const index = typeof raw.index === "number" ? raw.index : 0
    const fn = isRecord(raw.function) ? raw.function : undefined
    const current = pending.get(index) ?? { id: "", name: "", arguments: "" }
    if (typeof raw.id === "string") current.id += raw.id
    if (typeof fn?.name === "string") current.name += fn.name
    if (typeof fn?.arguments === "string") current.arguments += fn.arguments
    pending.set(index, current)
  }
}

function resolvePendingToolCalls(pending: Map<number, PendingToolCall>): ModelToolCall[] {
  return [...pending.entries()].sort((left, right) => left[0] - right[0]).map(([, value]) => parsePendingToolCall(value))
}

function parsePendingToolCall(value: PendingToolCall): ModelToolCall {
  if (!value.id || !value.name) throw new NexumModelError("invalid_response", "模型工具调用格式无效")
  let input: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(value.arguments || "{}")
    if (!isRecord(parsed)) throw new Error()
    input = parsed
  } catch {
    throw new NexumModelError("invalid_response", "模型工具调用参数无效")
  }
  return { id: value.id, name: value.name, input }
}

interface ModelResult {
  readonly content?: string
  readonly reasoningContent?: string
  readonly finishReason?: string
  readonly toolCalls: readonly ModelToolCall[]
  readonly usage?: NexumModelUsage
}

async function readModelResult(response: Response): Promise<ModelResult> {
  let body: unknown
  try {
    body = await response.json()
  } catch (error) {
    throw new NexumModelError("invalid_response", modelErrorMessage("invalid_response"), { errorName: safeErrorName(error) })
  }
  if (!isRecord(body) || !Array.isArray(body.choices)) {
    throw new NexumModelError("invalid_response", "模型响应格式无效")
  }
  const first = body.choices[0]
  if (!isRecord(first) || !isRecord(first.message)) {
    throw new NexumModelError("invalid_response", "模型响应格式无效")
  }
  const content = typeof first.message.content === "string" ? first.message.content : undefined
  const reasoningContent =
    typeof first.message.reasoning_content === "string" ? first.message.reasoning_content : undefined
  const finishReason = typeof first.finish_reason === "string" ? first.finish_reason : undefined
  const usage = parseUsage(body.usage)
  const rawToolCalls = first.message.tool_calls
  if (rawToolCalls === undefined) return { content, reasoningContent, finishReason, toolCalls: [], ...(usage ? { usage } : {}) }
  if (!Array.isArray(rawToolCalls)) throw new NexumModelError("invalid_response", "模型工具调用格式无效")

  const toolCalls = rawToolCalls.map(parseToolCall)
  return { content, reasoningContent, finishReason, toolCalls, ...(usage ? { usage } : {}) }
}

function parseUsage(value: unknown): NexumModelUsage | undefined {
  if (!isRecord(value)) return undefined
  const promptTokens = boundedTokenCount(value.prompt_tokens)
  const completionTokens = boundedTokenCount(value.completion_tokens)
  const totalTokens = boundedTokenCount(value.total_tokens)
  const estimatedCost = boundedCost(value.estimated_cost)
  const currency = typeof value.currency === "string" && /^[A-Za-z]{3}$/.test(value.currency) ? value.currency : undefined
  if (promptTokens === undefined && completionTokens === undefined && totalTokens === undefined && estimatedCost === undefined) {
    return undefined
  }
  return {
    ...(promptTokens !== undefined ? { promptTokens } : {}),
    ...(completionTokens !== undefined ? { completionTokens } : {}),
    ...(totalTokens !== undefined ? { totalTokens } : {}),
    ...(estimatedCost !== undefined ? { estimatedCost } : {}),
    ...(currency ? { currency: currency.toUpperCase() } : {}),
  }
}

function boundedTokenCount(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 100_000_000) return undefined
  return value
}

function boundedCost(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1_000_000) return undefined
  return Math.round(value * 1_000_000) / 1_000_000
}

function parseToolCall(rawToolCall: unknown): ModelToolCall {
  if (!isRecord(rawToolCall) || typeof rawToolCall.id !== "string" || !isRecord(rawToolCall.function)) {
    throw new NexumModelError("invalid_response", "模型工具调用格式无效")
  }
  if (typeof rawToolCall.function.name !== "string") {
    throw new NexumModelError("invalid_response", "模型工具调用名称无效")
  }
  const rawArguments = rawToolCall.function.arguments
  try {
    const input: unknown = typeof rawArguments === "string" ? JSON.parse(rawArguments) : rawArguments
    if (!isRecord(input)) throw new Error()
    return { id: rawToolCall.id, name: rawToolCall.function.name, input }
  } catch {
    throw new NexumModelError("invalid_response", "模型工具调用参数无效")
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

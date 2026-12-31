/** OpenAI Responses API 的协议适配器。 */

import { createHash } from "node:crypto"
import type {
  ModelChunk,
  ModelInputAttachment,
  ModelMessage,
  ModelPort,
  ModelPrompt,
  NexumModelProtocol,
  NexumModelProtocolOptions,
  NexumModelSnapshot,
  NexumModelUsage,
  NexumContextTokenEstimate,
  NexumModelErrorCode,
  NexumModelErrorDetails,
} from "@nexum/core"
import {
  NEXUM_DEFAULT_MODEL_ADAPTER_ID,
  NEXUM_DEFAULT_MODEL_PRESET_ID,
  NEXUM_DEFAULT_MODEL_PROTOCOL,
  NexumModelError,
  isModelImageAttachment,
} from "@nexum/core"
import { estimateSerializedNexumPrompt, prepareNexumPromptForSerialization } from "./context-token-estimator.ts"

export const NEXUM_RESPONSES_PROTOCOL = "responses" as const
export type ResponsesModelPortOptions = NexumModelProtocolOptions
export type { NexumFetch, NexumModelErrorCode } from "@nexum/core"

export function createResponsesModelPort(options: ResponsesModelPortOptions): ModelPort {
  const fetcher = options.fetch ?? fetch
  return {
    estimateContextTokens: estimateResponsesContextTokens,
    async *prompt(input) {
      const modelID = options.modelID ?? input.modelSnapshot?.modelID
      const config = modelID ? await options.config.getById(modelID) : await options.config.get()
      if (!config) throw new NexumModelError("not_configured", "模型尚未配置")
      if (config.protocol !== NEXUM_RESPONSES_PROTOCOL) throw new NexumModelError("unavailable", "模型配置未使用 Responses 协议")
      if (input.modelSnapshot && !matchesModelSnapshot(config, input.modelSnapshot)) {
        throw new NexumModelError("not_configured", "Session 固定的模型配置当前不可用")
      }
      const credential = await options.config.resolveCredential(modelID)
      const requestBody = JSON.stringify(createResponsesBody(config.model, input))
      const requestBytes = new TextEncoder().encode(requestBody).byteLength
      let response: Response
      try {
        response = await fetcher(`${config.baseUrl.replace(/\/$/, "")}/responses`, {
          method: "POST",
          headers: { accept: "application/json", "content-type": "application/json", ...(credential ? { authorization: `Bearer ${credential}` } : {}) },
          body: requestBody,
          signal: input.signal,
        })
      } catch (error) {
        if (error instanceof NexumModelError) throw error
        const details = { phase: "fetch" as const, errorName: safeErrorName(error), requestBytes }
        if (input.signal?.aborted) throw new NexumModelError("timeout", "模型请求已取消", details)
        throw new NexumModelError("network_error", "模型服务不可达", details)
      }
      const providerRequestID = readProviderRequestID(response)
      if (response.status === 401 || response.status === 403) {
        throw new NexumModelError("authentication_failed", "模型认证失败", {
          status: response.status,
          ...(providerRequestID ? { providerRequestID } : {}),
        })
      }
      if (!response.ok) throw await responsesError(response, credential, requestBytes, providerRequestID)
      if (isEventStream(response)) {
        try {
          yield* readResponsesStream(response, credential, input.signal)
        } catch (error) {
          throw enrichModelError(error, { phase: "stream", requestBytes, ...(providerRequestID ? { providerRequestID } : {}) }, "network_error")
        }
        return
      }
      try {
        yield* readResponsesResult(await response.json() as unknown)
      } catch (error) {
        throw enrichModelError(error, { phase: "response", requestBytes, ...(providerRequestID ? { providerRequestID } : {}) })
      }
    },
  }
}

export function createResponsesProtocol(): NexumModelProtocol {
  return {
    id: NEXUM_RESPONSES_PROTOCOL,
    estimateContextTokens: estimateResponsesContextTokens,
    createModelPort: createResponsesModelPort,
  }
}

/** 估算 Responses serializer 实际发送的本地 prompt。 */
export function estimateResponsesContextTokens(input: ModelPrompt): NexumContextTokenEstimate {
  const prompt = prepareNexumPromptForSerialization(input)
  return estimateSerializedNexumPrompt(input, createResponsesBody("", prompt))
}

function createResponsesBody(model: string, input: ModelPrompt): Record<string, unknown> {
  const messages = input.messages?.flatMap(serializeMessage) ?? [
    { role: "user", content: serializeUserContent(input.text, input.attachments) },
    ...(input.toolResults ?? []).map((result) => ({ type: "function_call_output", call_id: result.toolCallID, output: result.output })),
  ]
  const previousResponseID = input.messages?.findLast((message) => message.role === "assistant")?.replayState?.responseID
  return {
    model,
    stream: true,
    input: messages,
    ...(typeof previousResponseID === "string" ? { previous_response_id: previousResponseID } : {}),
    ...(input.tools && input.tools.length > 0
      ? { tools: input.tools.map((tool) => ({ type: "function", name: tool.name, description: tool.description, parameters: tool.parameters })), tool_choice: input.toolChoice ?? "auto" }
      : {}),
  }
}

function serializeMessage(message: ModelMessage): readonly Record<string, unknown>[] {
  if (message.role === "system") return [{ role: "system", content: message.content }]
  if (message.role === "user") return [{ role: "user", content: serializeUserContent(message.content, message.attachments) }]
  if (message.role === "tool") return [{ type: "function_call_output", call_id: message.toolCallID, output: message.content }]
  return [
    {
      role: "assistant",
      content: message.content !== undefined ? [{ type: "output_text", text: message.content }] : [],
      ...(message.reasoningContent !== undefined ? { reasoning: [{ type: "summary_text", text: message.reasoningContent }] } : {}),
    },
    ...(message.toolCalls ?? []).map((call) => ({ type: "function_call", call_id: call.id, name: call.name, arguments: JSON.stringify(call.input) })),
  ]
}

function serializeUserContent(text: string, attachments?: readonly ModelInputAttachment[]): string | readonly Record<string, unknown>[] {
  if (!attachments || attachments.length === 0) return text
  if (attachments.some((attachment) => !isModelImageAttachment(attachment))) {
    throw new NexumModelError("multimodal_unsupported", "当前模型不支持通用文件附件")
  }
  return [{ type: "input_text", text }, ...attachments.map((attachment) => ({ type: "input_image", image_url: `data:${attachment.mime};base64,${attachment.base64}` }))]
}

async function* readResponsesResult(value: unknown): AsyncGenerator<ModelChunk, void> {
  if (!isRecord(value) || !Array.isArray(value.output)) {
    throw new NexumModelError("invalid_response", modelErrorMessage("invalid_response"))
  }
  const output = value.output
  for (const item of output) {
    if (!isRecord(item)) continue
    if (item.type === "reasoning") {
      const text = readSummaryText(item.summary)
      if (text) yield { type: "reasoning", reasoningContent: text }
      continue
    }
    if (item.type === "message") {
      const text = readOutputText(item.content)
      if (text) yield { type: "text", content: text }
      continue
    }
    if (item.type === "function_call" && typeof item.call_id === "string" && typeof item.name === "string") {
      yield { type: "tool-call", toolCallID: item.call_id, toolName: item.name, toolInput: parseToolArguments(item.arguments) }
    }
  }
  const usage = readUsage(isRecord(value) ? value.usage : undefined)
  const replayState = readReplayState(isRecord(value) ? value.id : undefined)
  yield { type: "completed", finishReason: typeof (isRecord(value) ? value.status : undefined) === "string" ? (value as { status: string }).status : "completed", ...(usage ? { usage } : {}), ...(replayState ? { replayState } : {}) }
}

async function* readResponsesStream(response: Response, credential: string | undefined, signal: AbortSignal | undefined): AsyncGenerator<ModelChunk, void> {
  const reader = response.body?.getReader()
  if (!reader) throw new NexumModelError("invalid_response", "Responses 流响应缺少正文")
  const decoder = new TextDecoder()
  let buffer = ""
  let eventName: string | undefined
  const toolCalls = new Map<string, { callID: string; name: string; arguments: string }>()
  let terminated = false
  let sawPayload = false
  let aborted = signal?.aborted ?? false
  const onAbort = () => {
    aborted = true
    void reader.cancel().catch(() => {})
  }
  signal?.addEventListener("abort", onAbort, { once: true })
  try {
    while (!terminated) {
      if (aborted || signal?.aborted) throw new NexumModelError("timeout", modelErrorMessage("timeout"), { phase: "stream" })
      let next: Awaited<ReturnType<typeof reader.read>>
      try {
        next = await reader.read()
      } catch (error) {
        if (aborted || signal?.aborted) throw new NexumModelError("timeout", modelErrorMessage("timeout"), { phase: "stream", errorName: safeErrorName(error) })
        throw new NexumModelError("network_error", modelErrorMessage("network_error"), { phase: "stream", errorName: safeErrorName(error) })
      }
      if (aborted || signal?.aborted) throw new NexumModelError("timeout", modelErrorMessage("timeout"), { phase: "stream" })
      buffer += decoder.decode(next.value ?? new Uint8Array(), { stream: !next.done })
      if (next.done) buffer += "\n"
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      for (const line of lines) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim()
          continue
        }
        if (!line.startsWith("data:")) continue
        const payload = parseJson(line.slice(5).trim())
        if (!payload) continue
        sawPayload = true
        const event = eventName ?? (typeof payload.type === "string" ? payload.type : "")
        eventName = undefined
        if (event === "response.output_text.delta") {
          if (typeof payload.delta === "string") yield { type: "text", content: payload.delta }
          continue
        }
        if (event === "response.reasoning_summary_text.delta" || event === "response.reasoning_text.delta") {
          if (typeof payload.delta === "string") yield { type: "reasoning", reasoningContent: payload.delta }
          continue
        }
        if ((event === "response.output_item.added" || event === "response.output_item.done") && isRecord(payload.item) && payload.item.type === "function_call") {
          const itemID = typeof payload.item.id === "string" ? payload.item.id : undefined
          const callID = typeof payload.item.call_id === "string" ? payload.item.call_id : itemID
          if (!callID) continue
          toolCalls.set(itemID ?? callID, { callID, name: typeof payload.item.name === "string" ? payload.item.name : "", arguments: typeof payload.item.arguments === "string" ? payload.item.arguments : "" })
          continue
        }
        if (event === "response.function_call_arguments.delta") {
          const current = toolCalls.get(typeof payload.item_id === "string" ? payload.item_id : typeof payload.call_id === "string" ? payload.call_id : "")
          if (current && typeof payload.delta === "string") current.arguments += payload.delta
          continue
        }
        if (event === "response.function_call_arguments.done") {
          const current = toolCalls.get(typeof payload.item_id === "string" ? payload.item_id : typeof payload.call_id === "string" ? payload.call_id : "")
          if (current && typeof payload.arguments === "string") current.arguments = payload.arguments
          continue
        }
        if (event === "response.completed" || event === "response.incomplete") {
          for (const call of toolCalls.values()) yield { type: "tool-call", toolCallID: call.callID, toolName: call.name, toolInput: parseToolArguments(call.arguments) }
          const responseValue = isRecord(payload.response) ? payload.response : payload
          const usage = readUsage(responseValue.usage)
          const replayState = readReplayState(responseValue.id)
          yield { type: "completed", finishReason: event === "response.incomplete" ? "incomplete" : "completed", ...(usage ? { usage } : {}), ...(replayState ? { replayState } : {}) }
          terminated = true
          break
        }
        if (event === "response.failed" || event === "error") {
          const errorPayload = isRecord(payload.error) ? payload.error : payload
          throw new NexumModelError("upstream_error", modelErrorMessage("upstream_error"), {
            phase: "stream",
            ...(typeof errorPayload.code === "string" ? { providerCode: safeDiagnosticIdentifier(errorPayload.code) } : {}),
          })
        }
      }
      if (next.done) {
        if (!terminated) {
          if (!sawPayload) throw new NexumModelError("invalid_response", "Responses 流响应格式无效")
          for (const call of toolCalls.values()) yield { type: "tool-call", toolCallID: call.callID, toolName: call.name, toolInput: parseToolArguments(call.arguments) }
          yield { type: "completed", finishReason: "completed" }
          terminated = true
        }
        break
      }
    }
  } finally {
    signal?.removeEventListener("abort", onAbort)
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

async function responsesError(response: Response, credential: string | undefined, requestBytes: number, providerRequestID: string | undefined): Promise<NexumModelError> {
  const body = await response.text().catch(() => "")
  const detail = sanitizeDetail(body, credential)
  const providerCode = readProviderCode(body)
  const retryAfter = Number(response.headers.get("retry-after"))
  const code = classifyResponsesError(response.status, detail)
  return new NexumModelError(code, modelErrorMessage(code), {
    status: response.status,
    ...(providerCode ? { providerCode } : {}),
    ...(Number.isFinite(retryAfter) && retryAfter > 0 ? { retryAfterMs: Math.min(retryAfter * 1000, 60_000) } : {}),
    requestBytes,
    ...(providerRequestID ? { providerRequestID } : {}),
  })
}

/**
 * 将 Responses HTTP 错误映射为稳定模型错误码。
 *
 * @param status - 上游 HTTP 状态码
 * @param detail - 已脱敏的错误摘要
 * @returns 稳定模型错误码
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function classifyResponsesError(status: number, detail: string): NexumModelErrorCode {
  if (status === 413 || ((status === 400 || status === 422) && /context|token|maximum.{0,12}(length|limit)|too long/i.test(detail))) {
    return "context_overflow"
  }
  if (status === 429) return "rate_limited"
  if (status === 408 || status === 504) return "timeout"
  if (status >= 500) return "upstream_error"
  return "invalid_request"
}

/**
 * 从 provider 错误体提取安全错误码。
 *
 * @param body - 上游响应体
 * @returns 安全 provider 错误码
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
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

/**
 * 读取并校验上游请求标识。
 *
 * @param response - 上游 HTTP 响应
 * @returns 安全的 provider 请求标识
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function readProviderRequestID(response: Response): string | undefined {
  const requestID = ["x-request-id", "x-oneapi-request-id", "request-id"]
    .map((name) => response.headers.get(name)?.trim())
    .find((value): value is string => Boolean(value))
  return requestID ? safeDiagnosticIdentifier(requestID) : undefined
}

function readOutputText(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined
  const text = value.filter(isRecord).filter((item) => item.type === "output_text" && typeof item.text === "string").map((item) => item.text as string).join("")
  return text || undefined
}

function readSummaryText(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined
  const text = value.filter(isRecord).filter((item) => (item.type === "summary_text" || item.type === "output_text") && typeof item.text === "string").map((item) => item.text as string).join("")
  return text || undefined
}

function readUsage(value: unknown): NexumModelUsage | undefined {
  if (!isRecord(value)) return undefined
  const promptTokens = numberValue(value.input_tokens)
  const completionTokens = numberValue(value.output_tokens)
  const totalTokens = numberValue(value.total_tokens)
  if (promptTokens === undefined && completionTokens === undefined && totalTokens === undefined) return undefined
  return { ...(promptTokens !== undefined ? { promptTokens } : {}), ...(completionTokens !== undefined ? { completionTokens } : {}), ...(totalTokens !== undefined ? { totalTokens } : {}) }
}

function readReplayState(value: unknown): Record<string, string> | undefined {
  return typeof value === "string" && value.length > 0 ? { responseID: value } : undefined
}

function parseToolArguments(value: unknown): Record<string, unknown> {
  if (typeof value !== "string") return {}
  const parsed = parseJson(value)
  return parsed && isRecord(parsed) ? parsed : {}
}

function parseJson(value: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(value)
    return isRecord(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

function sanitizeDetail(value: unknown, credential: string | undefined): string {
  const detail = String(value ?? "")
  const redacted = credential ? detail.replaceAll(credential, "[redacted]") : detail
  return redacted.replaceAll(/Bearer\s+[^\s"']+/gi, "Bearer [redacted]").replaceAll(/\s+/g, " ").trim().slice(0, 240)
}

/**
 * 读取可安全公开的异常名称。
 *
 * @param error - 原始异常
 * @returns 受限的异常名称
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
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
 * @param fallbackCode - 未知异常的稳定错误码
 * @returns 带稳定消息和详情的模型错误
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function enrichModelError(error: unknown, details: NexumModelErrorDetails, fallbackCode: NexumModelErrorCode = "invalid_response"): NexumModelError {
  if (error instanceof NexumModelError) {
    return new NexumModelError(error.code, modelErrorMessage(error.code), { ...error.details, ...details })
  }
  return new NexumModelError(fallbackCode, modelErrorMessage(fallbackCode), { errorName: safeErrorName(error), ...details })
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined
}

function isEventStream(response: Response): boolean {
  return response.headers.get("content-type")?.includes("text/event-stream") ?? false
}

function matchesModelSnapshot(config: {
  readonly id?: string
  readonly adapterID?: string
  readonly presetID?: string
  readonly protocol?: string
  readonly kind?: string
  readonly modelType?: string
  readonly inputModalities?: readonly string[]
  readonly outputModalities?: readonly string[]
  readonly capabilities?: readonly string[]
  readonly baseUrl: string
  readonly model: string
  readonly contextWindow?: number
  readonly maxOutputTokens?: number
}, snapshot: NexumModelSnapshot): boolean {
  if (config.id !== snapshot.modelID || config.kind !== snapshot.kind) return false
  if (snapshot.protocol !== undefined && snapshot.protocol !== (config.protocol ?? NEXUM_DEFAULT_MODEL_PROTOCOL)) return false
  if (snapshot.adapterID !== undefined && snapshot.adapterID !== (config.adapterID ?? NEXUM_DEFAULT_MODEL_ADAPTER_ID)) return false
  if (snapshot.presetID !== undefined && snapshot.presetID !== (config.presetID ?? NEXUM_DEFAULT_MODEL_PRESET_ID)) return false
  return `sha256:${currentDigest(config)}` === snapshot.configDigest || `sha256:${previousDigest(config)}` === snapshot.configDigest
}

function currentDigest(config: Parameters<typeof matchesModelSnapshot>[0]): string {
  return createHash("sha256").update(JSON.stringify({ id: config.id, adapterID: config.adapterID ?? NEXUM_DEFAULT_MODEL_ADAPTER_ID, presetID: config.presetID ?? NEXUM_DEFAULT_MODEL_PRESET_ID, protocol: config.protocol, kind: config.kind, modelType: config.modelType ?? "text-generation", inputModalities: [...(config.inputModalities ?? ["text"])].sort(), outputModalities: [...(config.outputModalities ?? ["text"])].sort(), capabilities: [...(config.capabilities ?? [])].sort(), baseUrl: config.baseUrl, model: config.model, contextWindow: config.contextWindow, maxOutputTokens: config.maxOutputTokens })).digest("hex")
}

function previousDigest(config: Parameters<typeof matchesModelSnapshot>[0]): string {
  return createHash("sha256").update(JSON.stringify({ id: config.id, protocol: config.protocol, kind: config.kind, capabilities: [...(config.capabilities ?? [])].sort(), baseUrl: config.baseUrl, model: config.model })).digest("hex")
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

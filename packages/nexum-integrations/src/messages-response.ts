/**
 * Messages 非流式响应解析。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */

import type { ModelChunk, ModelReplayState, ModelToolCall, NexumModelUsage } from "@nexum/core"
import { NexumModelError } from "@nexum/core"
import {
  boundedTokenCount,
  createReplayState,
  createUsage,
  invalidMessagesResponse,
  isRecord,
  toolCallChunk,
} from "./messages-helpers.ts"

export async function* readMessagesResult(response: Response): AsyncGenerator<ModelChunk, void> {
  const body = await readMessagesJson(response)
  if (!Array.isArray(body.content)) throw invalidMessagesResponse()
  const parsed = parseContentBlocks(body.content, typeof body.id === "string" ? body.id : undefined)
  yield* contentChunks(parsed)
  const usage = parseMessageUsage(body.usage)
  if (parsed.toolCalls.length > 0) {
    yield toolCallChunk(parsed.toolCalls, usage, parsed.replayState)
    return
  }
  yield { type: "completed", ...(typeof body.stop_reason === "string" ? { finishReason: body.stop_reason } : {}), ...(usage ? { usage } : {}) }
}

interface ParsedContent {
  readonly content?: string
  readonly reasoningContent?: string
  readonly toolCalls: readonly ModelToolCall[]
  readonly replayState?: ModelReplayState
}

async function readMessagesJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await response.json()
    if (!isRecord(body)) throw invalidMessagesResponse()
    return body
  } catch (error) {
    if (error instanceof NexumModelError) throw error
    throw invalidMessagesResponse()
  }
}

function* contentChunks(parsed: ParsedContent): Generator<ModelChunk, void> {
  if (parsed.reasoningContent !== undefined) yield { type: "reasoning", reasoningContent: parsed.reasoningContent, ...(parsed.replayState ? { replayState: parsed.replayState } : {}) }
  if (parsed.content !== undefined) yield { type: "text", content: parsed.content }
}

function parseContentBlocks(value: readonly unknown[], messageID: string | undefined): ParsedContent {
  const content = value.filter(isRecord).flatMap((item) => typeof item.text === "string" && item.type === "text" ? [item.text] : []).join("")
  const reasoningContent = value.filter(isRecord).flatMap((item) => typeof item.thinking === "string" && item.type === "thinking" ? [item.thinking] : []).join("")
  const signatures = value.filter(isRecord).flatMap((item) => typeof item.signature === "string" && item.type === "thinking" ? [item.signature] : [])
  const toolCalls = value.filter(isRecord).filter((item) => item.type === "tool_use").map(parseMessageToolCall)
  const replayState = createReplayState(messageID, signatures.at(-1))
  return { ...(content ? { content } : {}), ...(reasoningContent ? { reasoningContent } : {}), toolCalls, ...(replayState ? { replayState } : {}) }
}

function parseMessageToolCall(value: Record<string, unknown>): ModelToolCall {
  if (typeof value.id !== "string" || typeof value.name !== "string" || !isRecord(value.input)) {
    throw new NexumModelError("invalid_response", "模型工具调用格式无效")
  }
  return { id: value.id, name: value.name, input: value.input }
}

function parseMessageUsage(value: unknown): NexumModelUsage | undefined {
  if (!isRecord(value)) return undefined
  return createUsage(boundedTokenCount(value.input_tokens), boundedTokenCount(value.output_tokens))
}

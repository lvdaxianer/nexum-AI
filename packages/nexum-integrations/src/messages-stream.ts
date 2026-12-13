/**
 * Messages SSE 响应解析。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */

import type { ModelChunk, ModelToolCall, NexumModelUsage } from "@nexum/core"
import { NexumModelError } from "@nexum/core"
import {
  createReplayState,
  invalidMessagesResponse,
  isRecord,
  mergeUsage,
  toolCallChunk,
  boundedTokenCount,
  createUsage,
} from "./messages-helpers.ts"

interface PendingMessageToolCall {
  readonly id: string
  readonly name: string
  readonly arguments: string
}

interface MessageStreamState {
  readonly pending: Map<number, PendingMessageToolCall>
  messageID?: string
  signature?: string
  reasoningContent: string
  finishReason?: string
  usage?: NexumModelUsage
  sawPayload: boolean
}

interface MessageStreamEvent {
  readonly name: string
  readonly payload: Record<string, unknown>
}

export async function* readStreamedMessagesResult(response: Response): AsyncGenerator<ModelChunk, void> {
  const state = createStreamState()
  for await (const event of readMessageEvents(response)) yield* applyMessageEvent(event, state)
  if (!state.sawPayload) throw invalidMessagesResponse()
  yield* finishStream(state)
}

function createStreamState(): MessageStreamState {
  return { pending: new Map(), reasoningContent: "", sawPayload: false }
}

async function* readMessageEvents(response: Response): AsyncGenerator<MessageStreamEvent, void> {
  if (!response.body) throw invalidMessagesResponse()
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  try {
    while (true) {
      const read = await reader.read()
      buffer += decoder.decode(read.value, { stream: !read.done }).replaceAll("\r\n", "\n").replaceAll("\r", "\n")
      const blocks = takeEventBlocks(buffer, read.done)
      buffer = blocks.remainder
      for (const block of blocks.blocks) {
        const event = parseStreamEvent(block)
        if (event) yield event
      }
      if (read.done) return
    }
  } finally {
    reader.releaseLock()
  }
}

function takeEventBlocks(buffer: string, done: boolean): { readonly blocks: readonly string[]; readonly remainder: string } {
  const source = done ? `${buffer}\n\n` : buffer
  const blocks: string[] = []
  let boundary = source.indexOf("\n\n")
  let remainder = source
  while (boundary >= 0) {
    blocks.push(remainder.slice(0, boundary))
    remainder = remainder.slice(boundary + 2)
    boundary = remainder.indexOf("\n\n")
  }
  return { blocks, remainder: done ? "" : remainder }
}

function parseStreamEvent(block: string): MessageStreamEvent | undefined {
  const name = block.match(/^event:\s*(.+)$/m)?.[1]?.trim()
  const data = block.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n")
  if (!name || !data) return undefined
  try {
    const payload: unknown = JSON.parse(data)
    if (!isRecord(payload)) throw invalidMessagesResponse()
    return { name, payload }
  } catch (error) {
    if (error instanceof NexumModelError) throw error
    throw invalidMessagesResponse()
  }
}

function* applyMessageEvent(event: MessageStreamEvent, state: MessageStreamState): Generator<ModelChunk, void> {
  state.sawPayload = true
  if (event.name === "message_start") applyMessageStart(event.payload, state)
  if (event.name === "content_block_start") startMessageBlock(event.payload, state.pending)
  if (event.name === "content_block_delta") yield* applyMessageDelta(event.payload, state)
  if (event.name === "message_delta") applyMessageFinish(event.payload, state)
}

function applyMessageStart(payload: Record<string, unknown>, state: MessageStreamState): void {
  const message = isRecord(payload.message) ? payload.message : undefined
  if (typeof message?.id === "string") state.messageID = message.id
  state.usage = mergeUsage(state.usage, parseMessageUsage(message?.usage))
}

function* applyMessageDelta(payload: Record<string, unknown>, state: MessageStreamState): Generator<ModelChunk, void> {
  const delta = isRecord(payload.delta) ? payload.delta : undefined
  const index = typeof payload.index === "number" ? payload.index : 0
  if (delta?.type === "text_delta" && typeof delta.text === "string") yield { type: "text", content: delta.text }
  if (delta?.type === "thinking_delta" && typeof delta.thinking === "string") {
    state.reasoningContent += delta.thinking
    yield { type: "reasoning", reasoningContent: delta.thinking }
  }
  if (delta?.type === "signature_delta" && typeof delta.signature === "string") state.signature = delta.signature
  if (delta?.type === "input_json_delta" && typeof delta.partial_json === "string") appendMessageToolArguments(state.pending, index, delta.partial_json)
}

function applyMessageFinish(payload: Record<string, unknown>, state: MessageStreamState): void {
  const delta = isRecord(payload.delta) ? payload.delta : undefined
  if (typeof delta?.stop_reason === "string") state.finishReason = delta.stop_reason
  state.usage = mergeUsage(state.usage, parseMessageUsage(payload.usage))
}

function* finishStream(state: MessageStreamState): Generator<ModelChunk, void> {
  const toolCalls = resolveMessageToolCalls(state.pending)
  const replayState = createReplayState(state.messageID, state.signature)
  if (toolCalls.length > 0) {
    yield toolCallChunk(toolCalls, state.usage, replayState)
    return
  }
  yield { type: "completed", ...(state.finishReason ? { finishReason: state.finishReason } : {}), ...(state.usage ? { usage: state.usage } : {}), ...(state.reasoningContent && replayState ? { replayState } : {}) }
}

function startMessageBlock(payload: Record<string, unknown>, pending: Map<number, PendingMessageToolCall>): void {
  const block = isRecord(payload.content_block) ? payload.content_block : undefined
  if (block?.type !== "tool_use" || typeof payload.index !== "number" || typeof block.id !== "string" || typeof block.name !== "string") return
  pending.set(payload.index, { id: block.id, name: block.name, arguments: isRecord(block.input) ? JSON.stringify(block.input) : "" })
}

function appendMessageToolArguments(pending: Map<number, PendingMessageToolCall>, index: number, fragment: string): void {
  const current = pending.get(index)
  if (!current) throw new NexumModelError("invalid_response", "模型工具调用格式无效")
  pending.set(index, { ...current, arguments: current.arguments + fragment })
}

function resolveMessageToolCalls(pending: Map<number, PendingMessageToolCall>): ModelToolCall[] {
  return [...pending.entries()].sort(([left], [right]) => left - right).map(([, value]) => parseMessageToolCall(value))
}

function parseMessageToolCall(value: PendingMessageToolCall): ModelToolCall {
  let input: unknown
  try {
    input = JSON.parse(value.arguments || "{}")
  } catch {
    throw new NexumModelError("invalid_response", "模型工具调用参数无效")
  }
  if (!isRecord(input)) throw new NexumModelError("invalid_response", "模型工具调用参数无效")
  return { id: value.id, name: value.name, input }
}

function parseMessageUsage(value: unknown): NexumModelUsage | undefined {
  if (!isRecord(value)) return undefined
  return createUsage(boundedTokenCount(value.input_tokens), boundedTokenCount(value.output_tokens))
}

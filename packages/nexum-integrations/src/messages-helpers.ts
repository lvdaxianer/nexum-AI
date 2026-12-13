/**
 * Messages 协议实现共享的响应和重放工具。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */

import type { ModelChunk, ModelReplayState, ModelToolCall, NexumModelUsage } from "@nexum/core"
import { NexumModelError } from "@nexum/core"

export function createUsage(promptTokens?: number, completionTokens?: number): NexumModelUsage | undefined {
  if (promptTokens === undefined && completionTokens === undefined) return undefined
  return {
    ...(promptTokens !== undefined ? { promptTokens } : {}),
    ...(completionTokens !== undefined ? { completionTokens } : {}),
    ...(promptTokens !== undefined && completionTokens !== undefined ? { totalTokens: promptTokens + completionTokens } : {}),
  }
}

export function mergeUsage(current: NexumModelUsage | undefined, next: NexumModelUsage | undefined): NexumModelUsage | undefined {
  if (!current) return next
  if (!next) return current
  return createUsage(next.promptTokens ?? current.promptTokens, next.completionTokens ?? current.completionTokens)
}

export function boundedTokenCount(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 100_000_000) return undefined
  return value
}

export function createReplayState(messageID: string | undefined, signature: string | undefined): ModelReplayState | undefined {
  const state = { ...(messageID ? { messageID } : {}), ...(signature ? { signature } : {}) }
  return Object.keys(state).length > 0 ? state : undefined
}

export function toolCallChunk(
  toolCalls: readonly ModelToolCall[],
  usage: NexumModelUsage | undefined,
  replayState: ModelReplayState | undefined,
): ModelChunk {
  const first = toolCalls[0]
  return {
    type: "tool-call",
    toolCalls,
    ...(usage ? { usage } : {}),
    ...(replayState ? { replayState } : {}),
    ...(toolCalls.length === 1 && first ? { toolCallID: first.id, toolName: first.name, toolInput: first.input } : {}),
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function invalidMessagesResponse(): NexumModelError {
  return new NexumModelError("invalid_response", "模型响应格式无效")
}

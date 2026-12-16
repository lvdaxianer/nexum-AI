import type { NexumEvent } from "./index"

/**
 * ChatSurface 识别的 Plugin 模型事件集合；事件仍然来自同一条 Session SSE 流。
 */
export const CHAT_PLUGIN_MODEL_EVENT_TYPES = [
  "plugin.model.started",
  "plugin.model.reasoning",
  "plugin.model.text",
  "plugin.model.reasoning.unavailable",
  "plugin.model.completed",
  "plugin.model.failed",
] as const

export type ChatPluginModelEventType = (typeof CHAT_PLUGIN_MODEL_EVENT_TYPES)[number]

export type ChatPluginModelEvent = NexumEvent<ChatPluginModelEventType>

export type ChatPluginModelEventData = {
  readonly pluginID: string
  readonly invocationID: string
  readonly executionID?: string
  readonly purpose?: string
  readonly delta?: string
  readonly finishReason?: string
  readonly promptTokens?: number
  readonly completionTokens?: number
  readonly reason?: string
  readonly errorCode?: string
}

/**
 * 在前端协议边界一次性验证插件模型事件，避免投影层重复判断未知数据。
 *
 * @param event - SSE 事件流中的原始 Nexum 事件
 * @returns 通过校验的 Plugin 模型事件及其结构化数据；不匹配时返回 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
export function readChatPluginModelEvent(event: NexumEvent): { readonly event: ChatPluginModelEvent; readonly data: ChatPluginModelEventData } | undefined {
  if (!(CHAT_PLUGIN_MODEL_EVENT_TYPES as readonly string[]).includes(event.type)) return undefined
  const data = event.data
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined
  const value = data as Record<string, unknown>
  if (typeof value.pluginID !== "string" || !value.pluginID || typeof value.invocationID !== "string" || !value.invocationID) return undefined
  return { event: event as ChatPluginModelEvent, data: value as ChatPluginModelEventData }
}

/**
 * 生成一个与运行 ID 无关的前端推理条目标识，支持同一运行内并发插件调用。
 *
 * @param invocationID - Plugin 模型调用标识
 * @returns 前端消息时间线使用的稳定条目标识
 * @author lvdaxianer@yeah.net
 * @date 2026-12-16
 */
export function chatPluginModelItemID(invocationID: string): string {
  return `plugin-reasoning:${invocationID}`
}


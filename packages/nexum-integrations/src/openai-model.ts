/**
 * Chat Completions 协议的历史兼容入口。
 */

import { createChatCompletionsModelPort } from "./chat-completions.ts"
import type { ChatCompletionsModelPortOptions } from "./chat-completions.ts"

/**
 * 旧工厂使用的兼容配置类型。
 */
export type OpenAICompatibleModelPortOptions = ChatCompletionsModelPortOptions

/**
 * 使用 Chat Completions 协议创建模型端口。
 *
 * @param options - 模型配置和可替换的 fetch 实现
 * @returns Chat Completions 模型端口
 */
export function createOpenAICompatibleModelPort(options: OpenAICompatibleModelPortOptions) {
  return createChatCompletionsModelPort(options)
}

export type { NexumFetch } from "./chat-completions.ts"

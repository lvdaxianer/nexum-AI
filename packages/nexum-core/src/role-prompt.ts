/** Nexum 默认角色提示词的持久化端口。 */

import { NEXUM_PROMPT_RESOURCE_FALLBACK, loadNexumPromptResource } from "./prompt-resources.js"

export type NexumRolePromptSource = "default" | "custom"

export interface NexumRolePrompt {
  readonly prompt: string
  readonly source: NexumRolePromptSource
  readonly updatedAt?: string
}

export interface NexumRolePromptStore {
  readonly get: () => Promise<NexumRolePrompt>
  readonly update: (prompt: string) => Promise<NexumRolePrompt>
  readonly reset: () => Promise<NexumRolePrompt>
}

export type NexumRolePromptErrorCode = "invalid_prompt"

export class NexumRolePromptError extends Error {
  constructor(readonly code: NexumRolePromptErrorCode, message: string) {
    super(message)
    this.name = "NexumRolePromptError"
  }
}

export const NEXUM_DEFAULT_ROLE_PROMPT_FALLBACK =
  NEXUM_PROMPT_RESOURCE_FALLBACK

/** 保留旧导出，作为无法读取外部提示词时的兼容兜底。 */
export const NEXUM_DEFAULT_ROLE_PROMPT = NEXUM_DEFAULT_ROLE_PROMPT_FALLBACK

const defaultRolePromptResource = new URL("./prompts/default-role.txt", import.meta.url)

/**
 * 读取打包的通用 Agent 默认提示词。
 *
 * @param resourceURL - 可选的提示词资源地址，主要用于资源边界测试
 * @returns 去除首尾空白后的默认提示词，资源无效时返回安全兜底
 */
export function loadNexumDefaultRolePrompt(resourceURL: URL = defaultRolePromptResource): Promise<string> {
  return loadNexumPromptResource(resourceURL, NEXUM_DEFAULT_ROLE_PROMPT_FALLBACK)
}

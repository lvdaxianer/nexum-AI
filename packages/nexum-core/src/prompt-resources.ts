/** Nexum 静态模型提示词资源的读取与模板渲染边界。 */

import { readFileSync } from "node:fs"

export const NEXUM_PROMPT_RESOURCE_FALLBACK = "Nexum prompt resource unavailable."

/**
 * 按需读取并清理一个提示词资源。
 *
 * @param resourceURL - 提示词资源地址
 * @param fallback - 资源不可用时使用的安全兜底
 * @returns 去除首尾空白后的提示词文本
 */
export function loadNexumPromptResource(resourceURL: URL, fallback = NEXUM_PROMPT_RESOURCE_FALLBACK): Promise<string> {
  const safeFallback = fallback.trim() || NEXUM_PROMPT_RESOURCE_FALLBACK
  return Bun.file(resourceURL).text().then(
    (text) => text.trim() || safeFallback,
    () => safeFallback,
  )
}

/**
 * 同步读取一个提示词资源，供保留同步 API 的 Prompt Profile 使用。
 *
 * @param resourceURL - 提示词资源地址
 * @param fallback - 资源不可用时使用的安全兜底
 * @returns 去除首尾空白后的提示词文本
 */
export function loadNexumPromptResourceSync(resourceURL: URL, fallback = NEXUM_PROMPT_RESOURCE_FALLBACK): string {
  const safeFallback = fallback.trim() || NEXUM_PROMPT_RESOURCE_FALLBACK
  try {
    return readFileSync(resourceURL, "utf8").trim() || safeFallback
  } catch {
    return safeFallback
  }
}

/**
 * 替换提示词模板中的受控占位符。
 *
 * @param template - 已读取的提示词模板
 * @param values - 占位符名称和值
 * @returns 替换后的提示词文本
 */
export function renderNexumPromptTemplate(template: string, values: Readonly<Record<string, string>>): string {
  return Object.entries(values).reduce(
    (result, [name, value]) => result.replaceAll(`{{${name}}}`, value),
    template,
  )
}

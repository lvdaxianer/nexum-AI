import type { ModelPort, NexumSessionTitleGenerator } from "@nexum/core"
import { NEXUM_PROMPT_RESOURCE_FALLBACK, loadNexumPromptResource } from "@nexum/core"

const MAX_SESSION_TITLE_LENGTH = 40
const DEFAULT_SESSION_TITLE_TIMEOUT_MS = 15_000
const SESSION_TITLE_PROMPT_RESOURCE = new URL("./prompts/session-title.txt", import.meta.url)

/**
 * 创建一次性 Session 标题生成器。
 *
 * @param options - 模型端口和可选超时时间
 * @returns Session 标题生成器
 * @author lvdaxianer@yeah.net
 * @date 2026-12-02
 */
export function createNexumSessionTitleGenerator(options: { readonly model: ModelPort; readonly timeoutMs?: number }): NexumSessionTitleGenerator {
  return {
    async generate(input) {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), normalizeTimeout(options.timeoutMs))
      try {
        return normalizeSessionTitle(await readTitleOutput(options.model, input.sessionID, input.text, controller.signal))
      } finally {
        clearTimeout(timeout)
      }
    },
  }
}

/**
 * 读取模型返回的标题文本。
 *
 * @param model - 模型端口
 * @param sessionID - 目标 Session ID
 * @param text - 首条用户 Prompt
 * @param signal - 标题生成超时信号
 * @returns 原始标题文本
 */
async function readTitleOutput(model: ModelPort, sessionID: string, text: string, signal: AbortSignal): Promise<string> {
  let output = ""
  const systemPrompt = await loadNexumPromptResource(SESSION_TITLE_PROMPT_RESOURCE, NEXUM_PROMPT_RESOURCE_FALLBACK)
  for await (const chunk of model.prompt({
    sessionID,
    text,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: text },
    ],
    toolChoice: "none",
    signal,
  })) {
    if (chunk.type === "text" && chunk.content) output += chunk.content
  }
  return output
}

/**
 * 规范化模型标题生成超时时间。
 *
 * @param timeoutMs - 外部配置的超时时间
 * @returns 可用的超时时间
 */
function normalizeTimeout(timeoutMs: number | undefined): number {
  if (timeoutMs !== undefined && Number.isFinite(timeoutMs) && timeoutMs > 0) return timeoutMs
  return DEFAULT_SESSION_TITLE_TIMEOUT_MS
}

/**
 * 清洗并限制模型返回的 Session 标题。
 *
 * @param value - 模型原始输出
 * @returns 合法标题，或 undefined
 */
function normalizeSessionTitle(value: string): string | undefined {
  const normalized = value
    .replaceAll("\\n", "")
    .replace(/[\r\n]/g, "")
    .replace(/^\s*#+\s*/, "")
    .replaceAll("**", "")
    .replace(/^[\"'“”‘’]+|[\"'“”‘’]+$/g, "")
    .trim()
  if (!normalized || Array.from(normalized).length > MAX_SESSION_TITLE_LENGTH) return undefined
  return normalized
}

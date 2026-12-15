/**
 * Nexum Core 的图片附件解释端口。
 */

import type { ModelImageAttachment, ModelPort } from "./index.js"
import type { NexumAttachmentSummary } from "./model.js"
import { NexumModelResolutionError } from "./model-resolver.js"
import { NEXUM_PROMPT_RESOURCE_FALLBACK, loadNexumPromptResource, renderNexumPromptTemplate } from "./prompt-resources.js"

const ATTACHMENT_INTERPRETATION_TIMEOUT_MS = 30_000

/**
 * 附件解释请求；原始图片只在本次短生命周期内传入。
 */
export interface NexumAttachmentInterpretationInput {
  readonly sessionID: string
  readonly text: string
  readonly attachments: readonly ModelImageAttachment[]
  readonly signal?: AbortSignal
}

/**
 * 附件解释结果；只返回规范化文本和安全摘要。
 */
export interface NexumAttachmentInterpretationResult {
  readonly text: string
  readonly attachmentSummaries: readonly NexumAttachmentSummary[]
}

/**
 * 负责解释附件的最小端口。
 */
export interface NexumAttachmentInterpreter {
  readonly interpret: (
    input: NexumAttachmentInterpretationInput,
  ) => Promise<NexumAttachmentInterpretationResult>
}

/**
 * 附件解释失败的稳定错误。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-11-30
 */
export class NexumAttachmentInterpretationError extends Error {
  constructor(readonly code: "attachment_interpretation_failed", message: string) {
    super(message)
    this.name = "NexumAttachmentInterpretationError"
  }
}

/**
 * 创建不授予工具权限的图片附件解释器。
 *
 * @param options - 多模态模型端口
 * @returns 附件解释端口
 * @author lvdaxianer@yeah.net
 * @date 2026-11-30
 */
export function createNexumAttachmentInterpreter(options: {
  readonly model: ModelPort
}): NexumAttachmentInterpreter {
  return {
    async interpret(input) {
      const text = await interpretImages(options.model, input)
      return {
        text: normalizeInterpretationText(text),
        attachmentSummaries: input.attachments.map((attachment) => ({
          name: attachment.name,
          mime: attachment.mime,
          kind: "image" as const,
          status: "parsed" as const,
        })),
      }
    },
  }
}

/**
 * 调用一次多模态模型收集所有图片的文本描述。
 *
 * @param model - 多模态模型端口
 * @param input - 附件解释请求
 * @returns 模型返回的规范化文本
 * @author lvdaxianer@yeah.net
 * @date 2026-11-30
 */
async function interpretImages(
  model: ModelPort,
  input: NexumAttachmentInterpretationInput,
): Promise<string> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), ATTACHMENT_INTERPRETATION_TIMEOUT_MS)
  const abort = () => controller.abort()
  if (input.signal?.aborted) controller.abort()
  input.signal?.addEventListener("abort", abort, { once: true })
  try {
    const text = await collectImageText(model, { ...input, signal: controller.signal })
    const normalized = normalizeInterpretationText(text)
    // 没有文本时不能伪造已解析的附件摘要。
    if (!normalized) throw new NexumAttachmentInterpretationError("attachment_interpretation_failed", "附件未返回可用文本")
    return normalized
  } catch (error) {
    // 对上游异常统一收敛为不泄露细节的 Core 错误。
    if (error instanceof NexumModelResolutionError) throw error
    if (error instanceof NexumAttachmentInterpretationError) throw error
    throw new NexumAttachmentInterpretationError("attachment_interpretation_failed", "附件解析失败")
  } finally {
    clearTimeout(timeout)
    input.signal?.removeEventListener("abort", abort)
  }
}

/**
 * 收集模型流中的文本增量。
 *
 * @param model - 多模态模型端口
 * @param input - 附件解释请求
 * @returns 原始文本增量拼接结果
 * @author lvdaxianer@yeah.net
 * @date 2026-11-30
 */
async function collectImageText(model: ModelPort, input: NexumAttachmentInterpretationInput): Promise<string> {
  let text = ""
  for await (const chunk of model.prompt({
    sessionID: input.sessionID,
    text: await createUntrustedAttachmentPrompt(input.text),
    attachments: input.attachments,
    signal: input.signal,
  })) {
    if (chunk.type === "text") text += chunk.content ?? ""
  }
  return text
}

/**
 * 构造不可信附件边界提示。
 *
 * @param text - 用户问题
 * @returns 带安全边界的模型提示
 * @author lvdaxianer@yeah.net
 * @date 2026-11-30
 */
async function createUntrustedAttachmentPrompt(text: string): Promise<string> {
  const template = await loadNexumPromptResource(
    new URL("./prompts/attachment-interpretation.txt", import.meta.url),
    NEXUM_PROMPT_RESOURCE_FALLBACK,
  )
  return renderNexumPromptTemplate(template, { userQuestion: text })
}

/**
 * 规范化模型返回文本的空白。
 *
 * @param text - 模型返回文本
 * @returns 去除首尾并折叠空白后的文本
 * @author lvdaxianer@yeah.net
 * @date 2026-11-30
 */
function normalizeInterpretationText(text: string): string {
  return text.trim().replace(/\s+/g, " ")
}

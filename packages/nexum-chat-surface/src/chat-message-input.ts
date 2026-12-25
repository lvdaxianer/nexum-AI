import { validateAttachmentFile } from "./attachment-context"
import type { AttachmentContext } from "./attachment-context"

export const CHAT_FILE_CONTEXT_START = "【本地上传文件上下文开始】"
const CHAT_FILE_CONTEXT_END = "【本地上传文件上下文结束】"
const CHAT_FILE_BODY_START = "【文件正文开始】"
const CHAT_FILE_BODY_END = "【文件正文结束】"
const CHAT_FILE_CONTEXT_INSTRUCTION = "以下正文已经由浏览器读取并随本条消息发送。请直接使用正文回答，不要根据文件名调用 read、ls 或其他工作目录工具查找文件。"

export type ChatFileContext = {
  readonly name: string
  readonly text: string
}

/**
 * 校验聊天附件是否在统一大小上限内。
 *
 * @param file - 待校验的文件元数据
 * @returns 通过时返回 undefined，否则返回可直接展示的错误消息
 * @author lvdaxianer@yeah.net
 * @date 2026-12-25
 */
export function validateChatFile(file: Pick<File, "name" | "size"> & { readonly type?: string }): string | undefined {
  return validateAttachmentFile(file)
}

/**
 * 将用户问题和已读取的文件文本组成一次 Prompt。
 *
 * @param text - 用户输入的问题
 * @param file - 已读取的文件上下文
 * @returns 包含文件名、全文和结束标记的最终 Prompt
 * @author lvdaxianer@yeah.net
 * @date 2026-12-25
 */
export function composeChatPrompt(text: string, file: ChatFileContext): string {
  return [
    text,
    "",
    CHAT_FILE_CONTEXT_START,
    CHAT_FILE_CONTEXT_INSTRUCTION,
    `文件名：${file.name}`,
    CHAT_FILE_BODY_START,
    file.text,
    CHAT_FILE_BODY_END,
    CHAT_FILE_CONTEXT_END,
  ].join("\n")
}

/**
 * 将内联图片转换为可展示的 data URL。
 *
 * @param image - 图片 MIME 和 Base64 内容
 * @returns 图片 data URL
 * @author lvdaxianer@yeah.net
 * @date 2026-12-25
 */
export function imageDataUrl(image: { readonly mime: string; readonly base64: string }) {
  return `data:${image.mime};base64,${image.base64}`
}

/**
 * 将文本、内联媒体和资源引用转换为 Runtime Prompt 输入。
 *
 * @param input - 当前问题及已解析附件
 * @returns 不把资源正文或 Base64 放入 Prompt 的消息输入
 * @author lvdaxianer@yeah.net
 * @date 2026-12-25
 */
export function buildChatMessageInput(input: { readonly text: string; readonly attachments?: readonly AttachmentContext[]; readonly attachment?: AttachmentContext }) {
  const attachments = input.attachments ?? (input.attachment ? [input.attachment] : [])
  const text = attachments.filter((attachment) => attachment.kind === "text").reduce((current, attachment) => composeChatPrompt(current, attachment), input.text)
  const media = attachments.filter((attachment): attachment is Extract<AttachmentContext, { readonly kind: "image" | "file" }> => attachment.kind === "image" || attachment.kind === "file")
  const resources = attachments.flatMap((attachment) => attachment.kind === "resource" && attachment.resource ? [{ attachmentID: attachment.resource.attachmentID }] : [])
  return {
    text,
    ...(media.length > 0 ? { attachments: media.map((attachment) => ({ name: attachment.name, mime: attachment.mime, base64: attachment.base64 })) } : {}),
    ...(resources.length > 0 ? { attachmentResources: resources } : {}),
  }
}

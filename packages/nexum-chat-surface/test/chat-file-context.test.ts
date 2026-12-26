import { expect, test } from "bun:test"
import { buildChatMessageInput, composeChatPrompt, imageDataUrl, validateChatFile } from "../src/chat-message-input.ts"
import { ATTACHMENT_BATCH_MAX_BYTES, ATTACHMENT_MAX_BYTES } from "../src/attachment-context.ts"

test("接受任意类型的附件并执行统一大小限制", () => {
  expect(validateChatFile({ name: "README.MD", size: 120 })).toBeUndefined()
  expect(validateChatFile({ name: "archive.pdf", size: 120 })).toBeUndefined()
  expect(validateChatFile({ name: "report.docx", size: 120 })).toBeUndefined()
  expect(validateChatFile({ name: "diagram.png", size: 120 })).toBeUndefined()
  expect(validateChatFile({ name: "archive.zip", size: 120 })).toBeUndefined()
  expect(validateChatFile({ name: "notes.txt", size: ATTACHMENT_MAX_BYTES })).toBeUndefined()
  expect(validateChatFile({ name: "large.bin", size: ATTACHMENT_MAX_BYTES + 1 })).toContain("100 MB")
})

test("用清晰分隔符把文件全文附加到用户问题", () => {
  expect(composeChatPrompt("请总结重点", { name: "README.md", text: "# 标题\n正文" })).toBe(
    "请总结重点\n\n【本地上传文件上下文开始】\n以下正文已经由浏览器读取并随本条消息发送。请直接使用正文回答，不要根据文件名调用 read、ls 或其他工作目录工具查找文件。\n文件名：README.md\n【文件正文开始】\n# 标题\n正文\n【文件正文结束】\n【本地上传文件上下文结束】",
  )
})

test("文本附件转为 Prompt 上下文，图片附件保持为独立多模态字段", () => {
  expect(buildChatMessageInput({ text: "总结", attachment: { kind: "text", name: "sales.csv", mime: "text/csv", text: "## 工作表：sales.csv\n商品\t金额" } })).toEqual({
    text: composeChatPrompt("总结", { name: "sales.csv", text: "## 工作表：sales.csv\n商品\t金额" }),
  })
  expect(buildChatMessageInput({ text: "看图", attachment: { kind: "image", name: "diagram.png", mime: "image/png", base64: "AQID" } })).toEqual({
    text: "看图",
    attachments: [{ name: "diagram.png", mime: "image/png", base64: "AQID" }],
  })
  expect(buildChatMessageInput({ text: "", attachments: [{ kind: "file", name: "archive.bin", mime: "application/octet-stream", base64: "AP8B" }] })).toEqual({
    text: "",
    attachments: [{ name: "archive.bin", mime: "application/octet-stream", base64: "AP8B" }],
  })
  expect(buildChatMessageInput({
    text: "分析压缩包",
    attachment: {
      kind: "resource",
      name: "source.tgz",
      mime: "application/gzip",
      sizeBytes: 12,
      resource: { attachmentID: "att_001", name: "source.tgz", mime: "application/gzip", sizeBytes: 12, status: "ready" },
    },
  })).toEqual({
    text: "分析压缩包",
    attachmentResources: [{ attachmentID: "att_001" }],
  })
})

test("composer wires image paste into the existing attachment path without preventing text paste", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()

  expect(source).toContain("onPaste={(event) => void handleComposerPaste(event)}")
  expect(source).toContain("createClipboardFiles(Array.from(event.clipboardData?.items ?? []))")
  expect(source).toContain("if (!props.sessionID || busy() || fileBusy() || inputLocked() || props.composerDisabledHint) return")
  expect(source).toContain("if (files.length > 0) void parseSelectedFiles(files)")
  expect(source).toContain('const message = messageFrom(error, copy("attachmentReadFailed"))')
  expect(source).toContain("attachmentLimits().maxBatchBytes")
  expect(source).toContain('limit: formatAttachmentBytes(attachmentLimits().maxBatchBytes)')
})

test("attachment summary copy uses the batch limit instead of the image limit", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/i18n.ts`).text()

  expect(source).not.toContain("/ 20 MB")
  expect(source).toContain("/ {{limit}}")
  expect(ATTACHMENT_BATCH_MAX_BYTES).toBe(256 * 1024 * 1024)
})

test("renders clickable image thumbnails in the composer and sent user bubbles with a lightbox", async () => {
  const source = await Bun.file(`${import.meta.dir}/../src/chat-surface.tsx`).text()
  const styles = await Bun.file(`${import.meta.dir}/../src/styles.css`).text()

  expect(imageDataUrl({ mime: "image/png", base64: "AQID" })).toBe("data:image/png;base64,AQID")
  expect(source).toContain('class="nexum-chat-file-thumb"')
  expect(source).toContain("attachmentImageUrl: imageDataUrl(attachmentImage)")
  expect(source).toContain('class="nexum-chat-user-image"')
  expect(source).toContain('class="nexum-chat-image-modal"')
  expect(source).toContain("if (previewImage())")
  expect(styles).toContain(".nexum-chat-user-image img")
  expect(styles).toContain(".nexum-chat-image-dialog-img")
})

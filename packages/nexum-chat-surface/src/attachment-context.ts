import { parseCsvTable, parseXlsxTable, TABLE_TEXT_MAX_CHARS } from "./table-attachment"
import { NEXUM_DEFAULT_ATTACHMENT_LIMITS } from "@nexum/surface-adapter"
import type { NexumAttachmentLimits, NexumAttachmentResourceRef } from "@nexum/surface-adapter"

const TEXT_EXTENSIONS = new Set([".c", ".cc", ".conf", ".cpp", ".css", ".env", ".go", ".h", ".hpp", ".html", ".ini", ".java", ".js", ".json", ".jsx", ".kt", ".log", ".md", ".php", ".properties", ".py", ".rb", ".rs", ".sh", ".sql", ".svg", ".toml", ".ts", ".tsx", ".txt", ".vue", ".xml", ".yaml", ".yml"])
const ARCHIVE_EXTENSIONS = new Set([".zip", ".tar", ".tgz", ".gz"])
const IMAGE_MIME_PREFIX = "image/"
const PASTED_IMAGE_BASENAME = "pasted-image"
export type ImageMime = "image/png" | "image/jpeg" | "image/gif" | "image/webp"

export const ATTACHMENT_ACCEPT = "*/*"
export const DEFAULT_ATTACHMENT_LIMITS: NexumAttachmentLimits = NEXUM_DEFAULT_ATTACHMENT_LIMITS
export const ATTACHMENT_MAX_COUNT = DEFAULT_ATTACHMENT_LIMITS.maxAttachments
export const ATTACHMENT_MAX_BYTES = DEFAULT_ATTACHMENT_LIMITS.maxFileBytes
export const ATTACHMENT_BATCH_MAX_BYTES = DEFAULT_ATTACHMENT_LIMITS.maxBatchBytes

export const ATTACHMENT_LIMITS = {
  inlineBytes: 64 * 1024,
  inlineTokens: 8_000,
  textBytes: ATTACHMENT_MAX_BYTES,
  documentBytes: ATTACHMENT_MAX_BYTES,
  tableBytes: ATTACHMENT_MAX_BYTES,
  batchBytes: ATTACHMENT_BATCH_MAX_BYTES,
  tableTextChars: TABLE_TEXT_MAX_CHARS,
  imageBytes: DEFAULT_ATTACHMENT_LIMITS.maxInlineImageBytes,
} as const

export type AttachmentContext =
  | {
      kind: "text"
      name: string
      mime: string
      text: string
    }
  | {
      kind: "image"
      name: string
      mime: ImageMime
      base64: string
    }
  | {
      kind: "file"
      name: string
      mime: string
      base64: string
    }
  | {
      kind: "resource"
      name: string
      mime: string
      sizeBytes: number
      resource?: NexumAttachmentResourceRef
    }

type ClipboardFileItem = Pick<DataTransferItem, "kind" | "type" | "getAsFile">

/**
 * 从剪贴板条目创建可交给附件解析器的图片文件。
 *
 * @param items - 浏览器提供的剪贴板条目
 * @returns 图片文件；没有图片条目时返回 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-12
 */
export function createClipboardImageFile(items: readonly ClipboardFileItem[]) {
  return createClipboardImageFiles(items)[0]
}

export function createClipboardImageFiles(items: readonly ClipboardFileItem[]) {
  return createClipboardFiles(items).filter((file) => file.type.toLowerCase().startsWith(IMAGE_MIME_PREFIX))
}

export function createClipboardFiles(items: readonly ClipboardFileItem[]) {
  return items.flatMap((item) => {
    if (item.kind !== "file") return []
    const type = item.type.toLowerCase()
    const source = item.getAsFile()
    if (!source) return []
    if (!type.startsWith(IMAGE_MIME_PREFIX)) return [source]
    const mime = supportedImageMime(type)
    const name = mime
      ? source.name && mimeOf(source.name) === mime
        ? source.name
        : `pasted-image.${imageExtensionOf(mime)}`
      : PASTED_IMAGE_BASENAME
    return [new File([source], name, { type, lastModified: source.lastModified })]
  })
}

export function validateAttachmentFile(file: Pick<File, "name" | "size"> & { readonly type?: string }, limits: NexumAttachmentLimits = DEFAULT_ATTACHMENT_LIMITS) {
  const imageLimit = Math.min(limits.maxFileBytes, limits.maxInlineImageBytes)
  if ((isImagePath(file.name) || file.type?.toLowerCase().startsWith(IMAGE_MIME_PREFIX)) && file.size > imageLimit) return `图片附件不能超过 ${formatBytes(imageLimit)}：${file.name}`
  if (file.size > limits.maxFileBytes) return `附件不能超过 ${formatBytes(limits.maxFileBytes)}：${file.name}`
}

export function validateAttachmentBatch(files: readonly Pick<File, "name" | "size">[], limits: NexumAttachmentLimits = DEFAULT_ATTACHMENT_LIMITS) {
  if (files.length > limits.maxAttachments) return `一次最多选择 ${limits.maxAttachments} 个附件`
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0)
  if (totalBytes > limits.maxBatchBytes) return `附件总大小不能超过 ${formatBytes(limits.maxBatchBytes)}`
}

export async function parseAttachmentFile(file: File, limits: NexumAttachmentLimits = DEFAULT_ATTACHMENT_LIMITS): Promise<AttachmentContext> {
  const validationError = validateAttachmentFile(file, limits)
  if (validationError) throw new Error(validationError)

  const extension = extensionOf(file.name)
  const mime = mimeOf(file.name) || file.type.toLowerCase() || "application/octet-stream"
  if (shouldUseAttachmentResource(file, extension, mime)) return { kind: "resource", name: file.name, mime, sizeBytes: file.size }
  if (TEXT_EXTENSIONS.has(extension)) {
    return { kind: "text", name: file.name, mime, text: await file.text() }
  }

  if (extension === ".csv") return { kind: "text", name: file.name, mime, text: await parseCsvTable(file) }
  if (extension === ".xlsx") return { kind: "text", name: file.name, mime, text: await parseXlsxTable(file) }
  if (extension === ".doc") return parseDoc(file)
  if (extension === ".docx") return parseDocx(file)
  if (extension === ".pdf") return parsePdf(file)

  const base64 = bytesToBase64(new Uint8Array(await file.arrayBuffer()))
  const imageMime = supportedImageMime(mime)
  if (imageMime) return { kind: "image", name: file.name, mime: imageMime, base64 }
  return { kind: "file", name: file.name, mime, base64 }
}

async function parseDocx(file: File): Promise<AttachmentContext> {
  try {
    const mammoth = await import("mammoth")
    const arrayBuffer = await file.arrayBuffer()
    const input = typeof Buffer === "undefined" ? { arrayBuffer } : { buffer: Buffer.from(arrayBuffer) }
    const result = await mammoth.extractRawText(input)
    const text = result.value.trim()
    if (!text) throw new Error("empty DOCX text")
    return {
      kind: "text",
      name: file.name,
      mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      text,
    }
  } catch {
    throw new Error(`无法从 DOCX 附件提取文字：${file.name}`)
  }
}

async function parseDoc(file: File): Promise<AttachmentContext> {
  try {
    const { toMarkdown } = await import("@mdgate/doc")
    const text = (await toMarkdown(new Uint8Array(await file.arrayBuffer()), { path: file.name })).trim()
    if (!text) throw new Error("empty DOC text")
    return { kind: "text", name: file.name, mime: "application/msword", text }
  } catch {
    throw new Error(`无法从 DOC 附件提取文字：${file.name}`)
  }
}

async function parsePdf(file: File): Promise<AttachmentContext> {
  const pdfjs = await import("pdfjs-dist")
  // 不设置 workerSrc：构建期 URL 语法会打破 webpack 4 等旧构建工具（发布校验禁止），
  // pdfjs 回退主线程 fake worker，聊天附件体量下解析开销可接受。
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() })
  try {
    const document = await loadingTask.promise
    const pages = await Promise.all(
      Array.from({ length: document.numPages }, async (_, index) => {
        const page = await document.getPage(index + 1)
        try {
          const content = await page.getTextContent()
          return content.items.flatMap((item) => ("str" in item ? [item.str] : [])).join("")
        } finally {
          page.cleanup()
        }
      }),
    )
    const text = pages.join("\n").trim()
    if (!text) throw new Error("empty PDF text")
    return { kind: "text", name: file.name, mime: "application/pdf", text }
  } catch {
    throw new Error(`无法从 PDF 附件提取文字：${file.name}`)
  } finally {
    await loadingTask.destroy()
  }
}

function extensionOf(name: string) {
  if (name.toLowerCase().endsWith(".tar.gz")) return ".tgz"
  const dot = name.lastIndexOf(".")
  return dot === -1 ? "" : name.slice(dot).toLowerCase()
}

function shouldUseAttachmentResource(file: Pick<File, "name" | "size">, extension: string, mime: string): boolean {
  if (ARCHIVE_EXTENSIONS.has(extension)) return true
  if (mime.startsWith(IMAGE_MIME_PREFIX)) return false
  if (file.size > ATTACHMENT_LIMITS.inlineBytes) return true
  if (TEXT_EXTENSIONS.has(extension) || mime.startsWith("text/")) return Math.ceil(file.size / 4) > ATTACHMENT_LIMITS.inlineTokens
  return false
}

function isImagePath(name: string): boolean {
  return [".gif", ".jpeg", ".jpg", ".png", ".webp"].includes(extensionOf(name))
}

function mimeOf(name: string) {
  const extension = extensionOf(name)
  if (extension === ".md") return "text/markdown"
  if (extension === ".txt") return "text/plain"
  if (extension === ".pdf") return "application/pdf"
  if (extension === ".doc") return "application/msword"
  if (extension === ".docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  if (extension === ".csv") return "text/csv"
  if (extension === ".xlsx") return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  if (extension === ".jpg" || extension === ".jpeg") return "image/jpeg"
  if (extension === ".png") return "image/png"
  if (extension === ".gif") return "image/gif"
  if (extension === ".webp") return "image/webp"
  return ""
}

/**
 * 识别当前附件管线支持的图片 MIME 类型。
 *
 * @param value - 待识别的 MIME 类型
 * @returns 支持的图片 MIME 类型，否则返回 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-12
 */
function supportedImageMime(value: string): ImageMime | undefined {
  if (value === "image/png" || value === "image/jpeg" || value === "image/gif" || value === "image/webp") return value
}

/**
 * 将图片 MIME 类型转换为附件文件扩展名。
 *
 * @param mime - 已确认支持的图片 MIME 类型
 * @returns 用于附件文件名的扩展名
 * @author lvdaxianer@yeah.net
 * @date 2026-12-12
 */
function imageExtensionOf(mime: ImageMime) {
  if (mime === "image/jpeg") return "jpg"
  return mime.slice(IMAGE_MIME_PREFIX.length)
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = ""
  for (let index = 0; index < bytes.length; index += 8192) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 8192))
  }
  return btoa(binary)
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${Math.round(bytes / 1024 / 1024)} MB`
}

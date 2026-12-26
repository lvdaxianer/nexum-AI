import { inflateRawSync, gunzipSync } from "node:zlib"

const MAX_ARCHIVE_ENTRIES = 10_000
const MAX_ARCHIVE_ENTRY_BYTES = 64 * 1024 * 1024
const MAX_ARCHIVE_EXPANDED_BYTES = 512 * 1024 * 1024
const MAX_TEXT_CHUNK_LINES = 200

const TEXT_EXTENSIONS = new Set([
  ".c", ".cc", ".cpp", ".css", ".csv", ".conf", ".env", ".go", ".h", ".hpp", ".html", ".ini", ".java", ".js", ".json", ".jsx",
  ".kt", ".log", ".md", ".php", ".properties", ".py", ".rb", ".rs", ".sh", ".sql", ".svg", ".toml", ".ts", ".tsx", ".txt", ".vue", ".xml", ".yaml", ".yml",
])

const ARCHIVE_EXTENSIONS = new Set([".zip", ".tar", ".tgz", ".gz"])
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

export type AttachmentParsedChunk = {
  readonly path: string
  readonly content: string
  readonly sourceKind: "text" | "markdown" | "pdf" | "document"
  readonly startLine?: number
  readonly endLine?: number
  readonly startPage?: number
  readonly endPage?: number
}

export type ParsedAttachmentSource = {
  readonly chunks: readonly AttachmentParsedChunk[]
  readonly entryCount: number
  readonly summary: string
}

export type AttachmentSourceInput = {
  readonly name: string
  readonly mime: string
  readonly bytes: Uint8Array
}

export class AttachmentParserError extends Error {
  readonly code = "parse_failed" as const

  /** 创建可供 Runtime 返回的附件解析错误。 */
  constructor(message: string) {
    super(message)
    this.name = "AttachmentParserError"
  }
}

type ArchiveEntry = {
  readonly path: string
  readonly bytes: Uint8Array
}

/** 按 MIME 和扩展名选择确定性附件解析器。 */
export async function parseAttachmentSource(input: AttachmentSourceInput): Promise<ParsedAttachmentSource> {
  const extension = fileExtension(input.name)
  if (extension === ".xlsx" || input.mime === XLSX_MIME) return parseXlsx(input.name, input.bytes)
  if (isArchive(input.name, input.mime)) return parseArchiveSource(input, extension)
  if (extension === ".docx") return parseDocx(input)
  if (extension === ".pdf" || input.mime === "application/pdf") return parsePdf(input)
  if (extension === ".doc") return parseLegacyDocument(input)
  if (TEXT_EXTENSIONS.has(extension) || input.mime.startsWith("text/")) return parseTextSource(input.name, input.bytes, "text")
  return { chunks: [], entryCount: 0, summary: "未注册解析器，保留原始文件但不自动展开内容" }
}

async function parseArchiveSource(input: AttachmentSourceInput, extension: string): Promise<ParsedAttachmentSource> {
  const bytes = extension === ".tgz" || (extension === ".gz" && !input.name.toLowerCase().endsWith(".zip.gz")) ? gunzip(input.bytes) : input.bytes
  const entries = extension === ".zip" ? parseZipEntries(bytes) : parseTarEntries(bytes)
  const chunks = entries.flatMap((entry) => parseArchiveEntry(entry))
  return {
    chunks,
    entryCount: entries.length,
    summary: `压缩包包含 ${entries.length} 个安全条目，解析出 ${chunks.length} 个文本片段`,
  }
}

function parseArchiveEntry(entry: ArchiveEntry): readonly AttachmentParsedChunk[] {
  if (isArchive(entry.path)) return []
  if (fileExtension(entry.path) === ".xlsx") return parseXlsx(entry.path, entry.bytes).chunks
  if (!isTextPath(entry.path)) return []
  return parseTextChunks(entry.path, decodeUtf8(entry.bytes), "text")
}

function parseXlsx(path: string, bytes: Uint8Array): ParsedAttachmentSource {
  const entries = parseZipEntries(bytes)
  const workbook = entries.find((entry) => entry.path === "xl/workbook.xml")
  if (!workbook) throw new AttachmentParserError("XLSX 缺少 xl/workbook.xml")
  const relationships = parseXlsxRelationships(entries.find((entry) => entry.path === "xl/_rels/workbook.xml.rels"))
  const sharedStrings = parseXlsxSharedStrings(entries.find((entry) => entry.path === "xl/sharedStrings.xml"))
  const sheetsBlock = xmlElementText(decodeUtf8(workbook.bytes), "sheets")
  if (sheetsBlock === undefined) throw new AttachmentParserError("XLSX 缺少工作表目录")
  const chunks = [...sheetsBlock.matchAll(/<sheet\b[^>]*\/?>(?:<\/sheet>)?/g)].flatMap((match) => {
    const tag = match[0]
    const name = xmlAttribute(tag, "name")
    const relationshipID = xmlAttribute(tag, "r:id")
    const sheetID = xmlAttribute(tag, "sheetId")
    if (!name || !relationshipID) throw new AttachmentParserError("XLSX 工作表关系无效")
    const target = relationships.get(relationshipID) ?? (sheetID ? `xl/worksheets/sheet${sheetID}.xml` : undefined)
    if (!target) throw new AttachmentParserError(`XLSX 工作表 ${name} 缺少关系目标`)
    const worksheet = entries.find((entry) => entry.path === resolveZipPath("xl/workbook.xml", target))
    if (!worksheet) throw new AttachmentParserError(`XLSX 工作表 ${name} 不存在`)
    return parseXlsxWorksheet(`${path}#${name}`, decodeUtf8(worksheet.bytes), sharedStrings)
  })
  return {
    chunks,
    entryCount: [...sheetsBlock.matchAll(/<sheet\b/g)].length,
    summary: `XLSX 工作簿解析出 ${chunks.length} 个工作表文本片段`,
  }
}

function parseXlsxRelationships(entry: ArchiveEntry | undefined): ReadonlyMap<string, string> {
  if (!entry) return new Map()
  return new Map([...decodeUtf8(entry.bytes).matchAll(/<Relationship\b[^>]*\/?>(?:<\/Relationship>)?/g)].flatMap((match) => {
    const id = xmlAttribute(match[0], "Id")
    const target = xmlAttribute(match[0], "Target")
    return id && target ? [[id, target] as const] : []
  }))
}

function parseXlsxSharedStrings(entry: ArchiveEntry | undefined): readonly string[] {
  if (!entry) return []
  return [...decodeUtf8(entry.bytes).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((match) => decodeXmlText(match[1] ?? ""))
}

function parseXlsxWorksheet(path: string, xml: string, sharedStrings: readonly string[]): readonly AttachmentParsedChunk[] {
  const rows = [...xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)].flatMap((match) => {
    const rowNumber = Number(xmlAttribute(match[1] ?? "", "r"))
    const body = match[2] ?? ""
    const values = [...body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].flatMap((cell) => {
      const reference = xmlAttribute(cell[1] ?? "", "r")
      if (!reference) return []
      const value = parseXlsxCell(cell[1] ?? "", cell[2] ?? "", sharedStrings)
      return value === undefined ? [] : [`${reference}=${value}`]
    })
    return values.length > 0 && Number.isSafeInteger(rowNumber) ? [{ rowNumber, content: values.join(" | ") }] : []
  })
  return Array.from({ length: Math.ceil(rows.length / MAX_TEXT_CHUNK_LINES) }, (_, index) => {
    const group = rows.slice(index * MAX_TEXT_CHUNK_LINES, (index + 1) * MAX_TEXT_CHUNK_LINES)
    if (group.length === 0) return []
    return [{
      path,
      content: group.map((row) => row.content).join("\n"),
      sourceKind: "document" as const,
      startLine: group[0]!.rowNumber,
      endLine: group.at(-1)!.rowNumber,
    }]
  }).flat()
}

function parseXlsxCell(attributes: string, body: string, sharedStrings: readonly string[]): string | undefined {
  const type = xmlAttribute(attributes, "t")
  if (type === "inlineStr") return decodeXmlText(xmlElementText(body, "is") ?? body)
  const value = xmlElementText(body, "v")
  if (value === undefined) return undefined
  if (type === "s") {
    const index = Number(value)
    return Number.isSafeInteger(index) ? sharedStrings[index] : undefined
  }
  if (type === "b") return value === "1" ? "true" : "false"
  return decodeXmlText(value)
}

async function parseDocx(input: AttachmentSourceInput): Promise<ParsedAttachmentSource> {
  const document = parseZipEntries(input.bytes).find((entry) => entry.path === "word/document.xml")
  if (!document) throw new AttachmentParserError("DOCX 缺少 word/document.xml")
  const text = decodeXmlText(decodeUtf8(document.bytes))
  const chunks = parseTextChunks(input.name, text, "document")
  return { chunks, entryCount: 1, summary: `DOCX 文档解析出 ${chunks.length} 个段落片段` }
}

async function parsePdf(input: AttachmentSourceInput): Promise<ParsedAttachmentSource> {
  const text = extractPdfText(input.bytes)
  const chunks = text ? [{ path: input.name, content: text, sourceKind: "pdf" as const, startPage: 1, endPage: 1 }] : []
  return { chunks, entryCount: 1, summary: chunks.length > 0 ? "PDF 文本对象解析完成" : "PDF 未发现可提取文本，未执行 OCR" }
}

async function parseLegacyDocument(input: AttachmentSourceInput): Promise<ParsedAttachmentSource> {
  const text = decodeLegacyDocument(input.bytes)
  const chunks = parseTextChunks(input.name, text, "document")
  return { chunks, entryCount: 1, summary: `DOC 文档解析出 ${chunks.length} 个文本片段` }
}

function parseTextSource(path: string, bytes: Uint8Array, sourceKind: "text" | "markdown"): ParsedAttachmentSource {
  const text = decodeUtf8(bytes)
  const chunks = parseTextChunks(path, text, sourceKind === "text" && path.toLowerCase().endsWith(".md") ? "markdown" : sourceKind)
  return { chunks, entryCount: 1, summary: `文本文件解析出 ${chunks.length} 个片段` }
}

function parseTextChunks(path: string, text: string, sourceKind: AttachmentParsedChunk["sourceKind"]): readonly AttachmentParsedChunk[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n")
  const normalizedLines = lines.at(-1) === "" ? lines.slice(0, -1) : lines
  if (sourceKind === "markdown") return splitMarkdownChunks(path, normalizedLines, sourceKind)
  return splitLineChunks(path, normalizedLines, sourceKind === "pdf" ? "text" : sourceKind)
}

function splitMarkdownChunks(path: string, lines: readonly string[], sourceKind: "markdown"): readonly AttachmentParsedChunk[] {
  const groups: string[][] = []
  for (const line of lines) {
    const current = groups.at(-1)
    if (/^#{1,6}\s/.test(line) && current && current.length > 0) groups.push([line])
    else if (current) current.push(line)
    else groups.push([line])
  }
  return groups.flatMap((group, index) => createChunk(path, group, sourceKind, index + 1))
}

function splitLineChunks(path: string, lines: readonly string[], sourceKind: Exclude<AttachmentParsedChunk["sourceKind"], "markdown" | "pdf">): readonly AttachmentParsedChunk[] {
  return Array.from({ length: Math.ceil(lines.length / MAX_TEXT_CHUNK_LINES) }, (_, index) => {
    const start = index * MAX_TEXT_CHUNK_LINES
    return createChunk(path, lines.slice(start, start + MAX_TEXT_CHUNK_LINES), sourceKind, start + 1)
  }).flat()
}

function createChunk(
  path: string,
  lines: readonly string[],
  sourceKind: Exclude<AttachmentParsedChunk["sourceKind"], "pdf">,
  startLine: number,
): readonly AttachmentParsedChunk[] {
  const content = lines.join("\n").trim()
  if (!content) return []
  return [{ path, content, sourceKind, startLine, endLine: startLine + lines.length - 1 }]
}

function parseZipEntries(bytes: Uint8Array): readonly ArchiveEntry[] {
  const end = findSignatureFromEnd(bytes, 0x06054b50)
  if (end < 0) throw new AttachmentParserError("ZIP 缺少结束目录")
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const count = view.getUint16(end + 10, true)
  const directorySize = view.getUint32(end + 12, true)
  const directoryOffset = view.getUint32(end + 16, true)
  if (count > MAX_ARCHIVE_ENTRIES || directoryOffset + directorySize > bytes.byteLength) throw new AttachmentParserError("ZIP 条目或目录超过安全限制")
  const entries: ArchiveEntry[] = []
  let offset = directoryOffset
  let expandedBytes = 0
  for (let index = 0; index < count; index += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new AttachmentParserError("ZIP 中央目录无效")
    const flags = view.getUint16(offset + 8, true)
    const compression = view.getUint16(offset + 10, true)
    const compressedSize = view.getUint32(offset + 20, true)
    const uncompressedSize = view.getUint32(offset + 24, true)
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    const localOffset = view.getUint32(offset + 42, true)
    const externalAttributes = view.getUint32(offset + 38, true)
    const path = decodeUtf8(bytes.slice(offset + 46, offset + 46 + nameLength))
    assertArchivePath(path)
    if ((flags & 1) !== 0 || (externalAttributes >>> 16 & 0xf000) === 0xa000) throw new AttachmentParserError("ZIP 加密条目或链接不受支持")
    if (uncompressedSize > MAX_ARCHIVE_ENTRY_BYTES || expandedBytes + uncompressedSize > MAX_ARCHIVE_EXPANDED_BYTES) throw new AttachmentParserError("ZIP 展开大小超过安全限制")
    if (localOffset + 30 > bytes.byteLength || view.getUint32(localOffset, true) !== 0x04034b50) throw new AttachmentParserError("ZIP 本地文件头无效")
    const localNameLength = view.getUint16(localOffset + 26, true)
    const localExtraLength = view.getUint16(localOffset + 28, true)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    if (dataStart + compressedSize > bytes.byteLength) throw new AttachmentParserError("ZIP 数据超过文件边界")
    const compressed = bytes.slice(dataStart, dataStart + compressedSize)
    const content = compression === 0 ? compressed : compression === 8 ? inflateRaw(compressed) : undefined
    if (!content || content.byteLength !== uncompressedSize) throw new AttachmentParserError("ZIP 使用了不支持的压缩方式")
    if (!path.endsWith("/")) entries.push({ path, bytes: content })
    expandedBytes += uncompressedSize
    offset += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

function parseTarEntries(bytes: Uint8Array): readonly ArchiveEntry[] {
  const entries: ArchiveEntry[] = []
  let offset = 0
  let expandedBytes = 0
  while (offset + 512 <= bytes.byteLength && !isZeroBlock(bytes, offset)) {
    const path = tarPath(bytes, offset)
    const size = parseTarSize(bytes, offset + 124)
    const type = bytes[offset + 156]
    if (size > MAX_ARCHIVE_ENTRY_BYTES || expandedBytes + size > MAX_ARCHIVE_EXPANDED_BYTES) throw new AttachmentParserError("TAR 展开大小超过安全限制")
    if (type === 1 || type === 2) throw new AttachmentParserError("TAR 链接条目不受支持")
    assertArchivePath(path)
    const dataStart = offset + 512
    if (dataStart + size > bytes.byteLength) throw new AttachmentParserError("TAR 数据超过文件边界")
    if (type === 0 || type === 48) entries.push({ path, bytes: bytes.slice(dataStart, dataStart + size) })
    expandedBytes += size
    offset = dataStart + Math.ceil(size / 512) * 512
    if (entries.length > MAX_ARCHIVE_ENTRIES) throw new AttachmentParserError("TAR 条目数量超过安全限制")
  }
  return entries
}

function tarPath(bytes: Uint8Array, offset: number): string {
  const name = readNullTerminated(bytes.slice(offset, offset + 100))
  const prefix = readNullTerminated(bytes.slice(offset + 345, offset + 500))
  return prefix ? `${prefix}/${name}` : name
}

function parseTarSize(bytes: Uint8Array, offset: number): number {
  const value = readNullTerminated(bytes.slice(offset, offset + 12)).trim()
  const size = Number.parseInt(value, 8)
  if (!Number.isSafeInteger(size) || size < 0) throw new AttachmentParserError("TAR 文件大小无效")
  return size
}

function readNullTerminated(bytes: Uint8Array): string {
  const end = bytes.findIndex((value) => value === 0)
  return decodeUtf8(end < 0 ? bytes : bytes.slice(0, end)).trim()
}

function isZeroBlock(bytes: Uint8Array, offset: number): boolean {
  return bytes.slice(offset, offset + 512).every((value) => value === 0)
}

function assertArchivePath(path: string): void {
  if (!path || path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path) || path.split(/[\\/]/).some((part) => part === "..")) throw new AttachmentParserError("压缩包包含不安全路径")
}

function extractPdfText(bytes: Uint8Array): string {
  const value = decodeLatin1(bytes)
  return [...value.matchAll(/\(([^()]*)\)\s*T[Jj]/g)].map((match) => match[1]).filter((item): item is string => !!item).join("\n")
}

function decodeXmlText(value: string): string {
  return decodeHtmlEntities(value.replace(/<w:tab\s*\/>/g, "\t").replace(/<w:br\s*\/>/g, "\n").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim())
}

function xmlElementText(value: string, element: string): string | undefined {
  return value.match(new RegExp(`<${element}\\b[^>]*>([\\s\\S]*?)</${element}>`))?.[1]
}

function xmlAttribute(value: string, attribute: string): string | undefined {
  const escaped = attribute.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return value.match(new RegExp(`(?:^|\\s)${escaped}=(?:"([^"]*)"|'([^']*)')`))?.slice(1).find((item) => item !== undefined)
}

function resolveZipPath(base: string, target: string): string {
  const parts = [...(target.startsWith("/") ? [] : base.split("/").slice(0, -1)), ...target.split("/")]
  const resolved: string[] = []
  for (const part of parts) {
    if (!part || part === ".") continue
    if (part === "..") resolved.pop()
    else resolved.push(part)
  }
  return resolved.join("/")
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 10)))
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'")
}

function decodeLegacyDocument(bytes: Uint8Array): string {
  return decodeLatin1(bytes).replace(/[^\x09\x0a\x0d\x20-\x7e\u4e00-\u9fff]+/g, " ").replace(/\s+/g, " ").trim()
}

function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return decodeLatin1(bytes)
  }
}

function decodeLatin1(bytes: Uint8Array): string {
  return new TextDecoder("windows-1252").decode(bytes)
}

function inflateRaw(bytes: Uint8Array): Uint8Array {
  try {
    return new Uint8Array(inflateRawSync(bytes))
  } catch {
    throw new AttachmentParserError("ZIP deflate 数据无效")
  }
}

function gunzip(bytes: Uint8Array): Uint8Array {
  try {
    return new Uint8Array(gunzipSync(bytes))
  } catch {
    throw new AttachmentParserError("GZIP 数据无效")
  }
}

function findSignatureFromEnd(bytes: Uint8Array, signature: number): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let offset = bytes.byteLength - 4; offset >= 0; offset -= 1) if (view.getUint32(offset, true) === signature) return offset
  return -1
}

function isArchive(name: string, mime = ""): boolean {
  return ARCHIVE_EXTENSIONS.has(fileExtension(name)) || mime === "application/zip" || mime === "application/x-tar" || mime === "application/gzip" || mime === "application/x-gzip"
}

function isTextPath(path: string): boolean {
  return TEXT_EXTENSIONS.has(fileExtension(path))
}

function fileExtension(name: string): string {
  const value = name.toLowerCase()
  if (value.endsWith(".tar.gz")) return ".tgz"
  const index = value.lastIndexOf(".")
  return index < 0 ? "" : value.slice(index)
}

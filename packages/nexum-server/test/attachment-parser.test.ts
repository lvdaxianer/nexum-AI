import { expect, test } from "bun:test"
import { gzipSync } from "node:zlib"
import { parseAttachmentSource } from "../src/attachment-parser.ts"

test("parses properties and Markdown into bounded chunks with source lines", async () => {
  const result = await parseAttachmentSource({
    name: "application-dev.properties",
    mime: "text/plain",
    bytes: new TextEncoder().encode("server.port=8080\ndatabase.url=jdbc:test\n"),
  })

  expect(result.entryCount).toBe(1)
  expect(result.chunks[0]).toMatchObject({ path: "application-dev.properties", startLine: 1, endLine: 2 })
  expect(result.chunks[0]?.content).toContain("database.url")

  const markdown = await parseAttachmentSource({
    name: "README.md",
    mime: "text/markdown",
    bytes: new TextEncoder().encode("# Overview\nfirst\n## Config\nsecond"),
  })
  expect(markdown.chunks.map((chunk) => chunk.content)).toEqual(["# Overview\nfirst", "## Config\nsecond"])
})

test("parses Vue source as text instead of leaving it as an opaque binary", async () => {
  const result = await parseAttachmentSource({
    name: "Component.vue",
    mime: "application/octet-stream",
    bytes: new TextEncoder().encode("<template><main>内容</main></template>"),
  })

  expect(result.chunks[0]).toMatchObject({ path: "Component.vue", startLine: 1, endLine: 1 })
  expect(result.chunks[0]?.content).toContain("<template>")
})

test("parses DOCX and PDF text without OCR", async () => {
  const docx = buildStoredZip("word/document.xml", "<w:document><w:p><w:t>配置段落</w:t></w:p></w:document>")
  const docxResult = await parseAttachmentSource({ name: "guide.docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", bytes: docx })
  expect(docxResult.chunks[0]?.content).toContain("配置段落")

  const pdf = new TextEncoder().encode("BT (PDF text) Tj ET")
  const pdfResult = await parseAttachmentSource({ name: "guide.pdf", mime: "application/pdf", bytes: pdf })
  expect(pdfResult.chunks[0]?.content).toContain("PDF text")
})

test("parses XLSX sheets, shared strings, inline strings, and numeric cells", async () => {
  const workbook = buildStoredZipEntries([
    ["xl/workbook.xml", '<workbook><sheets><sheet name="销售" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ["xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'],
    ["xl/sharedStrings.xml", "<sst><si><t>姓名</t></si><si><t>金额</t></si></sst>"],
    ["xl/worksheets/sheet1.xml", '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>张三</t></is></c><c r="B2"><v>120.5</v></c></row></sheetData></worksheet>'],
  ])

  const result = await parseAttachmentSource({
    name: "sales.xlsx",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    bytes: workbook,
  })

  expect(result.entryCount).toBe(1)
  expect(result.summary).toContain("XLSX")
  expect(result.chunks[0]).toMatchObject({ path: "sales.xlsx#销售", startLine: 1, endLine: 2 })
  expect(result.chunks[0]?.content).toContain("A1=姓名")
  expect(result.chunks[0]?.content).toContain("A2=张三")
  expect(result.chunks[0]?.content).toContain("B2=120.5")

  const genericMime = await parseAttachmentSource({ name: "sales.xlsx", mime: "application/zip", bytes: workbook })
  expect(genericMime.chunks[0]?.content).toContain("A1=姓名")

  const archive = await parseAttachmentSource({ name: "reports.zip", mime: "application/zip", bytes: buildStoredZipEntries([["reports/sales.xlsx", workbook]]) })
  expect(archive.chunks[0]?.path).toBe("reports/sales.xlsx#销售")
})

test("parses TGZ entries and rejects unsafe archive paths", async () => {
  const archive = gzipSync(buildTar("config/application.properties", "feature.enabled=true"))
  const result = await parseAttachmentSource({ name: "source.tgz", mime: "application/gzip", bytes: archive })
  expect(result.entryCount).toBe(1)
  expect(result.chunks[0]).toMatchObject({ path: "config/application.properties", startLine: 1 })
  expect(result.chunks[0]?.content).toContain("feature.enabled")

  await expect(parseAttachmentSource({ name: "unsafe.tar", mime: "application/x-tar", bytes: buildTar("../outside.txt", "blocked") })).rejects.toThrow("路径")
})

test("supports legacy DOC fallback and keeps unknown binaries opaque", async () => {
  const doc = await parseAttachmentSource({ name: "legacy.doc", mime: "application/msword", bytes: new TextEncoder().encode("Legacy document text") })
  expect(doc.chunks[0]?.content).toContain("Legacy document text")

  const binary = await parseAttachmentSource({ name: "image.bin", mime: "application/octet-stream", bytes: new Uint8Array([0, 159, 255, 1]) })
  expect(binary.chunks).toEqual([])
  expect(binary.summary).toContain("未注册解析器")
})

test("rejects unsafe and encrypted ZIP entries", async () => {
  await expect(parseAttachmentSource({ name: "unsafe.zip", mime: "application/zip", bytes: buildStoredZip("../outside.txt", "blocked") })).rejects.toThrow("路径")

  const encrypted = buildStoredZip("secret.txt", "blocked")
  const view = new DataView(encrypted.buffer)
  view.setUint16(6, 1, true)
  view.setUint16(encrypted.byteLength - 22 - (46 + "secret.txt".length) + 8, 1, true)
  await expect(parseAttachmentSource({ name: "encrypted.zip", mime: "application/zip", bytes: encrypted })).rejects.toThrow("加密")
})

function buildStoredZip(path: string, content: string): Uint8Array {
  return buildStoredZipEntries([[path, content]])
}

function buildStoredZipEntries(entries: readonly (readonly [string, string | Uint8Array])[]): Uint8Array {
  const encoder = new TextEncoder()
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let localOffset = 0
  for (const [path, content] of entries) {
    const name = encoder.encode(path)
    const bytes = typeof content === "string" ? encoder.encode(content) : content
    const local = new Uint8Array(30 + name.length + bytes.length)
    const localView = new DataView(local.buffer)
    localView.setUint32(0, 0x04034b50, true)
    localView.setUint16(4, 20, true)
    localView.setUint16(8, 0, true)
    localView.setUint16(10, 0, true)
    localView.setUint32(18, bytes.length, true)
    localView.setUint32(22, bytes.length, true)
    localView.setUint16(26, name.length, true)
    local.set(name, 30)
    local.set(bytes, 30 + name.length)
    locals.push(local)

    const central = new Uint8Array(46 + name.length)
    const centralView = new DataView(central.buffer)
    centralView.setUint32(0, 0x02014b50, true)
    centralView.setUint16(4, 20, true)
    centralView.setUint16(6, 20, true)
    centralView.setUint16(10, 0, true)
    centralView.setUint32(20, bytes.length, true)
    centralView.setUint32(24, bytes.length, true)
    centralView.setUint16(28, name.length, true)
    centralView.setUint32(42, localOffset, true)
    central.set(name, 46)
    centrals.push(central)
    localOffset += local.length
  }
  const central = concat(...centrals)
  const end = new Uint8Array(22)
  const endView = new DataView(end.buffer)
  endView.setUint32(0, 0x06054b50, true)
  endView.setUint16(8, entries.length, true)
  endView.setUint16(10, entries.length, true)
  endView.setUint32(12, central.length, true)
  endView.setUint32(16, localOffset, true)
  return concat(...locals, central, end)
}

function buildTar(path: string, content: string): Uint8Array {
  const encoder = new TextEncoder()
  const bytes = encoder.encode(content)
  const header = new Uint8Array(512)
  header.set(encoder.encode(path), 0)
  header.set(encoder.encode(`${bytes.length.toString(8).padStart(11, "0")}\0`), 124)
  header[156] = 48
  header.set(encoder.encode("        "), 148)
  const checksum = header.reduce((sum, value) => sum + value, 0)
  header.set(encoder.encode(`${checksum.toString(8).padStart(6, "0")}\0 `), 148)
  const contentBlock = new Uint8Array(Math.ceil(bytes.length / 512) * 512)
  contentBlock.set(bytes)
  return concat(header, contentBlock, new Uint8Array(1024))
}

function concat(...parts: readonly Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.byteLength, 0))
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.byteLength
  }
  return result
}

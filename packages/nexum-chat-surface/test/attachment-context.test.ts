import { expect, test } from "bun:test"
import { utils, write } from "xlsx"
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_BATCH_MAX_BYTES,
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_COUNT,
  ATTACHMENT_LIMITS,
  createClipboardImageFile,
  createClipboardImageFiles,
  createClipboardFiles,
  parseAttachmentFile,
  validateAttachmentBatch,
  validateAttachmentFile,
} from "../src/attachment-context.ts"

test("creates a supported pasted image File with a MIME-derived name", async () => {
  const source = new File([Uint8Array.of(1, 2, 3)], "", { type: "image/png" })
  const result = createClipboardImageFile([{ kind: "file", type: "image/png", getAsFile: () => source }])

  expect(result?.name).toBe("pasted-image.png")
  expect(result?.type).toBe("image/png")
  expect(new Uint8Array(await result!.arrayBuffer())).toEqual(Uint8Array.of(1, 2, 3))
})

test("ignores text-only clipboard items and keeps a valid image beside text", () => {
  const textOnly = createClipboardImageFile([{ kind: "string", type: "text/plain", getAsFile: () => null }])
  const source = new File([Uint8Array.of(4)], "clipboard.jpg", { type: "image/jpeg" })
  const withText = createClipboardImageFile([
    { kind: "string", type: "text/plain", getAsFile: () => null },
    { kind: "file", type: "image/jpeg", getAsFile: () => source },
  ])

  expect(textOnly).toBeUndefined()
  expect(withText?.name).toBe("clipboard.jpg")
  expect(withText?.type).toBe("image/jpeg")
})

test("keeps every image item from a multi-image clipboard in order", () => {
  const first = new File([Uint8Array.of(1)], "first.png", { type: "image/png" })
  const second = new File([Uint8Array.of(2)], "second.jpeg", { type: "image/jpeg" })
  const files = createClipboardImageFiles([
    { kind: "file", type: "image/png", getAsFile: () => first },
    { kind: "string", type: "text/plain", getAsFile: () => null },
    { kind: "file", type: "image/jpeg", getAsFile: () => second },
  ])

  expect(files.map((file) => file.name)).toEqual(["first.png", "second.jpeg"])
})

test("accepts a copied non-image file while ignoring text-only clipboard items", async () => {
  const source = new File(["server.port=8080"], "application.properties", { type: "text/plain" })
  const files = createClipboardFiles([
    { kind: "string", type: "text/plain", getAsFile: () => null },
    { kind: "file", type: "text/plain", getAsFile: () => source },
  ])

  expect(files.map((file) => file.name)).toEqual(["application.properties"])
  await expect(parseAttachmentFile(files[0]!)).resolves.toMatchObject({ kind: "text", name: "application.properties" })
})

test("routes archives and over-threshold text to the Runtime resource workspace", async () => {
  const archive = await parseAttachmentFile(new File([Uint8Array.of(1, 2, 3)], "source.tgz", { type: "application/gzip" }))
  const largeText = await parseAttachmentFile(new File(["a".repeat(ATTACHMENT_LIMITS.inlineTokens * 4 + 1)], "large.properties", { type: "text/plain" }))

  expect(archive).toMatchObject({ kind: "resource", name: "source.tgz", mime: "application/gzip", sizeBytes: 3 })
  expect(largeText).toMatchObject({ kind: "resource", name: "large.properties" })
})

test("keeps arbitrary pasted images as generic attachments", async () => {
  const source = new File([Uint8Array.of(5)], "clipboard.bmp", { type: "image/bmp" })
  const result = createClipboardImageFile([{ kind: "file", type: "image/bmp", getAsFile: () => source }])

  expect(result?.name).toBe("pasted-image")
  await expect(parseAttachmentFile(result!)).resolves.toEqual({ kind: "file", name: "pasted-image", mime: "image/bmp", base64: "BQ==" })
})

test("keeps unknown binary files as safe generic attachments", async () => {
  await expect(parseAttachmentFile(new File([Uint8Array.of(0, 255, 1)], "archive.bin", { type: "application/octet-stream" }))).resolves.toEqual({
    kind: "file",
    name: "archive.bin",
    mime: "application/octet-stream",
    base64: "AP8B",
  })
})

test("parses plain text into a text attachment context", async () => {
  const result = await parseAttachmentFile(new File(["标题\n正文"], "notes.txt", { type: "text/plain" }))

  expect(result).toEqual({ kind: "text", name: "notes.txt", mime: "text/plain", text: "标题\n正文" })
})

test("parses Markdown into a text attachment context", async () => {
  const result = await parseAttachmentFile(new File(["# 标题\n\n正文"], "notes.md", { type: "text/markdown" }))

  expect(result).toEqual({ kind: "text", name: "notes.md", mime: "text/markdown", text: "# 标题\n\n正文" })
})

test("parses a small Vue source file as bounded text and keeps a large one as a resource", async () => {
  const small = await parseAttachmentFile(new File(["<template><main>内容</main></template>"], "Component.vue", { type: "application/octet-stream" }))
  const large = await parseAttachmentFile(new File(["a".repeat(ATTACHMENT_LIMITS.inlineBytes + 1)], "Large.vue", { type: "application/octet-stream" }))

  expect(small).toEqual({ kind: "text", name: "Component.vue", mime: "application/octet-stream", text: "<template><main>内容</main></template>" })
  expect(large).toMatchObject({ kind: "resource", name: "Large.vue", mime: "application/octet-stream" })
})

test("parses CSV quoting and line breaks into structured table text", async () => {
  const csv = '姓名,备注\n张三,"包含,逗号"\n李四,"第一行\n第二行"\n'
  const result = await parseAttachmentFile(new File([csv], "contacts.csv", { type: "text/csv" }))

  expect(result).toMatchObject({ kind: "text", name: "contacts.csv", mime: "text/csv" })
  expect(result.kind === "text" && result.text).toContain("## 工作表：contacts.csv")
  expect(result.kind === "text" && result.text).toContain("张三\t包含,逗号")
  expect(result.kind === "text" && result.text).toContain("李四\t第一行 第二行")
})

test("parses every non-empty XLSX worksheet with displayed values", async () => {
  const workbook = utils.book_new()
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([["姓名", "金额"], ["张三", 1200]]), "销售")
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([["状态"], ["已完成"]]), "状态")
  const bytes = write(workbook, { bookType: "xlsx", type: "array" })
  const result = await parseAttachmentFile(new File([bytes], "sales.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }))

  expect(result).toMatchObject({ kind: "text", name: "sales.xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
  expect(result.kind === "text" && result.text).toContain("## 工作表：销售")
  expect(result.kind === "text" && result.text).toContain("张三\t1200")
  expect(result.kind === "text" && result.text).toContain("## 工作表：状态")
  expect(result.kind === "text" && result.text).toContain("已完成")
})

test("extracts text from a DOCX file", async () => {
  const fixture = await Bun.file(new URL("../node_modules/mammoth/test/test-data/single-paragraph.docx", import.meta.url)).arrayBuffer()
  const result = await parseAttachmentFile(new File([fixture], "report.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }))

  expect(result).toMatchObject({ kind: "text", name: "report.docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" })
  expect(result.kind === "text" && result.text).toContain("Walking on imported air")
})

test("extracts text from a legacy DOC file", async () => {
  const encoded = await Bun.file(new URL("./fixtures/legacy-word.doc.base64", import.meta.url)).text()
  const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))
  const result = await parseAttachmentFile(new File([bytes], "report.doc", { type: "application/msword" }))

  expect(result).toMatchObject({ kind: "text", name: "report.doc", mime: "application/msword" })
  expect(result.kind === "text" && result.text).toContain("Legacy DOC attachment test")
  expect(result.kind === "text" && result.text).toContain("第二段正文")
})

test("extracts text from a PDF text layer without reading embedded images", async () => {
  const pdf = createPdf("Hello PDF attachment")
  const result = await parseAttachmentFile(new File([pdf.buffer as ArrayBuffer], "report.pdf", { type: "application/pdf" }))

  expect(result).toMatchObject({ kind: "text", name: "report.pdf", mime: "application/pdf" })
  expect(result.kind === "text" && result.text).toContain("Hello PDF attachment")
})

test("keeps PDF parsing on the main thread without build-runtime syntax", async () => {
  const source = await Bun.file(new URL("../src/attachment-context.ts", import.meta.url)).text()

  // 发布产物禁止 import.meta（会打破 webpack 4 等旧构建工具），因此不配置
  // workerSrc，由 pdfjs 回退主线程 fake worker。
  expect(source).not.toContain("import.meta")
})

for (const [name, mime] of [
  ["pixel.png", "image/png"],
  ["pixel.jpg", "image/jpeg"],
  ["pixel.gif", "image/gif"],
  ["pixel.webp", "image/webp"],
] as const) {
  test(`keeps ${name} as bounded Base64 media instead of text`, async () => {
    const result = await parseAttachmentFile(new File([Uint8Array.of(1, 2, 3, 4).buffer as ArrayBuffer], name, { type: mime }))

    expect(result).toEqual({ kind: "image", name, mime, base64: "AQIDBA==" })
  })
}

test("accepts arbitrary types and validates the 100 MiB resource ceiling", () => {
  expect(ATTACHMENT_ACCEPT).toBe("*/*")
  expect(ATTACHMENT_MAX_COUNT).toBe(10)
  expect(ATTACHMENT_MAX_BYTES).toBe(100 * 1024 * 1024)
  expect(ATTACHMENT_BATCH_MAX_BYTES).toBe(256 * 1024 * 1024)
  expect(validateAttachmentFile({ name: "report.pdf", size: ATTACHMENT_LIMITS.documentBytes })).toBeUndefined()
  expect(validateAttachmentFile({ name: "report.doc", size: ATTACHMENT_LIMITS.documentBytes })).toBeUndefined()
  expect(validateAttachmentFile({ name: "sales.csv", size: ATTACHMENT_LIMITS.tableBytes })).toBeUndefined()
  expect(validateAttachmentFile({ name: "sales.xlsx", size: ATTACHMENT_MAX_BYTES })).toBeUndefined()
  expect(validateAttachmentFile({ name: "report.doc", size: 1 })).toBeUndefined()
  expect(validateAttachmentFile({ name: "large.png", size: ATTACHMENT_LIMITS.imageBytes + 1 })).toContain("不能超过 20 MB")
  expect(validateAttachmentFile({ name: "large.bin", type: "image/png", size: ATTACHMENT_LIMITS.imageBytes + 1 })).toContain("不能超过 20 MB")
})

test("validates attachment batch count and raw byte total", () => {
  const files = Array.from({ length: ATTACHMENT_MAX_COUNT }, (_, index) => ({ name: `file-${index}.bin`, size: 1 }))
  expect(validateAttachmentBatch(files)).toBeUndefined()
  expect(validateAttachmentBatch([...files, { name: "too-many.bin", size: 1 }])).toContain("最多选择 10 个")
  expect(validateAttachmentBatch([{ name: "large-a.bin", size: ATTACHMENT_BATCH_MAX_BYTES / 2 }, { name: "large-b.bin", size: ATTACHMENT_BATCH_MAX_BYTES / 2 + 1 }])).toContain("256 MB")
  expect(validateAttachmentFile({ name: "large.bin", size: ATTACHMENT_MAX_BYTES + 1 })).toContain("100 MB")
})

test("uses the server attachment limits when provided", async () => {
  const limits = { maxFileBytes: 4 * 1024 * 1024, maxBatchBytes: 5 * 1024 * 1024, maxAttachments: 1, maxInlineImageBytes: 3 * 1024 * 1024 } as const

  expect(validateAttachmentFile({ name: "large.bin", size: 5 * 1024 * 1024 }, limits)).toContain("4 MB")
  expect(validateAttachmentFile({ name: "large.png", size: 4 * 1024 * 1024 }, limits)).toContain("3 MB")
  expect(validateAttachmentBatch([{ name: "one.bin", size: 3 }, { name: "two.bin", size: 3 }], limits)).toContain("最多选择 1 个")
  expect(validateAttachmentBatch([{ name: "one.bin", size: 6 * 1024 * 1024 }], limits)).toContain("5 MB")
  await expect(parseAttachmentFile(new File([new Uint8Array(5 * 1024 * 1024)], "large.bin"), limits)).rejects.toThrow("4 MB")
})

test("returns stable errors for empty and malformed tables", async () => {
  await expect(parseAttachmentFile(new File(["\n"], "empty.csv", { type: "text/csv" }))).rejects.toThrow(
    "无法从 CSV 附件提取表格：empty.csv",
  )
  await expect(parseAttachmentFile(new File(["not an xlsx"], "broken.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }))).rejects.toThrow(
    "无法从 XLSX 附件提取表格：broken.xlsx",
  )
})

test("routes oversized table files to the Runtime resource workspace before browser normalization", async () => {
  const csv = `value\n${"a".repeat(ATTACHMENT_LIMITS.tableTextChars)}`

  await expect(parseAttachmentFile(new File([csv], "large.csv", { type: "text/csv" }))).resolves.toMatchObject({ kind: "resource", name: "large.csv" })
})

test("returns a stable error when a document cannot be parsed", async () => {
  await expect(parseAttachmentFile(new File(["not a pdf"], "broken.pdf", { type: "application/pdf" }))).rejects.toThrow(
    "无法从 PDF 附件提取文字：broken.pdf",
  )
})

function createPdf(text: string): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${text.length + 38} >>\nstream\nBT\n/F1 18 Tf\n72 720 Td\n(${text}) Tj\nET\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ]
  let body = "%PDF-1.4\n"
  const offsets = [0]
  objects.forEach((object, index) => {
    offsets.push(body.length)
    body += `${index + 1} 0 obj\n${object}\nendobj\n`
  })
  const xref = body.length
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  offsets.slice(1).forEach((offset) => {
    body += `${String(offset).padStart(10, "0")} 00000 n \n`
  })
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new TextEncoder().encode(body)
}

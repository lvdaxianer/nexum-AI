import { expect, test } from "bun:test"
import { createCsvToolResolver } from "../src/csv.ts"
import { createDocumentToolResolver, createPdfToolResolver } from "../src/document.ts"
import { createSpreadsheetToolResolver } from "../src/spreadsheet.ts"

const context = (name: string, mime: string) => ({
  sessionID: "session-a",
  attachments: [{
    attachmentID: "attachment-1",
    name,
    extension: name.slice(name.lastIndexOf(".")),
    mime,
    sizeBytes: 10,
    status: "ready" as const,
  }],
})

test("CSV resolver contributes its group only for ready CSV attachments", async () => {
  const resolver = createCsvToolResolver()

  const empty = await resolver.resolve(context("notes.txt", "text/plain"))
  const csv = await resolver.resolve(context("sales.csv", "text/csv"))

  expect(empty).toEqual([])
  expect(csv.map((binding) => binding.definition.name)).toEqual(["csv_inspect", "csv_sample", "csv_query", "csv_aggregate"])
  expect(csv.every((binding) => typeof binding.execute === "function")).toBe(true)
})

test("Document and PDF factories share the resolver contract", async () => {
  const document = await createDocumentToolResolver().resolve(context("report.pdf", "application/pdf"))
  const pdf = await createPdfToolResolver().resolve(context("report.pdf", "application/pdf"))

  expect(document.map((binding) => binding.definition.name)).toEqual(["document_inspect", "document_search", "document_read"])
  expect(pdf.map((binding) => binding.definition.name)).toEqual(document.map((binding) => binding.definition.name))
})

test("Spreadsheet resolver matches XLSX MIME and extension", async () => {
  const resolver = createSpreadsheetToolResolver()

  const xlsx = await resolver.resolve(context("sales.xlsx", "application/octet-stream"))
  const other = await resolver.resolve(context("sales.csv", "text/csv"))

  expect(xlsx.map((binding) => binding.definition.name)).toEqual(["spreadsheet_inspect", "spreadsheet_sample"])
  expect(other).toEqual([])
})

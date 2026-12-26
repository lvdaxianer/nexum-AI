import { expect, test } from "bun:test"
import { createAttachmentToolResolver } from "../src/attachment.ts"
import { createCsvToolResolver } from "../src/csv.ts"
import { createDocumentToolResolver, createPdfToolResolver } from "../src/document.ts"
import { createJsonToolResolver } from "../src/json.ts"
import { createSpreadsheetToolResolver } from "../src/spreadsheet.ts"
import type { CsvDataSourcePort, DocumentDataSourcePort, SpreadsheetDataSourcePort } from "../src/ports.ts"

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

const csvSource = { sessionID: "session-a", attachmentID: "attachment-1", name: "sales.csv", mime: "text/csv", sizeBytes: 10 }
const csvPort: CsvDataSourcePort = {
  inspect: async () => ({ source: csvSource, columns: [], sample: [], truncated: false }),
  sample: async () => ({ source: csvSource, rows: [], truncated: false }),
  query: async () => ({ source: csvSource, rows: [], truncated: false }),
  aggregate: async () => ({ source: csvSource, groups: [] }),
}
const documentPort: DocumentDataSourcePort = {
  inspect: async () => ({}),
  search: async () => ({}),
  read: async () => ({}),
}
const spreadsheetPort: SpreadsheetDataSourcePort = {
  inspect: async () => ({}),
  sample: async () => ({}),
}

test("CSV resolver contributes its group only for ready CSV attachments", async () => {
  const resolver = createCsvToolResolver({ dataSource: csvPort })

  const empty = await resolver.resolve(context("notes.txt", "text/plain"))
  const csv = await resolver.resolve(context("sales.csv", "text/csv"))

  expect(empty).toEqual([])
  expect(csv.map((binding) => binding.definition.name)).toEqual(["csv_inspect", "csv_sample", "csv_query", "csv_aggregate"])
  expect(csv.every((binding) => typeof binding.execute === "function")).toBe(true)
})

test("Document and PDF factories share the resolver contract", async () => {
  const document = await createDocumentToolResolver({ dataSource: documentPort }).resolve(context("report.pdf", "application/pdf"))
  const pdf = await createPdfToolResolver({ dataSource: documentPort }).resolve(context("report.pdf", "application/pdf"))

  expect(document.map((binding) => binding.definition.name)).toEqual(["document_inspect", "document_search", "document_read"])
  expect(pdf.map((binding) => binding.definition.name)).toEqual(document.map((binding) => binding.definition.name))
})

test("Spreadsheet resolver matches XLSX MIME and extension", async () => {
  const resolver = createSpreadsheetToolResolver({ dataSource: spreadsheetPort })

  const xlsx = await resolver.resolve(context("sales.xlsx", "application/octet-stream"))
  const other = await resolver.resolve(context("sales.csv", "text/csv"))

  expect(xlsx.map((binding) => binding.definition.name)).toEqual(["spreadsheet_inspect", "spreadsheet_sample"])
  expect(other).toEqual([])
})

test("Resolvers without a configured data source contribute no tools", async () => {
  expect(await createAttachmentToolResolver().resolve(context("notes.txt", "text/plain"))).toEqual([])
  expect(await createCsvToolResolver().resolve(context("sales.csv", "text/csv"))).toEqual([])
  expect(await createJsonToolResolver().resolve(context("data.json", "application/json"))).toEqual([])
  expect(await createDocumentToolResolver().resolve(context("report.pdf", "application/pdf"))).toEqual([])
  expect(await createPdfToolResolver().resolve(context("report.pdf", "application/pdf"))).toEqual([])
  expect(await createSpreadsheetToolResolver().resolve(context("sales.xlsx", "application/octet-stream"))).toEqual([])
})

import { afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createFileAttachmentResourceStore } from "../src/attachment-resource.ts"
import { createCsvDataSource, CsvDataSourceError } from "../src/csv-data-source.ts"

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

async function createReadyCsv(source: string, sessionID = "session-a") {
  const root = await mkdtemp(join(tmpdir(), "nexum-csv-source-"))
  temporaryDirectories.push(root)
  const store = createFileAttachmentResourceStore({ root, maxChunkBytes: 8 })
  const bytes = new TextEncoder().encode(source)
  const resource = await store.create({ sessionID, name: "sales.csv", mime: "text/csv", sizeBytes: bytes.byteLength })
  for (let offset = 0, chunkIndex = 0; offset < bytes.byteLength; offset += 8, chunkIndex += 1) {
    await store.putChunk({ sessionID, attachmentID: resource.attachmentID, chunkIndex, bytes: bytes.slice(offset, offset + 8) })
  }
  await store.complete({ sessionID, attachmentID: resource.attachmentID })
  await store.parse({ sessionID, attachmentID: resource.attachmentID })
  return {
    resource: (await store.get(sessionID, resource.attachmentID))!,
    dataSource: createCsvDataSource({ get: store.get, read: store.readChunk }),
  }
}

test("inspects UTF-8 CSV schema and bounded samples", async () => {
  const { resource, dataSource } = await createReadyCsv("姓名,金额,已完成\n张三,120,true\n李四,80,false\n")

  const result = await dataSource.inspect({ sessionID: "session-a", attachmentID: resource.attachmentID, sampleRows: 1 })

  expect(result.source).toMatchObject({ attachmentID: resource.attachmentID, name: "sales.csv", sizeBytes: resource.sizeBytes })
  expect(result.columns).toEqual([
    { name: "姓名", type: "string", nullable: false },
    { name: "金额", type: "number", nullable: false },
    { name: "已完成", type: "boolean", nullable: false },
  ])
  expect(result.sample).toEqual([{ rowNumber: 2, values: { 姓名: "张三", 金额: "120", 已完成: "true" } }])
})

test("samples and queries quoted fields with structured filters and pagination", async () => {
  const { resource, dataSource } = await createReadyCsv('name,note,amount\n"张三","包含,逗号",120\n李四,"第一行\n第二行",80\n王五,普通,50\n')

  const sample = await dataSource.sample({ sessionID: "session-a", attachmentID: resource.attachmentID, limit: 2 })
  const first = await dataSource.query({
    sessionID: "session-a",
    attachmentID: resource.attachmentID,
    columns: ["name", "amount"],
    filters: [{ column: "amount", operator: "gte", value: 50 }],
    limit: 1,
  })
  const second = await dataSource.query({
    sessionID: "session-a",
    attachmentID: resource.attachmentID,
    columns: ["name", "amount"],
    filters: [{ column: "amount", operator: "gte", value: 50 }],
    limit: 2,
    cursor: first.nextCursor,
  })

  expect(sample.rows[0]?.values.note).toBe("包含,逗号")
  expect(sample.rows[1]?.values.note).toBe("第一行\n第二行")
  expect(first.rows).toEqual([{ rowNumber: 2, values: { name: "张三", amount: "120" } }])
  expect(first.nextCursor).toBeString()
  expect(second.rows).toEqual([
    { rowNumber: 3, values: { name: "李四", amount: "80" } },
    { rowNumber: 4, values: { name: "王五", amount: "50" } },
  ])
  expect(second.nextCursor).toBeUndefined()
})

test("aggregates bounded numeric measures by a validated column", async () => {
  const { resource, dataSource } = await createReadyCsv("region,amount\nEast,120\nWest,80\nEast,30\n")

  const result = await dataSource.aggregate({
    sessionID: "session-a",
    attachmentID: resource.attachmentID,
    groupBy: ["region"],
    measures: [
      { function: "count", as: "orders" },
      { function: "sum", column: "amount", as: "total" },
      { function: "avg", column: "amount", as: "average" },
    ],
  })

  expect(result.groups).toEqual([
    { group: { region: "East" }, values: { orders: 2, total: 150, average: 75 } },
    { group: { region: "West" }, values: { orders: 1, total: 80, average: 80 } },
  ])
})

test("rejects invalid columns, foreign sessions, and tampered cursors", async () => {
  const { resource, dataSource } = await createReadyCsv("name,amount\n张三,120\n")

  await expect(dataSource.query({ sessionID: "session-a", attachmentID: resource.attachmentID, columns: ["missing"] })).rejects.toMatchObject({ code: "invalid" })
  await expect(dataSource.inspect({ sessionID: "session-b", attachmentID: resource.attachmentID })).rejects.toMatchObject({ code: "not_found" })
  const page = await dataSource.query({ sessionID: "session-a", attachmentID: resource.attachmentID, limit: 1 })
  await expect(dataSource.query({ sessionID: "session-a", attachmentID: resource.attachmentID, cursor: `${page.nextCursor}tampered` })).rejects.toMatchObject({ code: "invalid" })
})

test("honors cancellation and never returns an unbounded result", async () => {
  const { resource, dataSource } = await createReadyCsv("name,amount\n张三,120\n")
  const controller = new AbortController()
  controller.abort()

  await expect(dataSource.sample({ sessionID: "session-a", attachmentID: resource.attachmentID, signal: controller.signal })).rejects.toBeInstanceOf(CsvDataSourceError)
  await expect(dataSource.query({ sessionID: "session-a", attachmentID: resource.attachmentID, limit: 100_000, maxBytes: 128 })).resolves.toMatchObject({ rows: expect.any(Array) })
})

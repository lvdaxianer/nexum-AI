import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import type { NexumAttachmentResourceRef } from "@nexum/protocol"
import { iterateCsvRecords, type CsvByteSource } from "./csv-stream.ts"

const DEFAULT_SAMPLE_ROWS = 20
const MAX_SAMPLE_ROWS = 100
const DEFAULT_PAGE_ROWS = 50
const MAX_PAGE_ROWS = 500
const DEFAULT_RESULT_BYTES = 64 * 1024
const MAX_RESULT_BYTES = 256 * 1024
const DEFAULT_TIMEOUT_MS = 5_000
const MAX_TIMEOUT_MS = 30_000
const MAX_GROUPS = 1_000
const MAX_CURSOR_BYTES = 4 * 1024

export type CsvResourceReader = {
  readonly get: (sessionID: string, attachmentID: string) => Promise<NexumAttachmentResourceRef | undefined>
  readonly read: (input: {
    readonly sessionID: string
    readonly attachmentID: string
    readonly offset: number
    readonly length: number
    readonly signal?: AbortSignal
  }) => Promise<Uint8Array>
}

export type CsvColumnType = "string" | "number" | "boolean" | "date"

export type CsvColumn = {
  readonly name: string
  readonly type: CsvColumnType
  readonly nullable: boolean
}

export type CsvSourceMetadata = {
  readonly sessionID: string
  readonly attachmentID: string
  readonly name: string
  readonly mime: string
  readonly sizeBytes: number
}

export type CsvRow = {
  readonly rowNumber: number
  readonly values: Readonly<Record<string, string | null>>
}

export type CsvFilter = {
  readonly column: string
  readonly operator: "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "contains"
  readonly value: string | number | boolean | null
}

export type CsvInspectInput = CsvOperationScope & {
  readonly sampleRows?: number
  readonly maxBytes?: number
  readonly timeoutMs?: number
  readonly signal?: AbortSignal
}

export type CsvSampleInput = CsvOperationScope & {
  readonly limit?: number
  readonly maxBytes?: number
  readonly timeoutMs?: number
  readonly signal?: AbortSignal
}

export type CsvQueryInput = CsvSampleInput & {
  readonly columns?: readonly string[]
  readonly filters?: readonly CsvFilter[]
  readonly cursor?: string
}

export type CsvAggregateMeasure = {
  readonly function: "count" | "sum" | "avg" | "min" | "max"
  readonly column?: string
  readonly as?: string
}

export type CsvAggregateInput = CsvOperationScope & {
  readonly groupBy?: readonly string[]
  readonly measures: readonly CsvAggregateMeasure[]
  readonly maxGroups?: number
  readonly maxBytes?: number
  readonly timeoutMs?: number
  readonly signal?: AbortSignal
}

type CsvOperationScope = {
  readonly sessionID: string
  readonly attachmentID: string
}

export type CsvInspectResult = {
  readonly source: CsvSourceMetadata
  readonly columns: readonly CsvColumn[]
  readonly sample: readonly CsvRow[]
  readonly truncated: boolean
}

export type CsvRowsResult = {
  readonly source: CsvSourceMetadata
  readonly rows: readonly CsvRow[]
  readonly truncated: boolean
  readonly nextCursor?: string
}

export type CsvAggregateResult = {
  readonly source: CsvSourceMetadata
  readonly groups: readonly {
    readonly group: Readonly<Record<string, string | null>>
    readonly values: Readonly<Record<string, number | null>>
  }[]
}

export type CsvDataSource = {
  readonly inspect: (input: CsvInspectInput) => Promise<CsvInspectResult>
  readonly sample: (input: CsvSampleInput) => Promise<CsvRowsResult>
  readonly query: (input: CsvQueryInput) => Promise<CsvRowsResult>
  readonly aggregate: (input: CsvAggregateInput) => Promise<CsvAggregateResult>
}

export type CsvDataSourceErrorCode = "invalid" | "not_found" | "not_ready" | "parse_failed" | "timeout" | "cancelled" | "result_too_large"

export class CsvDataSourceError extends Error {
  readonly code: CsvDataSourceErrorCode

  constructor(code: CsvDataSourceErrorCode, message: string) {
    super(message)
    this.name = "CsvDataSourceError"
    this.code = code
  }
}

export function createCsvDataSource(reader: CsvResourceReader, options: { readonly cursorSecret?: string } = {}): CsvDataSource {
  const cursorSecret = options.cursorSecret ?? randomBytes(32).toString("hex")

  return {
    inspect: (input) => inspectCsv(reader, cursorSecret, input),
    sample: (input) => queryCsv(reader, cursorSecret, { ...input, columns: undefined, filters: undefined }),
    query: (input) => queryCsv(reader, cursorSecret, input),
    aggregate: (input) => aggregateCsv(reader, input),
  }
}

async function inspectCsv(reader: CsvResourceReader, cursorSecret: string, input: CsvInspectInput): Promise<CsvInspectResult> {
  const operation = await prepareOperation(reader, input)
  const sampleRows = boundedInteger(input.sampleRows, DEFAULT_SAMPLE_ROWS, 1, MAX_SAMPLE_ROWS)
  const maxBytes = boundedBytes(input.maxBytes)
  const deadline = createDeadline(input.timeoutMs)
  const rows: CsvRow[] = []
  let truncated = false
  for await (const record of iterateRecords(operation.source, input.signal, deadline)) {
    if (record.rowNumber === 1) {
      operation.schema = createSchema(record.fields)
      continue
    }
    operation.schema = refineSchema(operation.schema!, record.fields, record.rowNumber === 2)
    const row = toRow(operation.schema, record.rowNumber, record.fields)
    if (rows.length >= sampleRows || !fitsResult(rows, row, maxBytes)) {
      truncated = true
      break
    }
    rows.push(row)
  }
  if (!operation.schema) throw new CsvDataSourceError("parse_failed", "CSV 缺少表头")
  return { source: operation.metadata, columns: operation.schema, sample: rows, truncated }
}

async function queryCsv(reader: CsvResourceReader, cursorSecret: string, input: CsvQueryInput): Promise<CsvRowsResult> {
  const operation = await prepareOperation(reader, input)
  const pageRows = boundedInteger(input.limit, DEFAULT_PAGE_ROWS, 1, MAX_PAGE_ROWS)
  const maxBytes = boundedBytes(input.maxBytes)
  const deadline = createDeadline(input.timeoutMs)
  const query = { columns: input.columns ?? [], filters: input.filters ?? [] }
  const queryHash = stableHash(query)
  const cursor = input.cursor === undefined ? undefined : readCursor(cursorSecret, input.cursor, input.sessionID, input.attachmentID, queryHash)
  const rows: CsvRow[] = []
  let truncated = false
  let lastReturnedRow = cursor?.nextRow === undefined ? 1 : cursor.nextRow - 1
  let schema: readonly CsvColumn[] | undefined
  for await (const record of iterateRecords(operation.source, input.signal, deadline)) {
    if (record.rowNumber === 1) {
      schema = createSchema(record.fields)
      operation.schema = schema
      validateQuery(schema, input.columns, input.filters)
      continue
    }
    if (!schema) throw new CsvDataSourceError("parse_failed", "CSV 缺少表头")
    schema = refineSchema(schema, record.fields, record.rowNumber === 2)
    operation.schema = schema
    if (cursor && record.rowNumber < cursor.nextRow) continue
    const row = toRow(schema, record.rowNumber, record.fields, input.columns)
    if (!matches(row, input.filters ?? [], schema)) continue
    if (rows.length >= pageRows || !fitsResult(rows, row, maxBytes)) {
      truncated = true
      break
    }
    rows.push(row)
    lastReturnedRow = record.rowNumber
  }
  if (!schema) throw new CsvDataSourceError("parse_failed", "CSV 缺少表头")
  return {
    source: operation.metadata,
    rows,
    truncated,
    ...(truncated && rows.length > 0 ? { nextCursor: writeCursor(cursorSecret, { sessionID: input.sessionID, attachmentID: input.attachmentID, queryHash, nextRow: lastReturnedRow + 1 }) } : {}),
  }
}

async function aggregateCsv(reader: CsvResourceReader, input: CsvAggregateInput): Promise<CsvAggregateResult> {
  const operation = await prepareOperation(reader, input)
  const deadline = createDeadline(input.timeoutMs)
  const maxGroups = boundedInteger(input.maxGroups, MAX_GROUPS, 1, MAX_GROUPS)
  const maxBytes = boundedBytes(input.maxBytes)
  let schema: readonly CsvColumn[] | undefined
  const groupMap = new Map<string, { readonly group: Readonly<Record<string, string | null>>; readonly rows: CsvRow[] }>()
  for await (const record of iterateRecords(operation.source, input.signal, deadline)) {
    if (record.rowNumber === 1) {
      schema = createSchema(record.fields)
      operation.schema = schema
      validateAggregate(schema, input.groupBy ?? [], input.measures)
      continue
    }
    if (!schema) throw new CsvDataSourceError("parse_failed", "CSV 缺少表头")
    schema = refineSchema(schema, record.fields, record.rowNumber === 2)
    operation.schema = schema
    const row = toRow(schema, record.rowNumber, record.fields)
    const group = Object.fromEntries((input.groupBy ?? []).map((column) => [column, row.values[column] ?? null]))
    const key = JSON.stringify(group)
    const existing = groupMap.get(key)
    if (existing) {
      existing.rows.push(row)
      continue
    }
    if (groupMap.size >= maxGroups) throw new CsvDataSourceError("result_too_large", "CSV 分组结果超过上限")
    groupMap.set(key, { group, rows: [row] })
  }
  if (!schema) throw new CsvDataSourceError("parse_failed", "CSV 缺少表头")
  const groups = [...groupMap.values()]
    .sort((left, right) => JSON.stringify(left.group).localeCompare(JSON.stringify(right.group)))
    .map((entry) => ({ group: entry.group, values: aggregateMeasures(entry.rows, input.measures) }))
  if (JSON.stringify(groups).length > maxBytes) throw new CsvDataSourceError("result_too_large", "CSV 聚合结果超过字节上限")
  return { source: operation.metadata, groups }
}

async function prepareOperation(reader: CsvResourceReader, input: CsvOperationScope) {
  const resource = await reader.get(input.sessionID, input.attachmentID)
  if (!resource) throw new CsvDataSourceError("not_found", "CSV 附件资源不存在或不属于当前 Session")
  if (resource.status !== "ready") throw new CsvDataSourceError("not_ready", "CSV 附件资源尚未 ready")
  if (resource.mime.toLowerCase() !== "text/csv" && !resource.name.toLowerCase().endsWith(".csv")) throw new CsvDataSourceError("invalid", "附件不是 CSV")
  return {
    metadata: { sessionID: input.sessionID, attachmentID: resource.attachmentID, name: resource.name, mime: resource.mime, sizeBytes: resource.sizeBytes },
    source: {
      sizeBytes: resource.sizeBytes,
      read: (offset: number, length: number, signal?: AbortSignal) => reader.read({ ...input, offset, length, signal }),
    } satisfies CsvByteSource,
    schema: undefined as readonly CsvColumn[] | undefined,
  }
}

async function* iterateRecords(source: CsvByteSource, signal: AbortSignal | undefined, deadline: number): AsyncGenerator<{ readonly rowNumber: number; readonly fields: readonly string[] }> {
  try {
    for await (const record of iterateCsvRecords(source, { signal })) {
      assertBudget(signal, deadline)
      yield record
    }
  } catch (error) {
    if (error instanceof CsvDataSourceError) throw error
    if (signal?.aborted) throw new CsvDataSourceError("cancelled", "CSV 扫描已取消")
    if (error instanceof Error && error.message.includes("limit")) throw new CsvDataSourceError("result_too_large", error.message)
    throw new CsvDataSourceError("parse_failed", error instanceof Error ? error.message : "CSV 解析失败")
  }
}

function createSchema(header: readonly string[]): readonly CsvColumn[] {
  if (header.length === 0 || header.some((name) => name.trim() === "")) throw new CsvDataSourceError("parse_failed", "CSV 表头不能为空")
  const names = header.map((name) => name.trim())
  if (new Set(names).size !== names.length) throw new CsvDataSourceError("parse_failed", "CSV 表头不能重复")
  return names.map((name) => ({ name, type: "string", nullable: false }))
}

function refineSchema(schema: readonly CsvColumn[], fields: readonly string[], inferTypes: boolean): readonly CsvColumn[] {
  return schema.map((column, index) => {
    const value = fields[index] ?? ""
    return {
      ...column,
      ...(inferTypes && value !== "" ? { type: inferColumnType(value) } : {}),
      nullable: column.nullable || value === "",
    }
  })
}

function inferColumnType(value: string): CsvColumnType {
  if (value === "true" || value === "false") return "boolean"
  if (value !== "" && Number.isFinite(Number(value))) return "number"
  if (/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)?$/.test(value) && !Number.isNaN(Date.parse(value))) return "date"
  return "string"
}

function toRow(schema: readonly CsvColumn[], rowNumber: number, fields: readonly string[], columns?: readonly string[]): CsvRow {
  if (fields.length !== schema.length) throw new CsvDataSourceError("parse_failed", `CSV 第 ${rowNumber} 行列数不一致`)
  const selected = columns ?? schema.map((column) => column.name)
  return { rowNumber, values: Object.fromEntries(selected.map((column) => [column, fields[schema.findIndex((item) => item.name === column)] || null])) }
}

function validateQuery(schema: readonly CsvColumn[], columns: readonly string[] | undefined, filters: readonly CsvFilter[] | undefined) {
  const names = new Set(schema.map((column) => column.name))
  if (columns?.some((column) => !names.has(column))) throw new CsvDataSourceError("invalid", "CSV 查询引用了不存在的列")
  if (filters?.some((filter) => !names.has(filter.column))) throw new CsvDataSourceError("invalid", "CSV 过滤条件引用了不存在的列")
}

function validateAggregate(schema: readonly CsvColumn[], groupBy: readonly string[], measures: readonly CsvAggregateMeasure[]) {
  const names = new Set(schema.map((column) => column.name))
  if (groupBy.some((column) => !names.has(column))) throw new CsvDataSourceError("invalid", "CSV 分组引用了不存在的列")
  if (measures.length === 0 || measures.some((measure) => measure.function !== "count" && (!measure.column || !names.has(measure.column)))) throw new CsvDataSourceError("invalid", "CSV 聚合列无效")
}

function matches(row: CsvRow, filters: readonly CsvFilter[], schema: readonly CsvColumn[]): boolean {
  return filters.every((filter) => {
    const value = row.values[filter.column] ?? null
    if (filter.operator === "contains") return typeof value === "string" && value.includes(String(filter.value))
    if (filter.operator === "eq") return compareValue(value, filter.value, schema, filter.column) === 0
    if (filter.operator === "neq") return compareValue(value, filter.value, schema, filter.column) !== 0
    const comparison = compareValue(value, filter.value, schema, filter.column)
    if (filter.operator === "gt") return comparison > 0
    if (filter.operator === "gte") return comparison >= 0
    if (filter.operator === "lt") return comparison < 0
    return comparison <= 0
  })
}

function compareValue(left: string | null, right: string | number | boolean | null, schema: readonly CsvColumn[], column: string): number {
  if (left === null || right === null) return left === right ? 0 : left === null ? -1 : 1
  const type = schema.find((item) => item.name === column)?.type
  if (type === "number") return Number(left) - Number(right)
  if (type === "boolean") return Number(left === "true") - Number(right === true)
  return left.localeCompare(String(right))
}

function aggregateMeasures(rows: readonly CsvRow[], measures: readonly CsvAggregateMeasure[]): Readonly<Record<string, number | null>> {
  return Object.fromEntries(measures.map((measure, index) => {
    const name = measure.as ?? `${measure.function}_${measure.column ?? "rows"}_${index + 1}`
    if (measure.function === "count") return [name, rows.length]
    const values = rows.map((row) => Number(row.values[measure.column!] ?? "")).filter(Number.isFinite)
    if (values.length === 0) return [name, null]
    if (measure.function === "sum") return [name, values.reduce((sum, value) => sum + value, 0)]
    if (measure.function === "avg") return [name, values.reduce((sum, value) => sum + value, 0) / values.length]
    if (measure.function === "min") return [name, Math.min(...values)]
    return [name, Math.max(...values)]
  }))
}

function fitsResult(rows: readonly CsvRow[], row: CsvRow, maxBytes: number): boolean {
  return JSON.stringify([...rows, row]).length <= maxBytes
}

function boundedInteger(value: number | undefined, fallback: number, minimum: number, maximum: number): number {
  if (value === undefined) return fallback
  if (!Number.isSafeInteger(value) || value < minimum) throw new CsvDataSourceError("invalid", "CSV limit 无效")
  return Math.min(value, maximum)
}

function boundedBytes(value: number | undefined): number {
  if (value === undefined) return DEFAULT_RESULT_BYTES
  if (!Number.isSafeInteger(value) || value < 128) throw new CsvDataSourceError("invalid", "CSV maxBytes 无效")
  return Math.min(value, MAX_RESULT_BYTES)
}

function createDeadline(timeoutMs: number | undefined): number {
  const timeout = boundedInteger(timeoutMs, DEFAULT_TIMEOUT_MS, 1, MAX_TIMEOUT_MS)
  return Date.now() + timeout
}

function assertBudget(signal: AbortSignal | undefined, deadline: number) {
  if (signal?.aborted) throw new CsvDataSourceError("cancelled", "CSV 扫描已取消")
  if (Date.now() > deadline) throw new CsvDataSourceError("timeout", "CSV 扫描超时")
}

function writeCursor(secret: string, payload: { readonly sessionID: string; readonly attachmentID: string; readonly queryHash: string; readonly nextRow: number }): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url")
  const signature = createHmac("sha256", secret).update(encoded).digest("base64url")
  return `${encoded}.${signature}`
}

function readCursor(secret: string, cursor: string, sessionID: string, attachmentID: string, queryHash: string): { readonly nextRow: number } {
  if (cursor.length > MAX_CURSOR_BYTES) throw new CsvDataSourceError("invalid", "CSV cursor 无效")
  const [encoded, signature] = cursor.split(".")
  if (!encoded || !signature) throw new CsvDataSourceError("invalid", "CSV cursor 无效")
  const expected = createHmac("sha256", secret).update(encoded).digest("base64url")
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new CsvDataSourceError("invalid", "CSV cursor 签名无效")
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Record<string, unknown>
    if (payload.sessionID !== sessionID || payload.attachmentID !== attachmentID || payload.queryHash !== queryHash || typeof payload.nextRow !== "number" || !Number.isSafeInteger(payload.nextRow) || payload.nextRow < 2) throw new Error("cursor binding mismatch")
    return { nextRow: payload.nextRow }
  } catch {
    throw new CsvDataSourceError("invalid", "CSV cursor 内容无效")
  }
}

function stableHash(value: unknown): string {
  return createHmac("sha256", "nexum-csv-query").update(stableJson(value)).digest("hex")
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`
  if (typeof value === "object" && value !== null) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`).join(",")}}`
  return JSON.stringify(value) ?? "null"
}

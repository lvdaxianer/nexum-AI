import {
  createNexumToolSuccess,
  type NexumJsonObject,
  type NexumJsonValue,
  type NexumToolDefinition,
  type NexumToolGroup,
} from "@nexum/protocol"
import {
  attachmentCitation,
  executeNexumToolInput,
  optionalInteger,
  optionalString,
  optionalStringArray,
  requireArray,
  requireObject,
  requireSessionID,
  requireString,
  rejectUnknownKeys,
  unavailableExecutor,
} from "./input.ts"
import type { CsvAggregateMeasure, CsvDataSourcePort, CsvFilter } from "./ports.ts"
import type { NexumToolGroupRegistration } from "./registry.ts"
import type { NexumToolResolver } from "@nexum/core"
import { createNexumFunctionCallingToolResolver, attachmentMatches } from "./resolver.ts"

const GROUP_ID = "dataset.csv"
const group: NexumToolGroup = {
  id: GROUP_ID,
  version: "1",
  name: "CSV dataset tools",
  description: "Inspect, sample, filter, paginate, and aggregate CSV attachments.",
  safety: "readonly",
  tools: [],
}

const definitions = [
  definition("csv_inspect", "Read CSV headers, inferred column types, and a bounded sample."),
  definition("csv_sample", "Read the first bounded page of CSV rows."),
  definition("csv_query", "Read CSV rows using columns, structured filters, and a cursor."),
  definition("csv_aggregate", "Compute bounded count and numeric aggregates over CSV rows."),
] as const

export function createCsvTools(port?: CsvDataSourcePort): NexumToolGroupRegistration {
  const missing = unavailableExecutor("CSV data source is not configured")
  const tools = [
    {
      definition: definitions[0],
      execute: port === undefined ? missing : async (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({
        sessionID: requireSessionID(invocation),
        attachmentID: requireString(input, "attachmentID"),
        sampleRows: optionalInteger(input, "sampleRows", 20, 1, 100),
        maxBytes: optionalInteger(input, "maxBytes", 64 * 1024, 1, 256 * 1024),
        timeoutMs: optionalInteger(input, "timeoutMs", 5_000, 100, 30_000),
      }), async (input) => {
        const result = await port.inspect(input)
        return createNexumToolSuccess({ result }, attachmentCitation(result.source.attachmentID, result.source.name))
      }),
    },
    {
      definition: definitions[1],
      execute: port === undefined ? missing : async (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({
        sessionID: requireSessionID(invocation),
        attachmentID: requireString(input, "attachmentID"),
        limit: optionalInteger(input, "limit", 50, 1, 500),
        maxBytes: optionalInteger(input, "maxBytes", 64 * 1024, 1, 256 * 1024),
        timeoutMs: optionalInteger(input, "timeoutMs", 5_000, 100, 30_000),
      }), async (input) => {
        const result = await port.sample(input)
        return createNexumToolSuccess({ result }, attachmentCitation(result.source.attachmentID, result.source.name))
      }),
    },
    {
      definition: definitions[2],
      execute: port === undefined ? missing : async (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => {
        rejectUnknownKeys(input, ["attachmentID", "columns", "filters", "limit", "maxBytes", "timeoutMs", "cursor"])
        return {
          sessionID: requireSessionID(invocation),
          attachmentID: requireString(input, "attachmentID"),
          columns: optionalStringArray(input, "columns"),
          filters: optionalFilters(input),
          limit: optionalInteger(input, "limit", 50, 1, 500),
          maxBytes: optionalInteger(input, "maxBytes", 64 * 1024, 1, 256 * 1024),
          timeoutMs: optionalInteger(input, "timeoutMs", 5_000, 100, 30_000),
          cursor: optionalString(input, "cursor"),
        }
      }, async (input) => {
        const result = await port.query(input)
        return createNexumToolSuccess({ result }, attachmentCitation(result.source.attachmentID, result.source.name))
      }),
    },
    {
      definition: definitions[3],
      execute: port === undefined ? missing : async (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({
        sessionID: requireSessionID(invocation),
        attachmentID: requireString(input, "attachmentID"),
        groupBy: optionalStringArray(input, "groupBy"),
        measures: parseMeasures(requireArray(input, "measures")),
        maxGroups: optionalInteger(input, "maxGroups", 1000, 1, 1000),
        maxBytes: optionalInteger(input, "maxBytes", 64 * 1024, 1, 256 * 1024),
        timeoutMs: optionalInteger(input, "timeoutMs", 5_000, 100, 30_000),
      }), async (input) => {
        const result = await port.aggregate(input)
        return createNexumToolSuccess({ result }, attachmentCitation(result.source.attachmentID, result.source.name))
      }),
    },
  ]
  return { group: { ...group, tools: definitions }, tools }
}

export function createCsvToolResolver(options: { readonly dataSource?: CsvDataSourcePort } = {}): NexumToolResolver {
  return createNexumFunctionCallingToolResolver({
    resolverID: "function-calling.csv",
    executable: options.dataSource !== undefined,
    registration: createCsvTools(options.dataSource),
    matches: (context) => attachmentMatches(context, [".csv"], ["text/csv", "application/csv"]),
  })
}

function definition(id: string, description: string): NexumToolDefinition {
  const base = { type: "object", additionalProperties: false, required: ["attachmentID"], properties: { attachmentID: { type: "string", minLength: 1 } } } as const
  if (id === "csv_inspect") return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { ...base, properties: { ...base.properties, sampleRows: { type: "integer", minimum: 1, maximum: 100 }, maxBytes: { type: "integer", minimum: 1, maximum: 262144 }, timeoutMs: { type: "integer", minimum: 100, maximum: 30000 } } }, outputSchema: { type: "object", required: ["result"] }, safety: "readonly", source: "builtin" }
  if (id === "csv_sample") return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { ...base, properties: { ...base.properties, limit: { type: "integer", minimum: 1, maximum: 500 }, maxBytes: { type: "integer", minimum: 1, maximum: 262144 }, timeoutMs: { type: "integer", minimum: 100, maximum: 30000 } } }, outputSchema: { type: "object", required: ["result"] }, safety: "readonly", source: "builtin" }
  if (id === "csv_query") return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { ...base, properties: { ...base.properties, columns: { type: "array", items: { type: "string" } }, filters: { type: "array", items: { type: "object" } }, limit: { type: "integer", minimum: 1, maximum: 500 }, maxBytes: { type: "integer", minimum: 1, maximum: 262144 }, timeoutMs: { type: "integer", minimum: 100, maximum: 30000 }, cursor: { type: "string" } } }, outputSchema: { type: "object", required: ["result"] }, safety: "readonly", source: "builtin" }
  return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { ...base, properties: { ...base.properties, groupBy: { type: "array", items: { type: "string" } }, measures: { type: "array", minItems: 1, items: { type: "object" } }, maxGroups: { type: "integer", minimum: 1, maximum: 1000 }, maxBytes: { type: "integer", minimum: 1, maximum: 262144 }, timeoutMs: { type: "integer", minimum: 100, maximum: 30000 } } }, outputSchema: { type: "object", required: ["result"] }, safety: "readonly", source: "builtin" }
}

function optionalFilters(input: NexumJsonObject): readonly CsvFilter[] | undefined {
  const value = input.filters
  if (value === undefined) return undefined
  if (!Array.isArray(value)) throw new Error("filters must be an array")
  return value.map((item) => {
    const filter = requireObject(item, "filter")
    const operator = requireString(filter, "operator")
    if (!("eq" === operator || "neq" === operator || "gt" === operator || "gte" === operator || "lt" === operator || "lte" === operator || "contains" === operator)) throw new Error("filter operator is invalid")
    const value = filter.value
    if (!(value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean")) throw new Error("filter value is invalid")
    return { column: requireString(filter, "column"), operator, value }
  })
}

function parseMeasures(values: readonly NexumJsonValue[]): readonly CsvAggregateMeasure[] {
  if (values.length === 0 || values.length > 20) throw new Error("measures must contain between 1 and 20 items")
  return values.map((value) => {
    const measure = requireObject(value, "measure")
    const functionName = requireString(measure, "function")
    if (!(functionName === "count" || functionName === "sum" || functionName === "avg" || functionName === "min" || functionName === "max")) throw new Error("measure function is invalid")
    return { function: functionName, column: optionalString(measure, "column"), as: optionalString(measure, "as") }
  })
}

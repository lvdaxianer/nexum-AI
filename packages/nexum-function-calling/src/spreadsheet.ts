import { createNexumToolSuccess, type NexumJsonValue, type NexumToolDefinition, type NexumToolGroup } from "@nexum/protocol"
import type { NexumToolResolver } from "@nexum/core"
import { createNexumFunctionCallingToolResolver, attachmentMatches } from "./resolver.ts"
import { executeNexumToolInput, optionalInteger, requireSessionID, requireString, unavailableExecutor } from "./input.ts"
import type { SpreadsheetDataSourcePort } from "./ports.ts"
import type { NexumToolGroupRegistration } from "./registry.ts"

const GROUP_ID = "spreadsheet.readonly"
const definitions = [
  createDefinition("spreadsheet_inspect", "Inspect workbook sheets and bounded column metadata."),
  createDefinition("spreadsheet_sample", "Read a bounded sample from a workbook sheet."),
] as const

export function createSpreadsheetTools(port?: SpreadsheetDataSourcePort): NexumToolGroupRegistration {
  const missing = unavailableExecutor("spreadsheet data source is not configured")
  const tools = [
    {
      definition: definitions[0],
      execute: port === undefined ? missing : async (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), attachmentID: requireString(input, "attachmentID") }), async (input) => createNexumToolSuccess({ result: await port.inspect(input) })),
    },
    {
      definition: definitions[1],
      execute: port === undefined ? missing : async (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), attachmentID: requireString(input, "attachmentID"), sheet: requireString(input, "sheet"), limit: optionalInteger(input, "limit", 50, 1, 500) }), async (input) => createNexumToolSuccess({ result: await port.sample(input) })),
    },
  ]
  const group: NexumToolGroup = {
    id: GROUP_ID,
    version: "1",
    name: "Spreadsheet read-only tools",
    description: "Inspect and sample XLSX workbook attachments.",
    safety: "readonly",
    tools: definitions,
  }
  return { group, tools }
}

export function createSpreadsheetToolResolver(options: { readonly dataSource?: SpreadsheetDataSourcePort } = {}): NexumToolResolver {
  return createNexumFunctionCallingToolResolver({
    resolverID: "function-calling.spreadsheet",
    executable: options.dataSource !== undefined,
    registration: createSpreadsheetTools(options.dataSource),
    matches: (context) => attachmentMatches(
      context,
      [".xlsx", ".xlsm", ".xls"],
      ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel", "application/vnd.ms-excel.sheet.macroenabled.12"],
    ),
  })
}

function createDefinition(id: string, description: string): NexumToolDefinition {
  const properties: Record<string, NexumJsonValue> = { attachmentID: { type: "string", minLength: 1 } }
  if (id === "spreadsheet_sample") properties.sheet = { type: "string", minLength: 1 }
  if (id === "spreadsheet_sample") properties.limit = { type: "integer", minimum: 1, maximum: 500 }
  return {
    id,
    version: "1",
    groupID: GROUP_ID,
    description,
    inputSchema: { type: "object", additionalProperties: false, required: id === "spreadsheet_sample" ? ["attachmentID", "sheet"] : ["attachmentID"], properties },
    outputSchema: { type: "object", required: ["result"] },
    safety: "readonly",
    source: "builtin",
  }
}

import { createNexumToolSuccess, type NexumToolDefinition } from "@nexum/protocol"
import { attachmentCitation, executeNexumToolInput, optionalInteger, requireSessionID, requireString, unavailableExecutor } from "./input.ts"
import type { JsonDataSourcePort } from "./ports.ts"
import type { NexumToolGroupRegistration } from "./registry.ts"
import type { NexumToolResolver } from "@nexum/core"
import { createNexumFunctionCallingToolResolver, attachmentMatches } from "./resolver.ts"

const GROUP_ID = "dataset.json"
const definitions = [
  createDefinition("json_inspect", "Inspect JSON structure with a bounded result."),
  createDefinition("json_query", "Read a bounded JSON value by a path."),
] as const

export function createJsonTools(port?: JsonDataSourcePort): NexumToolGroupRegistration {
  const missing = unavailableExecutor("JSON data source is not configured")
  const tools = [
    {
      definition: definitions[0],
      execute: port === undefined ? missing : async (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({
        sessionID: requireSessionID(invocation), attachmentID: requireString(input, "attachmentID"), maxBytes: optionalInteger(input, "maxBytes", 64 * 1024, 1, 256 * 1024),
      }), async (input) => {
        const result = await port.inspect(input)
        return createNexumToolSuccess({ result }, attachmentCitation(input.attachmentID))
      }),
    },
    {
      definition: definitions[1],
      execute: port === undefined ? missing : async (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({
        sessionID: requireSessionID(invocation), attachmentID: requireString(input, "attachmentID"), path: requireString(input, "path"), limit: optionalInteger(input, "limit", 100, 1, 500),
      }), async (input) => {
        const result = await port.query(input)
        return createNexumToolSuccess({ result }, attachmentCitation(input.attachmentID))
      }),
    },
  ]
  return { group: { id: GROUP_ID, version: "1", name: "JSON dataset tools", description: "Inspect and query JSON attachments.", safety: "readonly", tools: definitions }, tools }
}

export function createJsonToolResolver(options: { readonly dataSource?: JsonDataSourcePort } = {}): NexumToolResolver {
  return createNexumFunctionCallingToolResolver({
    resolverID: "function-calling.json",
    executable: options.dataSource !== undefined,
    registration: createJsonTools(options.dataSource),
    matches: (context) => attachmentMatches(context, [".json"], ["application/json"]),
  })
}

function createDefinition(id: string, description: string): NexumToolDefinition {
  const properties = { attachmentID: { type: "string", minLength: 1 }, ...(id === "json_inspect" ? { maxBytes: { type: "integer", minimum: 1, maximum: 262144 } } : { path: { type: "string", minLength: 1 }, limit: { type: "integer", minimum: 1, maximum: 500 } }) }
  return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { type: "object", additionalProperties: false, required: ["attachmentID", ...(id === "json_query" ? ["path"] : [])], properties }, outputSchema: { type: "object", required: ["result"] }, safety: "readonly", source: "builtin" }
}

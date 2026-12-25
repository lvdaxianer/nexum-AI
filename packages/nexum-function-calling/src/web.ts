import { createNexumToolSuccess, type NexumJsonObject, type NexumToolDefinition } from "@nexum/protocol"
import { executeNexumToolInput, optionalInteger, requireSessionID, requireString, sourceCitation, unavailableExecutor } from "./input.ts"
import type { WebDataSourcePort } from "./ports.ts"
import type { NexumToolGroupRegistration } from "./registry.ts"

const GROUP_ID = "web.readonly"

export function createWebReadonlyTools(port?: WebDataSourcePort): NexumToolGroupRegistration {
  const definitions = [definition("web_search", "Search the web with bounded results."), definition("web_open", "Open a bounded external web resource.")] as const
  const missing = unavailableExecutor("web data source is not configured")
  const tools = [
    { definition: definitions[0], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), query: requireString(input, "query"), limit: optionalInteger(input, "limit", 10, 1, 50) }), async (input) => createNexumToolSuccess({ result: await port.search(input) }, sourceCitation("external", input.sessionID, "web search"))) },
    { definition: definitions[1], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), url: requireString(input, "url"), maxBytes: optionalInteger(input, "maxBytes", 64 * 1024, 1, 256 * 1024) }), async (input) => createNexumToolSuccess({ result: await port.open(input) }, sourceCitation("external", input.url, "web open"))) },
  ]
  return { group: { id: GROUP_ID, version: "1", name: "Web read-only tools", description: "Search and read external web resources without mutation.", safety: "readonly", tools: definitions }, tools }
}

function definition(id: string, description: string): NexumToolDefinition {
  const properties = (id === "web_search"
    ? { query: { type: "string", minLength: 1 }, limit: { type: "integer", minimum: 1, maximum: 50 } }
    : { url: { type: "string", minLength: 1 }, maxBytes: { type: "integer", minimum: 1, maximum: 262144 } }) as NexumJsonObject
  return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { type: "object", additionalProperties: false, required: id === "web_search" ? ["query"] : ["url"], properties }, outputSchema: { type: "object", required: ["result"] }, safety: "readonly", source: "builtin" }
}

import { createNexumToolSuccess, type NexumToolDefinition } from "@nexum/protocol"
import { attachmentCitation, executeNexumToolInput, optionalInteger, requireSessionID, requireString, unavailableExecutor } from "./input.ts"
import type { DocumentDataSourcePort } from "./ports.ts"
import type { NexumToolGroupRegistration } from "./registry.ts"
import type { NexumToolResolver } from "@nexum/core"
import { createNexumFunctionCallingToolResolver, attachmentMatches } from "./resolver.ts"

const GROUP_ID = "document.readonly"
const definitions = [
  createDefinition("document_inspect", "Inspect a document attachment."),
  createDefinition("document_search", "Search document text with bounded snippets."),
  createDefinition("document_read", "Read a bounded document locator."),
] as const

export function createDocumentTools(port?: DocumentDataSourcePort): NexumToolGroupRegistration {
  const missing = unavailableExecutor("document data source is not configured")
  const tools = [
    {
      definition: definitions[0],
      execute: port === undefined ? missing : async (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), attachmentID: requireString(input, "attachmentID") }), async (input) => createNexumToolSuccess({ result: await port.inspect(input) }, attachmentCitation(input.attachmentID))),
    },
    {
      definition: definitions[1],
      execute: port === undefined ? missing : async (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), attachmentID: requireString(input, "attachmentID"), query: requireString(input, "query"), limit: optionalInteger(input, "limit", 20, 1, 50) }), async (input) => createNexumToolSuccess({ result: await port.search(input) }, attachmentCitation(input.attachmentID))),
    },
    {
      definition: definitions[2],
      execute: port === undefined ? missing : async (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), attachmentID: requireString(input, "attachmentID"), locator: requireString(input, "locator"), maxBytes: optionalInteger(input, "maxBytes", 64 * 1024, 1, 256 * 1024) }), async (input) => createNexumToolSuccess({ result: await port.read(input) }, attachmentCitation(input.attachmentID, input.locator))),
    },
  ]
  return { group: { id: GROUP_ID, version: "1", name: "Document read-only tools", description: "Inspect, search, and bounded-read document attachments.", safety: "readonly", tools: definitions }, tools }
}

export function createDocumentToolResolver(options: { readonly dataSource?: DocumentDataSourcePort } = {}): NexumToolResolver {
  return createNexumFunctionCallingToolResolver({
    resolverID: "function-calling.document",
    executable: options.dataSource !== undefined,
    registration: createDocumentTools(options.dataSource),
    matches: (context) => attachmentMatches(
      context,
      [".pdf", ".doc", ".docx", ".txt", ".md"],
      ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain", "text/markdown"],
    ),
  })
}

export function createPdfToolResolver(options: { readonly dataSource?: DocumentDataSourcePort } = {}): NexumToolResolver {
  return createNexumFunctionCallingToolResolver({
    resolverID: "function-calling.pdf",
    executable: options.dataSource !== undefined,
    registration: createDocumentTools(options.dataSource),
    matches: (context) => attachmentMatches(context, [".pdf"], ["application/pdf"]),
  })
}

function createDefinition(id: string, description: string): NexumToolDefinition {
  const common = { type: "object", additionalProperties: false } as const
  if (id === "document_inspect") return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { ...common, required: ["attachmentID"], properties: { attachmentID: { type: "string", minLength: 1 } } }, outputSchema: { type: "object", required: ["result"] }, safety: "readonly", source: "builtin" }
  if (id === "document_search") return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { ...common, required: ["attachmentID", "query"], properties: { attachmentID: { type: "string", minLength: 1 }, query: { type: "string", minLength: 1 }, limit: { type: "integer", minimum: 1, maximum: 50 } } }, outputSchema: { type: "object", required: ["result"] }, safety: "readonly", source: "builtin" }
  return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { ...common, required: ["attachmentID", "locator"], properties: { attachmentID: { type: "string", minLength: 1 }, locator: { type: "string", minLength: 1 }, maxBytes: { type: "integer", minimum: 1, maximum: 262144 } } }, outputSchema: { type: "object", required: ["result"] }, safety: "readonly", source: "builtin" }
}

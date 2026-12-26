import {
  createNexumToolSuccess,
  type NexumToolDefinition,
  type NexumToolGroup,
} from "@nexum/protocol"
import {
  attachmentCitation,
  executeNexumToolInput,
  optionalInteger,
  requireSessionID,
  requireString,
  unavailableExecutor,
} from "./input.ts"
import type { AttachmentDataSourcePort, AttachmentResource } from "./ports.ts"
import type { NexumToolGroupRegistration } from "./registry.ts"
import type { NexumToolResolver } from "@nexum/core"
import { createNexumFunctionCallingToolResolver } from "./resolver.ts"

const GROUP_ID = "attachment.readonly"

const group: NexumToolGroup = {
  id: GROUP_ID,
  version: "1",
  name: "Attachment read-only tools",
  description: "List, inspect, search, and bounded-read attachment resources.",
  safety: "readonly",
  tools: [],
}

const definitions = [
  definition("attachment_list", "List attachments belonging to the current Session."),
  definition("attachment_status", "Inspect one attachment resource and its parse status."),
  definition("attachment_search", "Search indexed attachment content with bounded snippets."),
  definition("attachment_read", "Read a bounded text range from an attachment resource."),
] as const

export function createAttachmentTools(port?: AttachmentDataSourcePort): NexumToolGroupRegistration {
  const missing = unavailableExecutor("attachment data source is not configured")
  const tools = [
    {
      definition: definitions[0],
      execute: port === undefined
        ? missing
        : (invocation: Parameters<typeof missing>[0]) => port.list({ sessionID: requireSessionID(invocation) }).then((attachments) => createNexumToolSuccess({ attachments: attachments.map(toAttachmentJson) })),
    },
    {
      definition: definitions[1],
      execute: port === undefined
        ? missing
        : async (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({
          sessionID: requireSessionID(invocation),
          attachmentID: requireString(input, "attachmentID"),
        }), async (input) => {
          const attachment = await port.status(input)
          if (!attachment) return { status: "failed", error: { code: "tool_unavailable", message: "attachment was not found" } }
          return createNexumToolSuccess({ attachment: toAttachmentJson(attachment) }, attachmentCitation(attachment.attachmentID, attachment.name))
        }),
    },
    {
      definition: definitions[2],
      execute: port === undefined
        ? missing
        : async (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({
          sessionID: requireSessionID(invocation),
          query: requireString(input, "query"),
          limit: optionalInteger(input, "limit", 20, 1, 50),
        }), async (input) => createNexumToolSuccess({ matches: await port.search(input) })),
    },
    {
      definition: definitions[3],
      execute: port === undefined
        ? missing
        : async (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({
          sessionID: requireSessionID(invocation),
          attachmentID: requireString(input, "attachmentID"),
          offset: optionalInteger(input, "offset", 0, 0, Number.MAX_SAFE_INTEGER),
          length: optionalInteger(input, "length", 64 * 1024, 1, 256 * 1024),
        }), async (input) => {
          const result = await port.read(input)
          return createNexumToolSuccess({ result }, attachmentCitation(result.attachmentID))
        }),
    },
  ]
  return { group: { ...group, tools: definitions }, tools }
}

export function createAttachmentToolResolver(options: { readonly dataSource?: AttachmentDataSourcePort } = {}): NexumToolResolver {
  return createNexumFunctionCallingToolResolver({
    resolverID: "function-calling.attachment",
    executable: options.dataSource !== undefined,
    registration: createAttachmentTools(options.dataSource),
    matches: (context) => context.attachments.some((attachment) => attachment.status === "ready"),
  })
}

function definition(id: string, description: string): NexumToolDefinition {
  const common = { type: "object", additionalProperties: false } as const
  if (id === "attachment_list") return { id, version: "1", groupID: GROUP_ID, description, inputSchema: common, outputSchema: { type: "object", required: ["attachments"] }, safety: "readonly", source: "builtin" }
  if (id === "attachment_status") return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { ...common, required: ["attachmentID"], properties: { attachmentID: { type: "string", minLength: 1 } } }, outputSchema: { type: "object", required: ["attachment"] }, safety: "readonly", source: "builtin" }
  if (id === "attachment_search") return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { ...common, required: ["query"], properties: { query: { type: "string", minLength: 1 }, limit: { type: "integer", minimum: 1, maximum: 50 } } }, outputSchema: { type: "object", required: ["matches"] }, safety: "readonly", source: "builtin" }
  return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { ...common, required: ["attachmentID"], properties: { attachmentID: { type: "string", minLength: 1 }, offset: { type: "integer", minimum: 0 }, length: { type: "integer", minimum: 1, maximum: 262144 } } }, outputSchema: { type: "object", required: ["result"] }, safety: "readonly", source: "builtin" }
}

function toAttachmentJson(attachment: AttachmentResource) {
  return {
    attachmentID: attachment.attachmentID,
    name: attachment.name,
    mime: attachment.mime,
    sizeBytes: attachment.sizeBytes,
    status: attachment.status,
    ...(attachment.summary === undefined ? {} : { summary: attachment.summary }),
  }
}

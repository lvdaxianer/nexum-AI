import { createNexumToolSuccess, type NexumJsonObject, type NexumToolDefinition, type NexumToolGroup } from "@nexum/protocol"
import { executeNexumToolInput, optionalInteger, optionalString, requireSessionID, requireString, sourceCitation, unavailableExecutor } from "./input.ts"
import type { NexumToolGroupRegistration } from "./registry.ts"
import type { WorkspaceDataSourcePort } from "./ports.ts"

const READONLY_GROUP_ID = "workspace.readonly"
const WRITE_GROUP_ID = "workspace.write"

export function createWorkspaceReadonlyTools(port?: WorkspaceDataSourcePort): NexumToolGroupRegistration {
  const definitions = [
    definition("workspace_list", "List files and directories in the Session workspace.", READONLY_GROUP_ID),
    definition("workspace_status", "Inspect one workspace path.", READONLY_GROUP_ID),
    definition("workspace_read", "Read a bounded workspace text range.", READONLY_GROUP_ID),
    definition("workspace_search", "Search workspace text with bounded results.", READONLY_GROUP_ID),
  ] as const
  const missing = unavailableExecutor("workspace data source is not configured")
  const tools = [
    { definition: definitions[0], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), path: optionalString(input, "path"), limit: optionalInteger(input, "limit", 100, 1, 500) }), async (input) => createNexumToolSuccess({ result: await port.list(input) }, sourceCitation("workspace", input.sessionID))) },
    { definition: definitions[1], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), path: requireString(input, "path") }), async (input) => createNexumToolSuccess({ result: await port.status(input) }, sourceCitation("workspace", input.sessionID, input.path))) },
    { definition: definitions[2], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), path: requireString(input, "path"), offset: optionalInteger(input, "offset", 0, 0, Number.MAX_SAFE_INTEGER), length: optionalInteger(input, "length", 64 * 1024, 1, 256 * 1024) }), async (input) => createNexumToolSuccess({ result: await port.read(input) }, sourceCitation("workspace", input.sessionID, input.path))) },
    { definition: definitions[3], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), query: requireString(input, "query"), path: optionalString(input, "path"), limit: optionalInteger(input, "limit", 20, 1, 100) }), async (input) => createNexumToolSuccess({ result: await port.search(input) }, sourceCitation("workspace", input.sessionID))) },
  ]
  return { group: group(READONLY_GROUP_ID, "Workspace read-only tools", "Inspect and search workspace content without mutation.", "readonly", definitions), tools }
}

export function createWorkspaceWriteTools(port?: WorkspaceDataSourcePort): NexumToolGroupRegistration {
  const definitions = [
    definition("workspace_write", "Write text to a workspace path after host authorization.", WRITE_GROUP_ID),
    definition("workspace_delete", "Delete a workspace path after host authorization.", WRITE_GROUP_ID),
  ] as const
  const missing = unavailableExecutor("workspace write capability is not configured")
  const tools = [
    { definition: definitions[0], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), path: requireString(input, "path"), content: requireString(input, "content") }), async (input) => createNexumToolSuccess({ result: await port.write(input) }, sourceCitation("workspace", input.sessionID, input.path))) },
    { definition: definitions[1], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), path: requireString(input, "path") }), async (input) => createNexumToolSuccess({ result: await port.remove(input) }, sourceCitation("workspace", input.sessionID, input.path))) },
  ]
  return { group: group(WRITE_GROUP_ID, "Workspace write tools", "Mutate workspace content with explicit host authorization.", "write", definitions, ["workspace.write"]), tools }
}

function group(id: string, name: string, description: string, safety: "readonly" | "write", tools: readonly NexumToolDefinition[], requiredCapabilities?: readonly string[]): NexumToolGroup {
  return { id, version: "1", name, description, safety, tools, ...(requiredCapabilities === undefined ? {} : { requiredCapabilities }) }
}

function definition(id: string, description: string, groupID: string): NexumToolDefinition {
  const properties = (id === "workspace_list"
    ? { path: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 500 } }
    : id === "workspace_status"
      ? { path: { type: "string", minLength: 1 } }
      : id === "workspace_read"
        ? { path: { type: "string", minLength: 1 }, offset: { type: "integer", minimum: 0 }, length: { type: "integer", minimum: 1, maximum: 262144 } }
        : id === "workspace_search"
          ? { query: { type: "string", minLength: 1 }, path: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 100 } }
          : id === "workspace_write"
            ? { path: { type: "string", minLength: 1 }, content: { type: "string" } }
            : { path: { type: "string", minLength: 1 } }) as NexumJsonObject
  return { id, version: "1", groupID, description, inputSchema: { type: "object", additionalProperties: false, required: id === "workspace_list" ? [] : id === "workspace_search" ? ["query"] : ["path", ...(id === "workspace_write" ? ["content"] : [])], properties }, outputSchema: { type: "object", required: ["result"] }, safety: groupID === WRITE_GROUP_ID ? "write" : "readonly", source: "builtin" }
}

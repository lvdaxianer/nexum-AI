import { createNexumToolSuccess, type NexumToolDefinition, type NexumToolGroup } from "@nexum/protocol"
import { executeNexumToolInput, optionalInteger, optionalString, requireSessionID, requireString, sourceCitation, unavailableExecutor } from "./input.ts"
import type { FilesystemDataSourcePort } from "./ports.ts"
import type { NexumToolGroupRegistration } from "./registry.ts"

const GROUP_ID = "filesystem"

const definitions = [
  definition("filesystem_read", "Read a bounded text range from a Session filesystem path."),
  definition("filesystem_list", "List bounded entries in a Session filesystem directory."),
  definition("filesystem_search", "Search Session filesystem text with bounded results."),
] as const

const group: NexumToolGroup = {
  id: GROUP_ID,
  version: "1",
  name: "Filesystem read-only tools",
  description: "Read and inspect filesystem content through an abstract host port.",
  safety: "readonly",
  tools: definitions,
}

/**
 * 创建通过抽象 filesystem Port 读取工作区的只读 Tool Group。
 *
 * @param port - 宿主提供的 filesystem capability Port
 * @returns 可显式注册到 Session 的 filesystem Tool Group
 * @author lvdaxianer@yeah.net
 */
export function createFilesystemTools(port?: FilesystemDataSourcePort): NexumToolGroupRegistration {
  const missing = unavailableExecutor("filesystem data source is not configured")
  const tools = [
    {
      definition: definitions[0],
      execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({
        sessionID: requireSessionID(invocation),
        path: requireString(input, "path"),
        offset: optionalInteger(input, "offset", 0, 0, Number.MAX_SAFE_INTEGER),
        length: optionalInteger(input, "length", 64 * 1024, 1, 256 * 1024),
      }), async (input) => createNexumToolSuccess({ result: await port.read(input) }, sourceCitation("workspace", input.sessionID, input.path))),
    },
    {
      definition: definitions[1],
      execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({
        sessionID: requireSessionID(invocation),
        path: optionalString(input, "path"),
        limit: optionalInteger(input, "limit", 100, 1, 500),
      }), async (input) => createNexumToolSuccess({ result: await port.list(input) }, sourceCitation("workspace", input.sessionID, input.path))),
    },
    {
      definition: definitions[2],
      execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({
        sessionID: requireSessionID(invocation),
        query: requireString(input, "query"),
        path: optionalString(input, "path"),
        limit: optionalInteger(input, "limit", 20, 1, 100),
      }), async (input) => createNexumToolSuccess({ result: await port.search(input) }, sourceCitation("workspace", input.sessionID))),
    },
  ]
  return { group, tools }
}

function definition(id: string, description: string): NexumToolDefinition {
  if (id === "filesystem_read") return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { type: "object", additionalProperties: false, required: ["path"], properties: { path: { type: "string", minLength: 1 }, offset: { type: "integer", minimum: 0 }, length: { type: "integer", minimum: 1, maximum: 262144 } } }, outputSchema: { type: "object", required: ["result"] }, safety: "readonly", source: "builtin" }
  if (id === "filesystem_list") return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { type: "object", additionalProperties: false, properties: { path: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 500 } } }, outputSchema: { type: "object", required: ["result"] }, safety: "readonly", source: "builtin" }
  return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { type: "object", additionalProperties: false, required: ["query"], properties: { query: { type: "string", minLength: 1 }, path: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 100 } } }, outputSchema: { type: "object", required: ["result"] }, safety: "readonly", source: "builtin" }
}

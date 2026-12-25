import { createNexumToolSuccess, type NexumJsonObject, type NexumToolDefinition } from "@nexum/protocol"
import { executeNexumToolInput, optionalInteger, optionalString, requireSessionID, requireString, sourceCitation, unavailableExecutor } from "./input.ts"
import type { GitDataSourcePort } from "./ports.ts"
import type { NexumToolGroupRegistration } from "./registry.ts"

const READONLY_GROUP_ID = "git.readonly"
const WRITE_GROUP_ID = "git.write"

export function createGitReadonlyTools(port?: GitDataSourcePort): NexumToolGroupRegistration {
  const definitions = [definition("git_status", "Inspect Git working tree status."), definition("git_diff", "Read a bounded Git diff."), definition("git_log", "Read bounded Git commit history."), definition("git_branches", "List Git branches.")] as const
  const missing = unavailableExecutor("Git data source is not configured")
  const tools = [
    { definition: definitions[0], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), path: optionalString(input, "path") }), async (input) => createNexumToolSuccess({ result: await port.status(input) }, sourceCitation("workspace", input.sessionID, "git status"))) },
    { definition: definitions[1], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), path: optionalString(input, "path"), staged: input.staged === true, maxBytes: optionalInteger(input, "maxBytes", 64 * 1024, 1, 256 * 1024) }), async (input) => createNexumToolSuccess({ result: await port.diff(input) }, sourceCitation("workspace", input.sessionID, "git diff"))) },
    { definition: definitions[2], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), path: optionalString(input, "path"), limit: optionalInteger(input, "limit", 20, 1, 100) }), async (input) => createNexumToolSuccess({ result: await port.log(input) }, sourceCitation("workspace", input.sessionID, "git log"))) },
    { definition: definitions[3], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), path: optionalString(input, "path") }), async (input) => createNexumToolSuccess({ result: await port.branches(input) }, sourceCitation("workspace", input.sessionID, "git branches"))) },
  ]
  return { group: { id: READONLY_GROUP_ID, version: "1", name: "Git read-only tools", description: "Inspect Git state without mutation.", safety: "readonly", tools: definitions }, tools }
}

export function createGitWriteTools(port?: GitDataSourcePort): NexumToolGroupRegistration {
  const definitions = [definition("git_commit", "Create a Git commit after host authorization."), definition("git_checkout", "Switch or create a Git branch after host authorization.")] as const
  const missing = unavailableExecutor("Git write capability is not configured")
  const tools = [
    { definition: definitions[0], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), path: optionalString(input, "path"), message: requireString(input, "message") }), async (input) => createNexumToolSuccess({ result: await port.commit(input) }, sourceCitation("workspace", input.sessionID, "git commit"))) },
    { definition: definitions[1], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), path: optionalString(input, "path"), branch: requireString(input, "branch"), create: input.create === true }), async (input) => createNexumToolSuccess({ result: await port.checkout(input) }, sourceCitation("workspace", input.sessionID, "git checkout"))) },
  ]
  return { group: { id: WRITE_GROUP_ID, version: "1", name: "Git write tools", description: "Mutate Git state with explicit host authorization.", safety: "write", requiredCapabilities: ["git.write"], tools: definitions }, tools }
}

function definition(id: string, description: string): NexumToolDefinition {
  const properties = (id === "git_status" || id === "git_branches"
    ? { path: { type: "string" } }
    : id === "git_diff"
      ? { path: { type: "string" }, staged: { type: "boolean" }, maxBytes: { type: "integer", minimum: 1, maximum: 262144 } }
      : id === "git_log"
        ? { path: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 100 } }
        : id === "git_commit"
          ? { path: { type: "string" }, message: { type: "string", minLength: 1 } }
          : { path: { type: "string" }, branch: { type: "string", minLength: 1 }, create: { type: "boolean" } }) as NexumJsonObject
  const write = id === "git_commit" || id === "git_checkout"
  return { id, version: "1", groupID: write ? WRITE_GROUP_ID : READONLY_GROUP_ID, description, inputSchema: { type: "object", additionalProperties: false, properties }, outputSchema: { type: "object", required: ["result"] }, safety: write ? "write" : "readonly", source: "builtin" }
}

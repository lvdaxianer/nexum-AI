import { createNexumToolSuccess, type NexumToolDefinition } from "@nexum/protocol"
import { executeNexumToolInput, optionalInteger, optionalString, requireSessionID, requireString, sourceCitation, unavailableExecutor } from "./input.ts"
import type { ShellDataSourcePort } from "./ports.ts"
import type { NexumToolGroupRegistration } from "./registry.ts"

const GROUP_ID = "shell"
const definition: NexumToolDefinition = {
  id: "shell_execute",
  version: "1",
  groupID: GROUP_ID,
  description: "Execute a host-approved shell command.",
  inputSchema: { type: "object", additionalProperties: false, required: ["command"], properties: { command: { type: "string", minLength: 1 }, cwd: { type: "string" }, timeoutMs: { type: "integer", minimum: 100, maximum: 30_000 } } },
  outputSchema: { type: "object", required: ["result"] },
  safety: "execute",
  source: "builtin",
}

export function createShellTools(port?: ShellDataSourcePort): NexumToolGroupRegistration {
  const missing = unavailableExecutor("shell capability is not configured")
  return {
    group: { id: GROUP_ID, version: "1", name: "Shell tools", description: "Execute host-approved commands with explicit authorization.", safety: "execute", requiredCapabilities: ["shell.execute"], tools: [definition] },
    tools: [{ definition, execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), command: requireString(input, "command"), cwd: optionalString(input, "cwd"), timeoutMs: optionalInteger(input, "timeoutMs", 5_000, 100, 30_000) }), async (input) => createNexumToolSuccess({ result: await port.execute(input) }, sourceCitation("workspace", input.sessionID, "shell"))) }],
  }
}

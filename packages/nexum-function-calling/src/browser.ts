import { createNexumToolSuccess, type NexumJsonObject, type NexumToolDefinition } from "@nexum/protocol"
import { executeNexumToolInput, optionalInteger, optionalString, requireSessionID, requireString, sourceCitation, unavailableExecutor } from "./input.ts"
import type { BrowserDataSourcePort } from "./ports.ts"
import type { NexumToolGroupRegistration } from "./registry.ts"

const GROUP_ID = "browser.readonly"

export function createBrowserReadonlyTools(port?: BrowserDataSourcePort): NexumToolGroupRegistration {
  const definitions = [
    definition("browser_tabs", "List browser tabs visible to the current Session."),
    definition("browser_snapshot", "Read a bounded browser tab snapshot."),
    definition("browser_read", "Read a bounded browser locator.")
  ] as const
  const missing = unavailableExecutor("browser data source is not configured")
  const tools = [
    { definition: definitions[0], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation) }), async (input) => createNexumToolSuccess({ result: await port.tabs(input) }, sourceCitation("external", input.sessionID, "browser tabs"))) },
    { definition: definitions[1], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), tabID: optionalString(input, "tabID"), maxBytes: optionalInteger(input, "maxBytes", 64 * 1024, 1, 256 * 1024) }), async (input) => createNexumToolSuccess({ result: await port.snapshot(input) }, sourceCitation("external", input.sessionID, "browser snapshot"))) },
    { definition: definitions[2], execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), tabID: optionalString(input, "tabID"), locator: requireString(input, "locator"), maxBytes: optionalInteger(input, "maxBytes", 64 * 1024, 1, 256 * 1024) }), async (input) => createNexumToolSuccess({ result: await port.read(input) }, sourceCitation("external", input.sessionID, "browser read"))) },
  ]
  return { group: { id: GROUP_ID, version: "1", name: "Browser read-only tools", description: "Inspect browser state without navigation or mutation.", safety: "readonly", tools: definitions }, tools }
}

function definition(id: string, description: string): NexumToolDefinition {
  const properties = (id === "browser_tabs"
    ? {}
    : id === "browser_snapshot"
      ? { tabID: { type: "string" }, maxBytes: { type: "integer", minimum: 1, maximum: 262144 } }
      : { tabID: { type: "string" }, locator: { type: "string", minLength: 1 }, maxBytes: { type: "integer", minimum: 1, maximum: 262144 } }) as NexumJsonObject
  return { id, version: "1", groupID: GROUP_ID, description, inputSchema: { type: "object", additionalProperties: false, properties }, outputSchema: { type: "object", required: ["result"] }, safety: "readonly", source: "builtin" }
}

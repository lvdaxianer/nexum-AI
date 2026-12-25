import { createNexumToolSuccess, type NexumToolDefinition } from "@nexum/protocol"
import { executeNexumToolInput, requireObject, requireSessionID, requireString, sourceCitation, unavailableExecutor } from "./input.ts"
import type { NexumToolGroupRegistration } from "./registry.ts"
import type { OrchestrationDataSourcePort } from "./ports.ts"

const GROUP_ID = "orchestration"
const submitDefinition: NexumToolDefinition = {
  id: "orchestration_submit",
  version: "1",
  groupID: GROUP_ID,
  description: "Submit a host-authorized orchestration plan.",
  inputSchema: { type: "object", additionalProperties: false, required: ["plan"], properties: { plan: { type: "object" } } },
  outputSchema: { type: "object", required: ["result"] },
  safety: "execute",
  source: "builtin",
}
const statusDefinition: NexumToolDefinition = {
  id: "orchestration_status",
  version: "1",
  groupID: GROUP_ID,
  description: "Read the status of a host-authorized orchestration plan.",
  inputSchema: { type: "object", additionalProperties: false, required: ["planID"], properties: { planID: { type: "string", minLength: 1 } } },
  outputSchema: { type: "object", required: ["result"] },
  safety: "readonly",
  source: "builtin",
}

export function createOrchestrationTools(port?: OrchestrationDataSourcePort): NexumToolGroupRegistration {
  const missing = unavailableExecutor("orchestration capability is not configured")
  const tools = [
    { definition: submitDefinition, execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), plan: requireObject(input.plan, "plan") }), async (input) => createNexumToolSuccess({ result: await port.submit(input) }, sourceCitation("workspace", input.sessionID, "orchestration submit"))) },
    { definition: statusDefinition, execute: port === undefined ? missing : (invocation: Parameters<typeof missing>[0]) => executeNexumToolInput(invocation, (input) => ({ sessionID: requireSessionID(invocation), planID: requireString(input, "planID") }), async (input) => createNexumToolSuccess({ result: await port.status(input) }, sourceCitation("workspace", input.sessionID, "orchestration status"))) },
  ]
  return { group: { id: GROUP_ID, version: "1", name: "Orchestration tools", description: "Submit and inspect host-authorized orchestration plans.", safety: "execute", requiredCapabilities: ["orchestration.execute"], tools: [submitDefinition, statusDefinition] }, tools }
}

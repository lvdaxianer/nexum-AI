import {
  createNexumToolFailure,
  type NexumToolDefinition,
  type NexumToolGroup,
  type NexumToolInvocation,
  type NexumToolResult,
} from "@nexum/protocol"

export type NexumToolExecutor = (invocation: NexumToolInvocation) => Promise<NexumToolResult> | NexumToolResult

export type NexumToolRegistration = {
  readonly definition: NexumToolDefinition
  readonly execute: NexumToolExecutor
  readonly requiredCapabilities?: readonly string[]
}

export type NexumToolGroupRegistration = {
  readonly group: NexumToolGroup
  readonly tools: readonly NexumToolRegistration[]
}

export type NexumToolRegistry = {
  readonly registerTool: (registration: NexumToolRegistration) => void
  readonly registerGroup: (registration: NexumToolGroupRegistration) => void
  readonly definitions: () => readonly NexumToolDefinition[]
  readonly execute: (invocation: NexumToolInvocation) => Promise<NexumToolResult>
}

export type NexumToolRegistryOptions = {
  readonly sessionID?: string
  readonly capabilities?: readonly string[]
}

export type NexumToolRegistryErrorCode = "conflict" | "invalid"

export class NexumToolRegistryError extends Error {
  readonly code: NexumToolRegistryErrorCode

  constructor(code: NexumToolRegistryErrorCode, message: string) {
    super(message)
    this.name = "NexumToolRegistryError"
    this.code = code
  }
}

export function createNexumToolRegistry(options: NexumToolRegistryOptions = {}): NexumToolRegistry {
  const registrations = new Map<string, NexumToolRegistration>()
  const groups = new Set<string>()
  const capabilities = new Set(options.capabilities ?? [])

  const registerTool = (registration: NexumToolRegistration) => {
    const id = registration.definition.id
    if (registrations.has(id)) throw new NexumToolRegistryError("conflict", `tool already registered: ${id}`)
    if (registration.definition.groupID.length === 0) throw new NexumToolRegistryError("invalid", "tool group id is required")
    registrations.set(id, registration)
  }

  const registerGroup = (registration: NexumToolGroupRegistration) => {
    if (groups.has(registration.group.id)) throw new NexumToolRegistryError("conflict", `tool group already registered: ${registration.group.id}`)
    if (registration.tools.length === 0) throw new NexumToolRegistryError("invalid", "tool group must contain at least one registration")
    if (registration.tools.some((tool) => tool.definition.groupID !== registration.group.id)) {
      throw new NexumToolRegistryError("invalid", "tool registration belongs to another group")
    }
    if (registration.tools.some((tool) => safetyRank(tool.definition.safety) > safetyRank(registration.group.safety))) {
      throw new NexumToolRegistryError("invalid", "tool safety exceeds group safety")
    }
    if (registration.tools.some((tool, index) => registration.tools.findIndex((candidate) => candidate.definition.id === tool.definition.id) !== index)) {
      throw new NexumToolRegistryError("conflict", `duplicate tool in group: ${registration.group.id}`)
    }
    if (registration.tools.some((tool) => registrations.has(tool.definition.id))) {
      throw new NexumToolRegistryError("conflict", `tool already registered in group: ${registration.group.id}`)
    }
    const groupCapabilities = registration.group.requiredCapabilities ?? []
    registration.tools
      .map((tool) => ({
        ...tool,
        ...(groupCapabilities.length === 0 && tool.requiredCapabilities === undefined
          ? {}
          : { requiredCapabilities: [...new Set([...groupCapabilities, ...(tool.requiredCapabilities ?? [])])] }),
      }))
      .forEach(registerTool)
    groups.add(registration.group.id)
  }

  const definitions = () => [...registrations.values()].map((registration) => registration.definition)

  const execute = async (invocation: NexumToolInvocation): Promise<NexumToolResult> => {
    if (options.sessionID !== undefined && invocation.sessionID !== options.sessionID) {
      return createNexumToolFailure("tool_forbidden", "tool invocation belongs to another session")
    }
    const registration = registrations.get(invocation.toolID)
    if (!registration) return createNexumToolFailure("tool_unavailable", `tool is not registered: ${invocation.toolID}`)
    const requiredCapabilities = registration.requiredCapabilities ?? []
    if (requiredCapabilities.some((capability) => !capabilities.has(capability))) {
      return createNexumToolFailure("tool_configuration", `tool capability is not enabled: ${requiredCapabilities.find((capability) => !capabilities.has(capability))}`)
    }
    return registration.execute(invocation)
  }

  return { registerTool, registerGroup, definitions, execute }
}

function safetyRank(safety: NexumToolDefinition["safety"]): number {
  if (safety === "readonly") return 0
  if (safety === "write") return 1
  return 2
}

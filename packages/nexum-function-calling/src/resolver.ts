import type {
  NexumToolBinding,
  NexumToolResolveContext,
  NexumToolResolver,
  ToolRequest,
  ToolResult,
} from "@nexum/core"
import { createNexumToolRegistry, type NexumToolGroupRegistration, type NexumToolRegistry } from "./registry.ts"
import type { NexumJsonObject, NexumToolResult } from "@nexum/protocol"

export type NexumFunctionCallingToolResolverOptions = {
  readonly resolverID: string
  readonly priority?: number
  readonly registration: NexumToolGroupRegistration
  readonly matches: (context: NexumToolResolveContext) => boolean | Promise<boolean>
  /** 为 false 时不贡献任何工具，用于数据源未配置等执行能力缺失场景。 */
  readonly executable?: boolean
}

export function createNexumFunctionCallingToolResolver(options: NexumFunctionCallingToolResolverOptions): NexumToolResolver {
  return {
    resolverID: options.resolverID,
    ...(options.priority === undefined ? {} : { priority: options.priority }),
    resolve: async (context) => {
      if (options.executable === false || !(await options.matches(context))) return []
      const registry = createNexumToolRegistry({ sessionID: context.sessionID })
      registry.registerGroup(options.registration)
      return registry.definitions().map((definition) => createBinding(registry, definition))
    },
  }
}

export function attachmentMatches(
  context: NexumToolResolveContext,
  extensions: readonly string[],
  mimes: readonly string[],
): boolean {
  return context.attachments.some((attachment) => attachment.status === "ready" && (
    (attachment.extension !== undefined && extensions.includes(attachment.extension.toLowerCase()))
    || (attachment.mime !== undefined && mimes.includes(attachment.mime.toLowerCase()))
  ))
}

function createBinding(registry: NexumToolRegistry, definition: ReturnType<NexumToolRegistry["definitions"]>[number]): NexumToolBinding {
  return {
    definition: {
      name: definition.id,
      description: definition.description,
      parameters: { ...definition.inputSchema },
    },
    execute: (request) => executeBinding(registry, request, definition.id),
  }
}

async function executeBinding(registry: NexumToolRegistry, request: ToolRequest, toolID: string): Promise<ToolResult> {
  const input = toNexumJsonObject(request.input)
  if (!input) return { ok: false, output: "Function Calling Tool 输入不是 JSON Object", errorCode: "invalid_input", status: "failed" }
  const result = await registry.execute({
    invocationID: crypto.randomUUID(),
    toolID,
    sessionID: request.sessionID,
    input,
  })
  return toModelToolResult(result)
}

function toModelToolResult(result: NexumToolResult): ToolResult {
  if (result.status === "succeeded") {
    return { ok: true, output: JSON.stringify({ ...result.output, ...(result.citations ? { citations: result.citations } : {}) }) }
  }
  return { ok: false, output: JSON.stringify({ error: result.error, ...(result.citations ? { citations: result.citations } : {}) }), errorCode: result.error.code === "tool_invalid_input" ? "invalid_input" : "tool_failed", status: "failed" }
}

function toNexumJsonObject(input: Record<string, unknown>): NexumJsonObject | undefined {
  if (Object.entries(input).some(([, value]) => !isNexumJsonValue(value))) return undefined
  return input as NexumJsonObject
}

function isNexumJsonValue(value: unknown): boolean {
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") return true
  if (Array.isArray(value)) return value.every(isNexumJsonValue)
  if (typeof value !== "object") return false
  return Object.values(value).every(isNexumJsonValue)
}

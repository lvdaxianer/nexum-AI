/** Nexum Core 的工具端口与权限请求归一化。 */

import type { ModelToolDefinition, NexumSessionService, ToolPort, ToolRequest } from "./index.js"
import { normalizeNexumHostResource, type HostPort } from "./host.js"
export {
  createNexumToolResolverChain,
  NexumToolResolverError,
} from "./tool-resolver.ts"
export type {
  NexumToolAttachmentContext,
  NexumToolResolveContext,
  NexumToolResolver,
  NexumToolResolverChain,
  NexumToolResolverFailure,
  NexumToolResolverResolution,
  NexumToolResolverScalar,
} from "./tool-resolver.ts"

/** POC 首期内置工具名称。 */
export type NexumBuiltinToolName = "read" | "write" | "delete" | "list" | "search" | "edit" | "shell" | "skill_registry"

/** 工具注册配置。 */
export interface NexumToolRegistryOptions {
  readonly sessions: NexumSessionService
  readonly host?: HostPort
}

/** 工具注册表的语义视图。 */
export interface NexumToolRegistry {
  readonly names: readonly NexumBuiltinToolName[]
  readonly definitions: readonly ModelToolDefinition[]
  readonly port: ToolPort
}

/** 将模型工具调用归一化为权限系统使用的 action/resource。 */
export function normalizeNexumToolRequest(
  sessionID: string,
  toolName: string,
  input: Record<string, unknown>,
  signal?: AbortSignal,
): ToolRequest {
  const attachmentAction = attachmentPermissionAction(toolName, input.attachmentID)
  const mcpPermission = mcpToolPermission(toolName)
  const action = attachmentAction ?? mcpPermission?.action ?? (toolName === "read" || toolName === "list" || toolName === "search"
    ? "read"
    : toolName === "write" || toolName === "edit" || toolName === "delete"
      ? "write"
      : toolName === "skill_registry"
        ? skillRegistryPermissionAction(input.operation)
        : toolName === "mcp_registry"
          ? mcpRegistryPermissionAction(input.operation)
        : toolName === "web_search"
          ? "web.search"
          : toolName === "web_fetch"
            ? "web.fetch"
        : toolName.startsWith("local__")
          ? "local.call"
        : toolName)
  const resource =
    attachmentAction && typeof input.attachmentID === "string"
      ? `attachment:${input.attachmentID}`
      : toolName === "shell"
      ? typeof input.command === "string"
        ? input.command
        : "shell"
      : toolName === "skill_registry"
        ? typeof input.path === "string"
          ? input.path
          : typeof input.name === "string"
            ? input.name
            : "skills"
      : toolName === "web_search"
        ? typeof input.query === "string"
          ? input.query
          : "web.search"
        : toolName === "web_fetch"
          ? typeof input.url === "string"
            ? input.url
            : "web.fetch"
      : mcpPermission?.resource ?? (typeof input.path === "string" ? input.path : toolName)
  const descriptor = normalizeNexumHostResource(action, resource)
  return {
    sessionID,
    toolName,
    action,
    resource: descriptor.resource,
    risk: descriptor.risk,
    input,
    ...(signal ? { signal } : {}),
  }
}

function attachmentPermissionAction(toolName: string, attachmentID: unknown): string | undefined {
  if (typeof attachmentID !== "string" || !attachmentID.trim()) return undefined
  if (toolName === "attachment_search" || toolName.endsWith("_search")) return "attachment.search"
  if (toolName === "attachment_read" || toolName.endsWith("_read")) return "attachment.read"
  return "attachment.query"
}

function mcpToolPermission(toolName: string): { readonly action: "mcp.call"; readonly resource: string } | undefined {
  if (!toolName.startsWith("mcp__")) return undefined
  const separator = toolName.indexOf("__", "mcp__".length)
  if (separator <= "mcp__".length || separator >= toolName.length - 2) return undefined
  return { action: "mcp.call", resource: `mcp://${toolName.slice("mcp__".length, separator)}/${toolName.slice(separator + 2)}` }
}

function skillRegistryPermissionAction(operation: unknown): "skill.manage" | "skill.read" {
  return operation === "register" || operation === "register_many" || operation === "add" || operation === "add_many" || operation === "update" || operation === "refresh" || operation === "unregister" || operation === "remove" || operation === "delete"
    ? "skill.manage"
    : "skill.read"
}

function mcpRegistryPermissionAction(operation: unknown): "mcp.manage" | "mcp.read" {
  return operation === "register" || operation === "connect" || operation === "retry" || operation === "disable" || operation === "enable" || operation === "remove"
    ? "mcp.manage"
    : "mcp.read"
}

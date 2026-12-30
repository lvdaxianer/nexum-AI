/**
 * MCP Tool Catalog：复用 MCP Registry 的工具发现、作用域过滤和来源绑定。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */

import type { McpPort, McpServer, McpServerScope, McpTool, ModelToolDefinition } from "@nexum/core"

export interface NexumMcpToolBinding {
  readonly serverID: string
  readonly toolName: string
  readonly scope?: McpServerScope
  readonly transport: "http" | "stdio"
}

export type NexumMcpToolSource = {
  readonly kind: "mcp"
  readonly serverID: string
  readonly scope?: McpServerScope
  readonly transport: "http" | "stdio"
}

export interface NexumMcpServerSelection {
  readonly serverID: string
  readonly scope?: McpServerScope
}

export interface NexumMcpToolCatalog {
  readonly definitions: readonly ModelToolDefinition[]
  readonly names: readonly string[]
  readonly bindings: ReadonlyMap<string, NexumMcpToolBinding>
  readonly sources: ReadonlyMap<string, NexumMcpToolSource>
}

export interface NexumMcpToolCatalogOptions {
  readonly sessionID?: string
  readonly serverID?: string
  readonly scope?: McpServerScope
  readonly excluded?: NexumMcpServerSelection
}

/**
 * 从 MCP Registry 加载当前 Session 可见的工具目录。
 *
 * @param mcp MCP Registry 端口
 * @param options Session、Server 和 Scope 过滤条件
 * @returns 原始 MCP 工具定义、绑定和来源元数据
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
export async function loadNexumMcpToolCatalog(mcp: McpPort, options: NexumMcpToolCatalogOptions = {}): Promise<NexumMcpToolCatalog> {
  const servers = (await mcp.listServers(options.sessionID ? { sessionID: options.sessionID } : undefined))
    .filter((server) => isAvailable(server) && isVisible(server.scope, options.sessionID) && matchesSelection(server, options) && !isExcluded(server, options))
  const groups = await Promise.all(servers.map(async (server) => ({ server, tools: await mcp.listTools(server.id, server.scope) })))
  return createCatalog(groups)
}

/**
 * 将 MCP Server 和工具列表组合成统一目录，并保留执行来源。
 *
 * @param groups 已加载的 Server 工具组
 * @returns 工具定义、执行绑定和来源目录
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function createCatalog(groups: readonly { readonly server: McpServer; readonly tools: readonly McpTool[] }[]): NexumMcpToolCatalog {
  const bindings = new Map<string, NexumMcpToolBinding>()
  const sources = new Map<string, NexumMcpToolSource>()
  const definitions = groups.flatMap(({ server, tools }) => tools.map((tool) => createDefinition({ server, tool, bindings, sources })))
  return { definitions, names: definitions.map((definition) => definition.name), bindings, sources }
}

/**
 * 创建单个 MCP 工具定义及其执行元数据。
 *
 * @param server MCP Server
 * @param tool MCP 工具
 * @param bindings 工具执行绑定目录
 * @param sources 工具来源目录
 * @returns 原始命名空间下的模型工具定义
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function createDefinition(input: {
  readonly server: McpServer
  readonly tool: McpTool
  readonly bindings: Map<string, NexumMcpToolBinding>
  readonly sources: Map<string, NexumMcpToolSource>
}): ModelToolDefinition {
  const { server, tool, bindings, sources } = input
  const name = `mcp__${mcpNamespace(server.id, server.name)}__${mcpToolName(tool.name)}`
  const metadata = {
    serverID: server.id,
    transport: server.transport ?? "http" as const,
    ...(server.scope ? { scope: server.scope } : {}),
  }
  bindings.set(name, { toolName: tool.name, ...metadata })
  sources.set(name, { kind: "mcp", ...metadata })
  return { name, description: tool.description ?? `调用 ${server.name} 的 MCP 工具 ${tool.name}`, parameters: tool.inputSchema ?? { type: "object" } }
}

/**
 * 判断 MCP Server 是否可进入模型工具目录。
 *
 * @param server MCP Server
 * @returns Server 是否处于可发现状态
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function isAvailable(server: McpServer): boolean {
  return server.status === "connected" || server.status === "available"
}

/**
 * 判断 Server Scope 对当前 Session 是否可见。
 *
 * @param scope MCP Server Scope
 * @param sessionID 当前 Session ID
 * @returns Scope 是否可见
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function isVisible(scope: McpServerScope | undefined, sessionID: string | undefined): boolean {
  if (!sessionID || !scope) return true
  return scope.kind === "global" || scope.sessionID === sessionID
}

/**
 * 判断 Server 是否符合显式 Server/Scope 选择。
 *
 * @param server MCP Server
 * @param options 工具目录过滤条件
 * @returns Server 是否被选中
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function matchesSelection(server: McpServer, options: NexumMcpToolCatalogOptions): boolean {
  if (options.serverID !== undefined && server.id !== options.serverID) return false
  if (!options.scope) return true
  if (options.scope.kind === "session" && (!options.sessionID || options.scope.sessionID !== options.sessionID)) return false
  return sameScope(server.scope, options.scope)
}

/**
 * 判断 MCP Server 是否属于 Normalized Browser 的排除范围。
 *
 * @param server MCP Server
 * @param options 工具目录过滤条件
 * @returns Server 是否应从目录排除
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function isExcluded(server: McpServer, options: NexumMcpToolCatalogOptions): boolean {
  if (!options.excluded || server.id !== options.excluded.serverID) return false
  if (!options.excluded.scope) return true
  return sameScope(server.scope, options.excluded.scope)
}

/**
 * 比较两个 MCP Scope。
 *
 * @param left 已注册 Server 的 Scope
 * @param right 目标 Scope
 * @returns 两个 Scope 是否相同
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function sameScope(left: McpServerScope | undefined, right: McpServerScope): boolean {
  if (!left || left.kind !== right.kind) return false
  if (right.kind === "global") return true
  return left.kind === "session" && left.sessionID === right.sessionID
}

/**
 * 生成稳定的 MCP Server 命名空间。
 *
 * @param serverID Server ID
 * @param serverName Server 名称
 * @returns 模型工具命名空间
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function mcpNamespace(serverID: string, serverName: string): string {
  const value = (serverName.trim() || serverID).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
  return value || serverID
}

/**
 * 生成稳定的 MCP 工具名称。
 *
 * @param toolName MCP 工具名称
 * @returns 清洗后的工具名称
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function mcpToolName(toolName: string): string {
  const value = toolName.trim().replace(/[^a-zA-Z0-9_-]+/g, "_")
  return value || "tool"
}

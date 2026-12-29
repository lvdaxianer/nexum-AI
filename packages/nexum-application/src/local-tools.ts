/**
 * Nexum Core 的最小工具注册、资源归一化和执行适配。
 *
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */

import type {
  HostPort,
  McpPort,
  McpServer,
  McpServerScope,
  ModelToolDefinition,
  NexumAttachmentResourcePort,
  NexumSessionService,
  NexumSubagentCoordinator,
  NexumSkillRegistry,
  NexumSessionSkillSourceInput,
  NexumSkillSourceInput,
  ToolPort,
  ToolRequest,
  ToolResult,
} from "@nexum/core"
import { lstat } from "node:fs/promises"
import { isAbsolute } from "node:path"
import { canonicalizeMcpServerIdentity, McpError, NexumSkillInvocationError, NexumSkillRegistryError, NexumSubagentError } from "@nexum/core"
import { createLocalHostAdapter, createSandboxHost, type NexumSandboxOptions } from "@nexum/integrations"
import type { NexumLocalFunctionRegistry } from "./local-functions.ts"
import type { NexumSessionSkillRuntime } from "./session-skill-runtime.ts"
import type { NexumPluginRuntime } from "./plugin-runtime.ts"
import type { NexumMcpProviderResolver } from "./mcp-provider.ts"
import type { NexumBrowserPassthroughOptions } from "./browser-runtime.ts"
import type { NexumMcpRuntime } from "./index.ts"
import type { NexumBrowserToolRuntime } from "./browser-tool-runtime.ts"

/** POC 首期内置工具名称。 */
export type NexumBuiltinToolName = "read" | "write" | "delete" | "list" | "search" | "edit" | "shell" | "skill_registry" | "mcp_registry" | "subagent" | "subagent_fork" | "subagent_collect" | "attachment_search" | "attachment_read" | "browser_snapshot" | "browser_navigate" | "browser_click" | "browser_fill" | "browser_press" | "browser_scroll" | "browser_wait" | "browser_screenshot" | "browser_console_messages" | "browser_network_requests" | "browser_request" | "browser_login"

export type NexumToolSource =
  | { readonly kind: "builtin" }
  | { readonly kind: "local_function"; readonly providerID: string }
  | { readonly kind: "mcp"; readonly serverID: string; readonly scope?: McpServerScope; readonly transport: "http" | "stdio" }
  | { readonly kind: "plugin"; readonly pluginID: string }

/** Nexum 工具注册配置。 */
export interface NexumToolRegistryOptions {
  readonly sessions: NexumSessionService
  readonly host?: HostPort
  readonly sandbox?: NexumSandboxOptions
  readonly shellTimeoutMs?: number
  readonly shellIdleTimeoutMs?: number
  readonly shellMaxExecutionMs?: number
  readonly shellCleanupTimeoutMs?: number
  readonly skillRegistry?: NexumSkillRegistry
  readonly sessionSkillRuntime?: NexumSessionSkillRuntime
  readonly mcp?: McpPort
  readonly mcpRuntime?: NexumMcpRuntime
  readonly mcpProviderResolver?: NexumMcpProviderResolver
  readonly localFunctions?: NexumLocalFunctionRegistry
  readonly pluginRuntime?: NexumPluginRuntime
  readonly subagent?: NexumSubagentCoordinator
  readonly browser?: NexumBrowserToolRuntime
  readonly mcpPassthrough?: NexumBrowserPassthroughOptions
  readonly attachmentResources?: NexumAttachmentResourcePort
}

/** 内置工具注册表和统一执行端口。 */
export interface NexumToolRegistry {
  readonly names: readonly string[]
  readonly definitions: readonly ModelToolDefinition[]
  readonly port: ToolPort
  readonly ready: Promise<void>
  readonly refresh: () => Promise<void>
  readonly definitionsFor: (sessionID: string) => Promise<readonly ModelToolDefinition[]>
  readonly sourcesFor: (sessionID: string) => Promise<ReadonlyMap<string, NexumToolSource>>
}

/**
 * 将模型工具调用归一化为权限系统使用的 action/resource。
 *
 * @param sessionID - 目标 Session ID
 * @param toolName - 模型返回的工具名称
 * @param input - 模型返回的工具参数
 * @returns 带规范化权限字段的工具请求
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
export function normalizeNexumToolRequest(
  sessionID: string,
  toolName: string,
  input: Record<string, unknown>,
  signal?: AbortSignal,
): ToolRequest {
  const action = toolName === "read" || toolName === "list" || toolName === "search" ? "read" : toolName === "write" || toolName === "edit" || toolName === "delete" ? "write" : toolName
  const resource =
    toolName === "shell"
      ? typeof input.command === "string"
        ? input.command
        : "shell"
      : typeof input.path === "string"
        ? input.path
        : toolName
  return { sessionID, toolName, action, resource, input, ...(signal ? { signal } : {}) }
}

/**
 * 创建只依赖 Session Service 的最小内置工具注册表。
 *
 * @param options - Session 查询端口
 * @returns read、write、delete、list、search 和 shell 工具的统一执行端口
 * @author lvdaxianer@yeah.net
 * @date 2026-11-19
 */
export function createNexumToolRegistry(options: NexumToolRegistryOptions): NexumToolRegistry {
  const localHost = options.host ?? createLocalHostAdapter({
    timeoutMs: options.shellTimeoutMs,
    idleTimeoutMs: options.shellIdleTimeoutMs,
    maxExecutionMs: options.shellMaxExecutionMs,
    cleanupTimeoutMs: options.shellCleanupTimeoutMs,
  })
  const host = options.sandbox ? createSandboxHost(localHost, options.sandbox) : localHost
  const names: string[] = [
    "read",
    "write",
    "delete",
    "list",
    "search",
    "shell",
    ...(options.skillRegistry ? ["skill_registry" as const] : []),
    ...(options.mcp && options.mcpRuntime && options.mcpProviderResolver ? ["mcp_registry" as const] : []),
    ...(options.subagent ? ["subagent" as const, "subagent_fork" as const, "subagent_collect" as const] : []),
    ...(options.attachmentResources ? ["attachment_search" as const, "attachment_read" as const] : []),
    ...(options.browser ? options.browser.definitions.map((definition) => definition.name) : []),
  ]
  const builtinDefinitions: readonly ModelToolDefinition[] = [
    {
      name: "read",
      description: "读取 Session 工作目录内的文本文件",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "相对于工作目录的文件路径" } },
        required: ["path"],
        additionalProperties: false,
      },
    },
    {
      name: "write",
      description: "写入 Session 工作目录内的文本文件",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "相对于工作目录的文件路径" },
          content: { type: "string", description: "要写入的文本" },
        },
        required: ["path", "content"],
        additionalProperties: false,
      },
    },
    {
      name: "delete",
      description: "删除 Session 工作目录内的文件或显式确认的目录",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "相对于工作目录的文件或目录路径" }, recursive: { type: "boolean", description: "删除目录时必须显式设置为 true" } },
        required: ["path"],
        additionalProperties: false,
      },
    },
    {
      name: "list",
      description: "列出 Session 工作目录内的文件和目录",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "相对于工作目录的目录路径" }, limit: { type: "integer", minimum: 1, maximum: 500 } },
        required: ["path"],
        additionalProperties: false,
      },
    },
    {
      name: "search",
      description: "在 Session 工作目录内按文本搜索文件",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "相对于工作目录的搜索根目录" }, query: { type: "string", minLength: 1 }, limit: { type: "integer", minimum: 1, maximum: 100 } },
        required: ["path", "query"],
        additionalProperties: false,
      },
    },
    {
      name: "shell",
      description: "在 Session 工作目录内执行受权限保护的 shell 命令",
      parameters: {
        type: "object",
        properties: { command: { type: "string", description: "要执行的 shell 命令" } },
        required: ["command"],
        additionalProperties: false,
      },
    },
    ...(options.skillRegistry ? [skillRegistryDefinition] : []),
    ...(options.mcp && options.mcpRuntime && options.mcpProviderResolver ? [mcpRegistryDefinition] : []),
    ...(options.subagent ? [subagentDefinition, subagentForkDefinition, subagentCollectDefinition] : []),
    ...(options.attachmentResources ? [attachmentSearchDefinition, attachmentReadDefinition] : []),
    ...(options.browser?.definitions ?? []),
  ]
  const definitions: ModelToolDefinition[] = [...builtinDefinitions]
  const mcpBindings = new Map<string, { serverID: string; toolName: string; scope?: McpServerScope }>()
  let mcpDefinitions: readonly ModelToolDefinition[] = []
  const localFunctionDefinitions = options.localFunctions?.definitions ?? []
  let refreshPromise: Promise<void> | undefined
  let refreshTimer: ReturnType<typeof setTimeout> | undefined
  options.localFunctions?.subscribe(refreshCatalog)
  refreshCatalog()
  const ready = options.mcp ? refreshMcpTools() : Promise.resolve()
  options.mcp?.subscribeToolsChanged?.(() => {
    if (refreshTimer) clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => {
      refreshTimer = undefined
      void refreshMcpTools().catch(() => {})
    }, 50)
  })

  return {
    names,
    definitions,
    sourcesFor,
    port: {
      execute: async (request) => {
        const session = await options.sessions.get(request.sessionID)
        if (!session) return { ok: false, output: "Session 不存在" }
        if (request.toolName === "read") {
          return host.readText({ directory: session.directory, path: request.input.path })
        }
        if (request.toolName === "write" || request.toolName === "edit") {
          return host.writeText({ directory: session.directory, path: request.input.path, content: request.input.content })
        }
        if (request.toolName === "delete") return host.deletePath ? host.deletePath({ directory: session.directory, path: request.input.path, recursive: request.input.recursive }) : { ok: false, output: "Host 未配置 delete 能力" }
        if (request.toolName === "list") return host.listDirectory ? host.listDirectory({ directory: session.directory, path: request.input.path, limit: request.input.limit }) : { ok: false, output: "Host 未配置 list 能力" }
        if (request.toolName === "search") return host.searchText ? host.searchText({ directory: session.directory, path: request.input.path, query: request.input.query, limit: request.input.limit }) : { ok: false, output: "Host 未配置 search 能力" }
        if (request.toolName === "shell") {
          return host.runShell({ directory: session.directory, command: request.input.command, signal: request.signal })
        }
        if (options.browser?.definitions.some((definition) => definition.name === request.toolName)) return options.browser.execute(request)
        if (request.toolName === "skill_registry") {
          return options.skillRegistry
            ? executeSkillRegistryTool(options.skillRegistry, options.sessionSkillRuntime, request)
            : { ok: false, output: "Skill 注册表未配置" }
        }
        if (request.toolName === "mcp_registry") {
          return options.mcp && options.mcpRuntime && options.mcpProviderResolver
            ? executeMcpRegistryTool(options.mcp, options.mcpRuntime, options.mcpProviderResolver, request)
            : { ok: false, output: "MCP Runtime 未配置", errorCode: "tool_failed", status: "failed" }
        }
        if (request.toolName === "subagent" || request.toolName === "subagent_fork") {
          return executeSubagentTool(options.subagent, request)
        }
        if (request.toolName === "subagent_collect") return executeSubagentCollectTool(options.subagent, request)
        if (request.toolName === "attachment_search") return executeAttachmentSearchTool(options.attachmentResources, request)
        if (request.toolName === "attachment_read") return executeAttachmentReadTool(options.attachmentResources, request)
        if (options.localFunctions?.names.includes(request.toolName)) {
          return options.localFunctions.execute(request)
        }
        const pluginResult = await options.pluginRuntime?.executeTool(request)
        if (pluginResult) return pluginResult
        const binding = mcpBindings.get(`${request.sessionID}:${request.toolName}`) ?? mcpBindings.get(`*:${request.toolName}`)
        if (binding && options.mcp) {
          if (binding.scope?.kind === "session" && binding.scope.sessionID !== request.sessionID) {
            return { ok: false, output: "MCP Tool 不属于当前 Session", errorCode: "tool_failed", status: "failed" }
          }
          return options.mcp.callTool({
            serverID: binding.serverID,
            ...(binding.scope ? { scope: binding.scope } : {}),
            toolName: binding.toolName,
            input: request.input,
            sessionID: request.sessionID,
            ...(request.signal ? { signal: request.signal } : {}),
          })
        }
        return { ok: false, output: "工具未注册" }
      },
    },
    ready,
    refresh: refreshMcpTools,
    definitionsFor: async (sessionID) => {
      const loaded = options.mcp ? await loadMcpTools(options.mcp, sessionID, options.mcpPassthrough) : { definitions: [], bindings: new Map() }
      loaded.bindings.forEach((binding, name) => mcpBindings.set(`${sessionID}:${name}`, binding))
      const pluginDefinitions = options.pluginRuntime ? await options.pluginRuntime.listTools(sessionID) : []
      return [...(await baseDefinitionsFor(sessionID)), ...loaded.definitions, ...pluginDefinitions]
    },
  }

  async function sourcesFor(sessionID: string): Promise<ReadonlyMap<string, NexumToolSource>> {
    const loaded = options.mcp ? await loadMcpTools(options.mcp, sessionID, options.mcpPassthrough) : { definitions: [], bindings: new Map() }
    const sources = new Map<string, NexumToolSource>((await baseDefinitionsFor(sessionID)).map((definition) => [definition.name, { kind: "builtin" }]))
    options.localFunctions?.sources.forEach((source, name) => sources.set(name, source))
    loaded.bindings.forEach((binding, name) => {
      sources.set(name, {
        kind: "mcp",
        serverID: binding.serverID,
        transport: binding.transport,
        ...(binding.scope ? { scope: binding.scope } : {}),
      })
    })
    const pluginDefinitions = options.pluginRuntime ? await options.pluginRuntime.listTools(sessionID) : []
    pluginDefinitions.forEach((definition) => {
      const pluginID = pluginIDFromToolName(definition.name)
      if (pluginID) sources.set(definition.name, { kind: "plugin", pluginID })
    })
    return sources
  }

  function baseDefinitions(): readonly ModelToolDefinition[] {
    return [...builtinDefinitions, ...localFunctionDefinitions]
  }

  async function baseDefinitionsFor(sessionID: string): Promise<readonly ModelToolDefinition[]> {
    const child = await options.subagent?.get(sessionID)
    if (!child) return baseDefinitions()
    return baseDefinitions().filter((definition) => definition.name !== "subagent" && definition.name !== "subagent_fork" && definition.name !== "subagent_collect")
  }

  async function refreshMcpTools(): Promise<void> {
    if (!options.mcp) return
    if (refreshPromise) return refreshPromise
    refreshPromise = loadMcpTools(options.mcp, undefined, options.mcpPassthrough)
      .then((loaded) => {
        definitions.splice(builtinDefinitions.length, definitions.length - builtinDefinitions.length, ...loaded.definitions)
        mcpDefinitions = loaded.definitions
        mcpBindings.clear()
        loaded.bindings.forEach((binding, name) => mcpBindings.set(`*:${name}`, binding))
        refreshCatalog()
      })
      .finally(() => {
        refreshPromise = undefined
      })
    return refreshPromise
  }

  function refreshCatalog(): void {
    const additions = [...localFunctionDefinitions, ...mcpDefinitions]
    definitions.splice(builtinDefinitions.length, definitions.length - builtinDefinitions.length, ...additions)
    names.splice(builtinDefinitions.length, names.length - builtinDefinitions.length, ...additions.map((definition) => definition.name))
  }
}

async function loadMcpTools(mcp: McpPort, sessionID: string | undefined, passthrough: NexumBrowserPassthroughOptions | undefined): Promise<{
  readonly definitions: readonly ModelToolDefinition[]
  readonly names: readonly string[]
  readonly bindings: ReadonlyMap<string, { serverID: string; toolName: string; scope?: McpServerScope; transport: "http" | "stdio" }>
}> {
  const servers = (await mcp.listServers(sessionID ? { sessionID } : undefined))
    .filter((server) => (server.status === "connected" || server.status === "available") && isMcpServerVisible(server.scope, sessionID) && matchesPassthrough(server.id, server.scope, sessionID, passthrough))
  const groups = await Promise.all(servers.map(async (server) => ({ server, tools: await mcp.listTools(server.id, server.scope) })))
  const bindings = new Map<string, { serverID: string; toolName: string; scope?: McpServerScope; transport: "http" | "stdio" }>()
  const definitions = groups.flatMap(({ server, tools }) =>
    tools.map((tool) => {
      const name = `mcp__${mcpNamespace(server.id, server.name)}__${mcpToolName(tool.name)}`
      bindings.set(name, {
        serverID: server.id,
        toolName: tool.name,
        transport: server.transport ?? "http",
        ...(server.scope ? { scope: server.scope } : {}),
      })
      return {
        name,
        description: tool.description ?? `调用 ${server.name} 的 MCP 工具 ${tool.name}`,
        parameters: tool.inputSchema ?? { type: "object" },
      }
    }),
  )
  return { definitions, names: definitions.map((definition) => definition.name), bindings }
}

/**
 * 判断 MCP Server 是否匹配用户明确授权的 Browser Passthrough。
 *
 * @param serverID MCP Server 标识
 * @param serverScope MCP Server 作用域
 * @param sessionID 当前 Session 标识
 * @param passthrough Browser Passthrough 配置
 * @returns 是否允许加入当前工具目录
 * @author lvdaxianer@yeah.net
 * @date 2026-12-29
 */
function matchesPassthrough(serverID: string, serverScope: McpServerScope | undefined, sessionID: string | undefined, passthrough: NexumBrowserPassthroughOptions | undefined): boolean {
  if (!passthrough) return true
  if (serverID !== passthrough.serverID) return false
  if (!passthrough.scope) return true
  if (passthrough.scope.kind === "session" && (!sessionID || passthrough.scope.sessionID !== sessionID)) return false
  return sameMcpScope(serverScope, passthrough.scope)
}

function isMcpServerVisible(scope: McpServerScope | undefined, sessionID: string | undefined): boolean {
  if (!sessionID || !scope) return true
  return scope.kind === "global" || scope.sessionID === sessionID
}

function pluginIDFromToolName(name: string): string | undefined {
  if (!name.startsWith("plugin__")) return undefined
  const separator = name.indexOf("__", "plugin__".length)
  const pluginID = separator === -1 ? name.slice("plugin__".length) : name.slice("plugin__".length, separator)
  return pluginID || undefined
}

function mcpNamespace(serverID: string, serverName: string): string {
  const value = (serverName.trim() || serverID).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
  return value || serverID
}

function mcpToolName(toolName: string): string {
  const value = toolName.trim().replace(/[^a-zA-Z0-9_-]+/g, "_")
  return value || "tool"
}

const skillRegistryDefinition: ModelToolDefinition = {
  name: "skill_registry",
  description: "管理 Nexum 注册表中的 Skill。name 是稳定唯一标识，path 只是注册或更新时由调用方提供的本地 Skill 源目录绝对路径，目录中必须包含 SKILL.md；不支持相对路径、URL 或 SKILL.md 文件路径。Runtime 使用一个 skillRoot 作为受控存储根目录，未配置时默认使用用户家目录；Global 受控目录为 skillRoot/.nexum/skills，Session 受控目录为 skillRoot/.nexum/sessions/<session_id>/skills。注册后 Runtime 只使用受控副本，不能把 path 当作注册落地目录。Session 使用 scope=session 将源复制到当前 Session 的受控目录，省略 path 时复制已有 Global Skill。批量操作使用 skills 数组，最多 64 项；同批次 name 不能重复，全部成功后才提交，失败会回滚本批次新建项。所有会改变状态的操作（register/register_many/add/add_many/update/unregister/remove/delete）都必须显式传 scope=global 或 scope=session，避免 Session Skill 误写入 Global。禁止用 shell 搜索 Skill。Session Skill 优先于同名 Global Skill。",
  parameters: {
    type: "object",
    properties: {
      operation: {
        type: "string",
        enum: ["list", "detail", "register", "register_many", "add", "add_many", "update", "refresh", "validate", "unregister", "remove", "delete"],
        description: "要执行的注册表操作",
      },
      scope: { type: "string", enum: ["global", "session"], description: "Skill 作用域；所有写操作必填。session 绑定到当前会话，global 写入全局注册表；只读操作省略时查询 global" },
      name: { type: "string", description: "稳定唯一的 Skill name；查询、更新、删除、刷新和注册时使用" },
      path: { type: "string", description: "Runtime Server 可访问的本地 Skill 源目录绝对路径；Global register/update 必填，Session add/update 时可用" },
      skills: {
        type: "array",
        maxItems: 64,
        items: {
          type: "object",
          properties: {
            name: { type: "string", description: "稳定唯一的 Skill name" },
            path: { type: "string", description: "Runtime Server 可访问的本地 Skill 源目录绝对路径；Session 可省略以复制 Global Skill" },
          },
          required: ["name"],
          additionalProperties: false,
        },
        description: "批量注册或添加的 Skill 列表，最多 64 项；name 不能重复",
      },
    },
    required: ["operation"],
    additionalProperties: false,
  },
}

const mcpRegistryDefinition: ModelToolDefinition = {
  name: "mcp_registry",
  description: "通过 nexum-ai Runtime MCP Registry 统一查看、注册、连接、重试、启用、禁用和移除 MCP Server。配置来源不是 MCP Server；请以 Runtime 返回的实际状态为准。注册时不要传入凭据，Context7 等 Provider 由 Runtime 适配器解析。禁用 Global MCP 前必须先取得用户确认。",
  parameters: {
    type: "object",
    properties: {
      operation: {
        type: "string",
        enum: ["list", "status", "credential_status", "register", "connect", "retry", "disable", "enable", "remove"],
        description: "要执行的 Runtime Registry 操作",
      },
      provider: { type: "string", description: "MCP Provider 名称，例如 context7" },
      name: { type: "string", description: "自定义 MCP Server 展示名称" },
      url: { type: "string", description: "远程 MCP Server 的 HTTP(S) 地址" },
      command: { type: "string", description: "本地 stdio MCP Server 启动命令" },
      args: { type: "array", items: { type: "string" }, description: "本地 MCP Server 命令参数；禁止传入凭据" },
      serverID: { type: "string", description: "Runtime Registry 中的 MCP Server 唯一名称" },
      scope: { type: "string", enum: ["global", "session"], description: "注册或操作范围；省略时默认为 global" },
      confirm: { type: "boolean", description: "对 Global 禁用操作的明确用户确认" },
    },
    required: ["operation"],
    additionalProperties: false,
  },
}

async function executeMcpRegistryTool(
  mcp: McpPort,
  runtime: NexumMcpRuntime,
  providerResolver: NexumMcpProviderResolver,
  request: ToolRequest,
): Promise<ToolResult> {
  const operation = request.input.operation
  if (operation !== "list" && operation !== "status" && operation !== "credential_status" && operation !== "register" && operation !== "connect" && operation !== "retry" && operation !== "disable" && operation !== "enable" && operation !== "remove") {
    return { ok: false, output: "mcp_registry 工具参数无效", errorCode: "invalid_input", status: "failed" }
  }
  if (operation === "list" || operation === "status") return { ok: true, output: JSON.stringify(await mcpRegistryState(mcp, request.sessionID)) }
  if (operation === "register") return registerMcpServer(runtime, providerResolver, mcp, request)
  if (typeof request.input.serverID !== "string" || !request.input.serverID.trim()) {
    return { ok: false, output: "mcp_registry 操作需要 serverID", errorCode: "invalid_input", status: "failed" }
  }
  const scope = parseMcpToolScope(request.input.scope, request.sessionID)
  if (!scope) return { ok: false, output: "mcp_registry scope 参数无效", errorCode: "invalid_input", status: "failed" }
  const requestedIdentity = canonicalizeMcpServerIdentity(request.input.serverID)
  const target = (await mcp.listServers({ sessionID: request.sessionID })).find((server) => canonicalizeMcpServerIdentity(server.id) === requestedIdentity && sameMcpScope(server.scope, scope))
  const serverID = target?.id ?? request.input.serverID.trim()
  if (operation === "credential_status") {
    if (!runtime.credentialStatus) return { ok: false, output: "MCP Runtime 未配置凭证状态接口", errorCode: "tool_failed", status: "failed" }
    try {
      return { ok: true, output: JSON.stringify({ operation, serverID, scope, credential: await runtime.credentialStatus(serverID, scope) }) }
    } catch (error) {
      return mcpRegistryErrorResult(error)
    }
  }
  if ((operation === "connect" || operation === "retry") && target?.status === "disabled") {
    return { ok: false, output: "MCP Server 已禁用，请先执行 enable，再执行 retry。", errorCode: "tool_failed", status: "failed" }
  }
  if (operation === "disable" && scope.kind === "global" && request.input.confirm !== true) {
    return {
      ok: true,
      output: JSON.stringify({
        requiresConfirmation: true,
        operation,
        serverID,
        scope: scope.kind,
        message: "禁用 Global MCP 会影响 nexum-ai 的其他 Session，请用户明确确认后再次调用。",
      }),
    }
  }
  try {
    const server = operation === "connect" || operation === "retry"
      ? runtime.connect
        ? await runtime.connect(serverID, scope)
        : await unsupportedMcpRuntimeOperation()
      : operation === "disable" || operation === "enable"
        ? await runtime.setDisabled(serverID, scope, operation === "disable")
        : await removeMcpServer(mcp, runtime, serverID, scope)
    return { ok: true, output: JSON.stringify({ operation, server: serializeMcpServer(server), ...(await mcpRegistryState(mcp, request.sessionID)) }) }
  } catch (error) {
    return mcpRegistryErrorResult(error)
  }
}

async function registerMcpServer(
  runtime: NexumMcpRuntime,
  providerResolver: NexumMcpProviderResolver,
  mcp: McpPort,
  request: ToolRequest,
): Promise<ToolResult> {
  const scope = parseMcpToolScope(request.input.scope, request.sessionID)
  if (!scope) return { ok: false, output: "mcp_registry scope 参数无效", errorCode: "invalid_input", status: "failed" }
  if (request.input.args !== undefined && (!Array.isArray(request.input.args) || request.input.args.some((argument) => typeof argument !== "string"))) {
    return { ok: false, output: "mcp_registry args 参数无效", errorCode: "invalid_input", status: "failed" }
  }
  try {
    const config = providerResolver.resolve({
      ...(typeof request.input.provider === "string" ? { provider: request.input.provider } : {}),
      ...(typeof request.input.name === "string" ? { name: request.input.name } : {}),
      ...(typeof request.input.url === "string" ? { url: request.input.url } : {}),
      ...(typeof request.input.command === "string" ? { command: request.input.command } : {}),
      ...(Array.isArray(request.input.args) ? { args: request.input.args } : {}),
      scope,
    })
    const server = scope.kind === "global"
      ? await runtime.registerGlobal(config)
      : await runtime.registerSession(request.sessionID, config)
    return { ok: true, output: JSON.stringify({ operation: "register", server: serializeMcpServer(server), ...(await mcpRegistryState(mcp, request.sessionID)) }) }
  } catch (error) {
    return mcpRegistryErrorResult(error)
  }
}

function parseMcpToolScope(value: unknown, sessionID: string): McpServerScope | undefined {
  if (value === undefined || value === "global") return { kind: "global" }
  if (value === "session") return { kind: "session", sessionID }
  return undefined
}

async function removeMcpServer(
  mcp: McpPort,
  runtime: NexumMcpRuntime,
  serverID: string,
  scope: McpServerScope,
): Promise<McpServer> {
  const server = (await mcp.listServers()).find((item) => item.id === serverID && sameMcpScope(item.scope, scope))
  if (!server) throw new McpError("server_not_found", `MCP Server 不存在: ${serverID}`)
  const remove = runtime.remove
  if (!remove) await unsupportedMcpRuntimeOperation()
  await remove!(serverID, scope)
  return server
}

function unsupportedMcpRuntimeOperation(): never {
  throw new McpError("runtime_closed", "MCP Runtime 未提供该控制操作")
}

async function mcpRegistryState(mcp: McpPort, sessionID: string): Promise<{
  readonly registry: "runtime"
  readonly total: number
  readonly connected: number
  readonly servers: readonly ReturnType<typeof serializeMcpServer>[]
}> {
  const servers = await mcp.listServers({ sessionID })
  return {
    registry: "runtime",
    total: servers.length,
    connected: servers.filter((server) => server.status === "connected").length,
    servers: servers.map(serializeMcpServer),
  }
}

function serializeMcpServer(server: McpServer): {
  readonly id: string
  readonly name: string
  readonly transport?: "http" | "stdio"
  readonly scope?: McpServerScope
  readonly status: McpServer["status"]
  readonly retryAttempt?: number
  readonly nextRetryAt?: number
  readonly error?: McpServer["error"]
} {
  return {
    id: server.id,
    name: server.name,
    ...(server.transport ? { transport: server.transport } : {}),
    ...(server.scope ? { scope: server.scope } : {}),
    status: server.status,
    ...(server.retryAttempt !== undefined ? { retryAttempt: server.retryAttempt } : {}),
    ...(server.nextRetryAt !== undefined ? { nextRetryAt: server.nextRetryAt } : {}),
    ...(server.error ? { error: server.error } : {}),
  }
}

function sameMcpScope(left: McpServerScope | undefined, right: McpServerScope): boolean {
  if (right.kind === "global") return !left || left.kind === "global"
  return left?.kind === "session" && left.sessionID === right.sessionID
}

function mcpRegistryErrorResult(error: unknown): ToolResult {
  if (error instanceof McpError) return { ok: false, output: `MCP Registry 操作失败：${error.message}`, errorCode: "tool_failed", status: "failed" }
  return { ok: false, output: "MCP Registry 操作失败", errorCode: "tool_failed", status: "failed" }
}

const subagentParameters = {
  type: "object" as const,
  properties: {
    name: { type: "string", description: "子代理名称" },
    text: { type: "string", description: "子代理要完成的任务" },
    label: { type: "string", description: "可选的 UI 展示标签" },
    mode: { type: "string", enum: ["continuable", "one_shot"], description: "是否允许后续继续" },
    idempotencyKey: { type: "string", description: "重试时复用的幂等键" },
  },
  required: ["name", "text"],
  additionalProperties: false,
}

const subagentDelegationGuidance = "对于跨模块、可并行或需要独立验证的复杂任务，应主动委派"
const subagentSettlementGuidance = "Runtime 会自动推送安全结算摘要；只剩等待时请结束当前回合；收到结算后可按 childSessionID 调用 subagent_collect 获取完整结果"
const subagentDescription = `启动一个独立的本地子代理处理任务。子代理是叶子执行单元，禁止再次调用 subagent 或 subagent_fork；${subagentDelegationGuidance}；${subagentSettlementGuidance}`

const subagentDefinition: ModelToolDefinition = {
  name: "subagent",
  description: subagentDescription,
  parameters: subagentParameters,
}

const subagentForkDefinition: ModelToolDefinition = {
  name: "subagent_fork",
  description: `从当前 Session 历史创建一个独立子代理。子代理是叶子执行单元，禁止再次调用 subagent 或 subagent_fork；${subagentDelegationGuidance}；${subagentSettlementGuidance}`,
  parameters: subagentParameters,
}

const subagentCollectDefinition: ModelToolDefinition = {
  name: "subagent_collect",
  description: "读取已结束子代理的最终结果。收到 Runtime 结算摘要后，使用 childSessionID 获取完整结果；不要重复调用或等待同一个结果。",
  parameters: {
    type: "object",
    properties: {
      childSessionID: { type: "string", description: "子代理 Session ID" },
    },
    required: ["childSessionID"],
    additionalProperties: false,
  },
}

const attachmentSearchDefinition: ModelToolDefinition = {
  name: "attachment_search",
  description: "在当前 Session 已 ready 的附件资源中按关键词检索有界片段；不会返回原始文件路径或完整文件内容。",
  parameters: {
    type: "object",
    properties: {
      attachmentID: { type: "string", description: "当前 Session 的附件资源 ID" },
      query: { type: "string", description: "关键词或短语" },
      limit: { type: "integer", minimum: 1, maximum: 8, description: "最多返回的片段数" },
      maxChars: { type: "integer", minimum: 1, maximum: 16384, description: "每个片段的最大字符数" },
    },
    required: ["attachmentID", "query"],
    additionalProperties: false,
  },
}

const attachmentReadDefinition: ModelToolDefinition = {
  name: "attachment_read",
  description: "读取当前 Session 已 ready 附件资源中的指定内部文件和有界行区间；每次调用最多返回受控片段。",
  parameters: {
    type: "object",
    properties: {
      attachmentID: { type: "string", description: "当前 Session 的附件资源 ID" },
      path: { type: "string", description: "压缩包内部路径或普通文件名" },
      startLine: { type: "integer", minimum: 1, description: "起始行号" },
      endLine: { type: "integer", minimum: 1, description: "结束行号" },
      maxChars: { type: "integer", minimum: 1, maximum: 32768, description: "最大字符数" },
    },
    required: ["attachmentID", "path"],
    additionalProperties: false,
  },
}

function executeAttachmentSearchTool(port: NexumAttachmentResourcePort | undefined, request: ToolRequest): Promise<ToolResult> {
  if (!port || typeof request.input.attachmentID !== "string" || typeof request.input.query !== "string") {
    return Promise.resolve({ ok: false, output: "attachment_search 工具参数无效", errorCode: "invalid_input", status: "failed" })
  }
  return port.search({
    sessionID: request.sessionID,
    attachmentID: request.input.attachmentID,
    query: request.input.query,
    ...(typeof request.input.limit === "number" ? { limit: Math.min(request.input.limit, 8) } : {}),
    ...(typeof request.input.maxChars === "number" ? { maxChars: Math.min(request.input.maxChars, 16 * 1024) } : {}),
  }).then((results) => ({ ok: true, output: JSON.stringify({ results }) })).catch(() => ({ ok: false, output: "附件资源检索失败", errorCode: "tool_failed", status: "failed" }))
}

function executeAttachmentReadTool(port: NexumAttachmentResourcePort | undefined, request: ToolRequest): Promise<ToolResult> {
  if (!port || typeof request.input.attachmentID !== "string" || typeof request.input.path !== "string") {
    return Promise.resolve({ ok: false, output: "attachment_read 工具参数无效", errorCode: "invalid_input", status: "failed" })
  }
  return port.read({
    sessionID: request.sessionID,
    attachmentID: request.input.attachmentID,
    path: request.input.path,
    ...(typeof request.input.startLine === "number" ? { startLine: request.input.startLine } : {}),
    ...(typeof request.input.endLine === "number" ? { endLine: request.input.endLine } : {}),
    ...(typeof request.input.maxChars === "number" ? { maxChars: Math.min(request.input.maxChars, 32 * 1024) } : {}),
  }).then((result) => ({ ok: true, output: JSON.stringify(result) })).catch(() => ({ ok: false, output: "附件资源读取失败", errorCode: "tool_failed", status: "failed" }))
}

function executeSubagentTool(
  coordinator: NexumSubagentCoordinator | undefined,
  request: ToolRequest,
): Promise<ToolResult> {
  if (!coordinator) return Promise.resolve({ ok: false, output: "子代理 Runtime 未配置", errorCode: "tool_failed" })
  const input = request.input
  if (typeof input.name !== "string" || typeof input.text !== "string") {
    return Promise.resolve({ ok: false, output: "子代理工具需要 name 和 text", errorCode: "invalid_input" })
  }
  const activation = {
    parentSessionID: request.sessionID,
    name: input.name,
    text: input.text,
    ...(typeof input.label === "string" ? { label: input.label } : {}),
    ...(input.mode === "continuable" ? { mode: "continuable" as const } : input.mode === "one_shot" ? { mode: "one_shot" as const } : {}),
    ...(typeof input.idempotencyKey === "string" ? { idempotencyKey: input.idempotencyKey } : {}),
    ...(request.signal ? { signal: request.signal } : {}),
  }
  const activate = request.toolName === "subagent_fork" ? coordinator.fork : coordinator.spawn
  return activate(activation)
    .then((receipt) => ({ ok: true, output: JSON.stringify(receipt) }))
    .catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "AbortError") return { ok: false, output: "子代理激活已取消", errorCode: "cancelled" as const, status: "cancelled" as const }
      if (error instanceof NexumSubagentError) return { ok: false, output: error.message, errorCode: "tool_failed" as const }
      return { ok: false, output: "子代理激活失败", errorCode: "tool_failed" as const }
    })
}

function executeSubagentCollectTool(
  coordinator: NexumSubagentCoordinator | undefined,
  request: ToolRequest,
): Promise<ToolResult> {
  if (!coordinator) return Promise.resolve({ ok: false, output: "子代理 Runtime 未配置", errorCode: "tool_failed" })
  if (typeof request.input.childSessionID !== "string" || !request.input.childSessionID.trim()) {
    return Promise.resolve({ ok: false, output: "subagent_collect 工具需要 childSessionID", errorCode: "invalid_input" })
  }
  return coordinator.collect({
    parentSessionID: request.sessionID,
    childSessionID: request.input.childSessionID,
    wait: true,
    signal: request.signal,
    ...(request.onActivity ? { onActivity: request.onActivity } : {}),
  })
    .then((result) => ({ ok: true, output: JSON.stringify(result) }))
    .catch((error: unknown) => {
      if (error instanceof NexumSubagentError) return { ok: false, output: error.message, errorCode: "tool_failed" as const }
      return { ok: false, output: "子代理最终结果读取失败", errorCode: "tool_failed" as const }
    })
}

async function executeSkillRegistryTool(
  registry: NexumSkillRegistry,
  sessionSkills: NexumSessionSkillRuntime | undefined,
  request: ToolRequest,
): Promise<ToolResult> {
  const operation = request.input.operation
  if (
    operation !== "list" &&
    operation !== "detail" &&
    operation !== "register" &&
    operation !== "register_many" &&
    operation !== "add" &&
    operation !== "add_many" &&
    operation !== "update" &&
    operation !== "refresh" &&
    operation !== "validate" &&
    operation !== "unregister" &&
    operation !== "remove" &&
    operation !== "delete"
  ) {
    return { ok: false, output: "skill_registry 工具参数无效" }
  }
  const mutating = operation === "register" || operation === "register_many" || operation === "add" || operation === "add_many" || operation === "update" || operation === "unregister" || operation === "remove" || operation === "delete"
  if (mutating && request.input.scope === undefined) return { ok: false, output: "skill_registry 写操作必须显式指定 scope=global 或 scope=session，避免 Session Skill 写入 Global" }
  const scope = request.input.scope === undefined ? "global" : request.input.scope
  if (scope !== "global" && scope !== "session") return { ok: false, output: "skill_registry scope 参数无效" }
  if (scope === "session" && !sessionSkills) return { ok: false, output: "Session Skill Runtime 未配置" }
  try {
    if (operation === "list") {
      return safeSkillRegistryResult(scope === "session"
        ? await registry.listFor?.({ namespace: "session", sessionID: request.sessionID }) ?? []
        : await registry.list())
    }
    if (operation === "detail") {
      if (typeof request.input.name !== "string" || !request.input.name.trim()) return { ok: false, output: "skill_registry 工具需要 name" }
      const summary = scope === "session"
        ? (await registry.listFor?.({ namespace: "session", sessionID: request.sessionID }) ?? []).find((item) => item.id === request.input.name)
        : (await registry.list()).find((item) => item.id === request.input.name)
      return summary ? safeSkillRegistryResult(summary) : { ok: false, output: "Skill 不存在" }
    }
    if (operation === "register" || operation === "add") {
      if (scope === "session") {
        const input = sessionSkillSourceInput(request)
        if (!input) return { ok: false, output: "Session Skill 需要 name，可选 path" }
        if (input.path) {
          const pathError = await validateSkillSourcePath(input.path)
          if (pathError) return { ok: false, output: pathError, errorCode: "invalid_input", status: "failed" }
        }
        return safeSkillRegistryResult(await sessionSkills!.add(request.sessionID, input))
      }
      if (typeof request.input.name !== "string" || !request.input.name.trim() || typeof request.input.path !== "string" || !request.input.path.trim()) {
        return { ok: false, output: "Global Skill 注册需要 name 和 path" }
      }
      const pathError = await validateSkillSourcePath(request.input.path)
      if (pathError) return { ok: false, output: pathError, errorCode: "invalid_input", status: "failed" }
      return safeSkillRegistryResult(await registry.register({ name: request.input.name, path: request.input.path.trim() }))
    }
    if (operation === "register_many" || operation === "add_many") {
      const inputs = skillBatchSourceInputs(request, scope === "global")
      if (!inputs) return { ok: false, output: "批量 Skill 需要 skills 数组，包含 1 到 64 个合法对象且 name 不能重复", errorCode: "invalid_input", status: "failed" }
      const pathErrors = await Promise.all(inputs.map((input) => input.path ? validateSkillSourcePath(input.path) : undefined))
      const pathError = pathErrors.find((value) => value !== undefined)
      if (pathError) return { ok: false, output: pathError, errorCode: "invalid_input", status: "failed" }
      if (scope === "session") {
        if (!sessionSkills!.addMany) return { ok: false, output: "Session Skill Runtime 不支持批量添加", errorCode: "invalid_input", status: "failed" }
        return safeSkillRegistryResult(await sessionSkills!.addMany(request.sessionID, inputs))
      }
      if (!registry.registerMany) return { ok: false, output: "Skill Registry 不支持批量注册", errorCode: "invalid_input", status: "failed" }
      return safeSkillRegistryResult(await registry.registerMany(inputs as readonly NexumSkillSourceInput[]))
    }
    if (operation === "update") {
      if (typeof request.input.name !== "string" || !request.input.name.trim() || typeof request.input.path !== "string" || !request.input.path.trim()) {
        return { ok: false, output: "Skill 更新需要 name 和 path" }
      }
      const pathError = await validateSkillSourcePath(request.input.path)
      if (pathError) return { ok: false, output: pathError, errorCode: "invalid_input", status: "failed" }
      if (scope === "session") return safeSkillRegistryResult(await sessionSkills!.update(request.sessionID, request.input.name, { name: request.input.name, path: request.input.path.trim() }))
      if (!registry.update) return { ok: false, output: "Skill Registry 不支持更新" }
      return safeSkillRegistryResult(await registry.update({ name: request.input.name, path: request.input.path.trim() }))
    }
    if (operation === "refresh") {
      if (request.input.name !== undefined && typeof request.input.name !== "string") return { ok: false, output: "skill_registry 工具参数无效" }
      if (scope === "session") {
        return safeSkillRegistryResult(await sessionSkills!.refresh(request.sessionID, typeof request.input.name === "string" ? request.input.name : undefined))
      }
      await registry.refresh(typeof request.input.name === "string" ? request.input.name : undefined)
      return safeSkillRegistryResult(await registry.list())
    }
    if (operation === "validate") {
      if (request.input.name !== undefined && typeof request.input.name !== "string") return { ok: false, output: "skill_registry 工具参数无效" }
      if (scope === "global") await registry.refresh(typeof request.input.name === "string" ? request.input.name : undefined)
      if (scope === "session") await sessionSkills!.refresh(request.sessionID, typeof request.input.name === "string" ? request.input.name : undefined)
      const summaries = scope === "session"
        ? await registry.listFor?.({ namespace: "session", sessionID: request.sessionID }) ?? []
        : await registry.list()
      const data = typeof request.input.name === "string" ? summaries.filter((item) => item.id === request.input.name) : summaries
      return safeSkillRegistryResult({ valid: data.length > 0 && data.every((item) => item.status === "ready"), data })
    }
    if (typeof request.input.name !== "string" || !request.input.name.trim()) return { ok: false, output: "skill_registry 工具需要 name" }
    if (operation === "unregister" || operation === "remove" || operation === "delete") {
      if (scope === "session") {
        await sessionSkills!.remove(request.sessionID, request.input.name)
        return safeSkillRegistryResult({ id: request.input.name, deleted: true, sourceDeleted: true })
      }
      if (operation === "unregister") {
      await registry.unregister(request.input.name)
      return safeSkillRegistryResult({ id: request.input.name, deleted: true })
      }
      await registry.remove(request.input.name)
      return safeSkillRegistryResult({ id: request.input.name, deleted: true, sourceDeleted: true })
    }
    return { ok: false, output: "skill_registry 工具参数无效" }
  } catch (error) {
    if (error instanceof NexumSkillRegistryError) return { ok: false, output: skillRegistryErrorOutput(error) }
    return { ok: false, output: skillRegistryOperationError(error), errorCode: "tool_failed", status: "failed" }
  }
}

async function validateSkillSourcePath(value: unknown): Promise<string | undefined> {
  if (typeof value !== "string" || !value.trim()) return "Skill 注册失败：NEXUM_SKILL_PATH_INVALID，path 必须是 Runtime Server 可访问的本地目录绝对路径"
  const path = value.trim()
  if (!isAbsolute(path)) return "Skill 注册失败：NEXUM_SKILL_PATH_INVALID，path 必须使用绝对路径；相对路径请先转换为 Runtime Server 可访问的绝对路径"
  const metadata = await lstat(path).catch(() => undefined)
  if (!metadata) return "Skill 注册失败：NEXUM_SKILL_SOURCE_UNAVAILABLE，源目录不存在或 Runtime Server 无法访问"
  if (!metadata.isDirectory() || metadata.isSymbolicLink()) return "Skill 注册失败：NEXUM_SKILL_SOURCE_INVALID，path 必须指向实际的 Skill 目录，而不是文件或符号链接"
  return undefined
}

function sessionSkillSourceInput(request: ToolRequest): NexumSessionSkillSourceInput | undefined {
  if (typeof request.input.name !== "string" || !request.input.name.trim()) return undefined
  if (typeof request.input.path === "string" && request.input.path.trim()) return { name: request.input.name, path: request.input.path }
  return { name: request.input.name }
}

/**
 * 解析 Skill Tool 的批量来源参数。
 *
 * @param request - 当前 Tool 请求
 * @param requirePath - 是否要求每个输入都提供源目录
 * @returns 规范化后的批量来源或 undefined
 * @author lvdaxianer@yeah.net
 * @date 2026-12-13
 */
function skillBatchSourceInputs(request: ToolRequest, requirePath: boolean): readonly (NexumSessionSkillSourceInput | NexumSkillSourceInput)[] | undefined {
  if (!Array.isArray(request.input.skills) || request.input.skills.length === 0 || request.input.skills.length > 64) return undefined
  const inputs = request.input.skills.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined
    const item = value as Record<string, unknown>
    if (typeof item.name !== "string" || !item.name.trim()) return undefined
    if (typeof item.path === "undefined") return requirePath ? undefined : { name: item.name.trim() }
    if (typeof item.path !== "string" || !item.path.trim()) return undefined
    return { name: item.name.trim(), path: item.path.trim() }
  })
  if (!inputs.every((input): input is NexumSessionSkillSourceInput | NexumSkillSourceInput => input !== undefined)) return undefined
  if (new Set(inputs.map((input) => input.name)).size !== inputs.length) return undefined
  return inputs
}

/**
 * 将 Registry 内部错误映射为各控制面共用的稳定错误码和操作提示。
 *
 * @param error - Registry 生命周期错误
 * @returns Agent 可安全展示的错误文本
 * @author lvdaxianer@yeah.net
 * @date 2026-11-28
 */
function skillRegistryErrorOutput(error: NexumSkillRegistryError): string {
  const details = {
    builtin: ["NEXUM_SKILL_BUILTIN", "内置 Skill 不能取消注册，请使用 remove"],
    source_not_removable: ["NEXUM_SKILL_SOURCE_NOT_REMOVABLE", "只有内置 Skill 支持删除源目录"],
    source_remove_failed: ["NEXUM_SKILL_SOURCE_DELETE_FAILED", "源目录删除失败，注册记录已保留"],
    persistence_failed: ["NEXUM_SKILL_REGISTRY_STORAGE_FAILED", "注册状态保存失败，源目录未改动"],
    managed_root_not_configured: ["NEXUM_SKILL_MANAGED_ROOT_NOT_CONFIGURED", "当前 Runtime 未配置 Global/Session Skill 受控目录"],
    managed_root_invalid: ["NEXUM_SKILL_MANAGED_ROOT_INVALID", "Skill 受控目录必须是绝对路径"],
    batch_invalid: ["NEXUM_SKILL_BATCH_INVALID", "Skill 批次参数无效"],
    batch_conflict: ["NEXUM_SKILL_BATCH_CONFLICT", "Skill 批次包含内容冲突"],
  }[error.code]
  return `Skill 注册表操作失败：${details[0]}，${details[1]}`
}

function skillRegistryOperationError(error: unknown): string {
  if (error instanceof NexumSkillInvocationError) {
    const details = {
      skill_not_found: ["NEXUM_SKILL_NOT_FOUND", "Session Skill 来源不存在"],
      skill_not_ready: ["NEXUM_SKILL_NOT_READY", "Skill 当前不可用，请检查 SKILL.md 和校验状态"],
      skill_permission_denied: ["NEXUM_SKILL_PERMISSION_DENIED", "Session Skill 需要 skill.use 权限，请先批准该权限"],
    }[error.code]
    return `Skill 注册表操作失败：${details[0]}，${details[1]}`
  }
  const message = error instanceof Error ? error.message : ""
  const details = {
    "Skill 源目录无效": ["NEXUM_SKILL_SOURCE_INVALID", "源目录缺少有效的 SKILL.md 或 frontmatter"],
    "Session Skill 源目录无效": ["NEXUM_SKILL_SOURCE_INVALID", "源目录缺少有效的 SKILL.md 或 frontmatter"],
    "Skill name 与源目录不匹配": ["NEXUM_SKILL_NAME_MISMATCH", "name 必须匹配 SKILL.md frontmatter 中的 name"],
    "Skill managed root 未配置": ["NEXUM_SKILL_MANAGED_ROOT_NOT_CONFIGURED", "当前 Runtime 未配置 Session Skill 受控目录"],
    "Skill 源目录必须是实际目录": ["NEXUM_SKILL_SOURCE_INVALID", "源路径必须指向实际目录"],
  }[message]
  if (details) return `Skill 注册表操作失败：${details[0]}，${details[1]}`
  return "Skill 注册表操作失败：NEXUM_SKILL_OPERATION_FAILED，请检查源目录、SKILL.md 和 name 是否匹配"
}

function safeSkillRegistryResult(value: unknown): ToolResult {
  return { ok: true, output: JSON.stringify(value) }
}

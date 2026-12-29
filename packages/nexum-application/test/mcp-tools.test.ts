import { expect, test } from "bun:test"
import { createNexumMcpProviderResolver, createNexumToolRegistry, type NexumMcpRuntime } from "../src/index.ts"
import { createNexumLocalFunctionRegistry } from "../src/local-functions.ts"
import { type McpPort, type McpServer, type McpServerConfig, type McpServerScope } from "@nexum/core"
import { createNexumSessionService } from "../../nexum-core/test/test-ports.ts"
import { normalizeNexumToolRequest } from "@nexum/core"

test("registers namespaced MCP tools and passes session context through calls", async () => {
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory: process.cwd() })
  const calls: Array<{ serverID: string; toolName: string; input: Record<string, unknown>; sessionID?: string }> = []
  const mcp: McpPort = {
    async listServers() {
      return [{ id: "remote", name: "Remote MCP", status: "connected" }]
    },
    async listTools() {
      return [{ name: "search", description: "Search", inputSchema: { type: "object" } }]
    },
    async listResources() { return [] },
    async listPrompts() { return [] },
    async callTool(input) {
      calls.push(input)
      return { ok: true, output: "found" }
    },
  }

  const registry = createNexumToolRegistry({ sessions, mcp })
  await registry.ready

  expect(registry.names).toContain("mcp__remote_mcp__search")
  expect(registry.definitions.find((item) => item.name === "mcp__remote_mcp__search")).toMatchObject({
    parameters: { type: "object" },
  })
  await expect(
    registry.port.execute(normalizeNexumToolRequest(session.sessionID, "mcp__remote_mcp__search", { query: "nexum" })),
  ).resolves.toEqual({ ok: true, output: "found" })
  expect(calls).toEqual([{ serverID: "remote", toolName: "search", input: { query: "nexum" }, sessionID: session.sessionID }])
})

test("debounces MCP catalog changes into a refreshed definition set", async () => {
  let notify: (() => void) | undefined
  let tools = [{ name: "search" }]
  const mcp: McpPort = {
    async listServers() { return [{ id: "remote", name: "Remote", status: "connected" }] },
    async listTools() { return tools },
    async listResources() { return [] },
    async listPrompts() { return [] },
    async callTool() { return { ok: true, output: "ok" } },
    subscribeToolsChanged(listener) {
      notify = () => listener("remote")
      return () => {}
    },
  }
  const registry = createNexumToolRegistry({ sessions: createNexumSessionService(), mcp })
  await registry.ready
  tools = [{ name: "lookup" }]
  notify?.()
  await Bun.sleep(100)

  expect(registry.names).toContain("mcp__remote__lookup")
  expect(registry.names).not.toContain("mcp__remote__search")
})

test("drops MCP tool bindings when a scoped server is removed", async () => {
  let notify: (() => void) | undefined
  let servers = [
    { id: "global", name: "Global", status: "connected" as const },
    { id: "session", name: "Session", scope: { kind: "session" as const, sessionID: "session-a" }, status: "connected" as const },
  ]
  const mcp: McpPort = {
    async listServers() { return servers },
    async listTools(serverID) { return [{ name: `${serverID}-search` }] },
    async listResources() { return [] },
    async listPrompts() { return [] },
    async callTool() { return { ok: true, output: "ok" } },
    subscribeToolsChanged(listener) {
      notify = () => listener("session", { kind: "session", sessionID: "session-a" })
      return () => {}
    },
  }
  const registry = createNexumToolRegistry({ sessions: createNexumSessionService(), mcp })
  await registry.ready
  expect(registry.names).toContain("mcp__session__session-search")

  servers = servers.filter((server) => server.id !== "session")
  notify?.()
  await Bun.sleep(100)

  expect(registry.names).not.toContain("mcp__session__session-search")
  expect(registry.names).toContain("mcp__global__global-search")
})

test("adds local JS functions to the same model tool catalog and executes them", async () => {
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory: process.cwd() })
  const localFunctions = createNexumLocalFunctionRegistry([{
    providerID: "local-tools",
    providerName: "Local Tools",
    functions: [{
      name: "echo",
      description: "Echo input",
      parameters: { type: "object", required: ["value"], properties: { value: { type: "string" } } },
      execute: async (input) => input.value,
    }],
  }])
  const registry = createNexumToolRegistry({ sessions, localFunctions })

  expect(registry.names).toContain("local__local_tools__echo")
  await expect(registry.port.execute(normalizeNexumToolRequest(session.sessionID, "local__local_tools__echo", { value: "hello" }))).resolves.toEqual({
    ok: true,
    output: "hello",
  })

  localFunctions.register({
    providerID: "local-tools",
    providerName: "Local Tools",
    functions: [{
      name: "lookup",
      description: "Lookup input",
      parameters: { type: "object", properties: { value: { type: "string" } } },
      execute: async (input) => input.value,
    }],
  })
  expect(registry.names).toContain("local__local_tools__lookup")
})

test("resolves MCP tools for the current Session and blocks cross-Session spoofing", async () => {
  const sessions = createNexumSessionService()
  const sessionA = await sessions.create({ directory: process.cwd() })
  const sessionB = await sessions.create({ directory: process.cwd() })
  const calls: Array<{ serverID: string; scope?: unknown; sessionID?: string }> = []
  const listed: Array<{ serverID: string; scope?: unknown }> = []
  const mcp: McpPort = {
    async listServers(input): Promise<readonly McpServer[]> {
      const servers: readonly McpServer[] = [
        { id: "global", name: "Global", transport: "http", scope: { kind: "global" }, status: "connected" },
        { id: "session-a", name: "Session A", transport: "stdio", scope: { kind: "session", sessionID: sessionA.sessionID }, status: "connected" },
        { id: "session-b", name: "Session B", transport: "stdio", scope: { kind: "session", sessionID: sessionB.sessionID }, status: "connected" },
      ]
      return servers.filter((server) => !input?.sessionID || server.scope?.kind === "global" || server.scope?.sessionID === input.sessionID)
    },
    async listTools(serverID, scope) {
      listed.push({ serverID, scope })
      return [{ name: `${serverID}-search`, inputSchema: { type: "object" } }]
    },
    async listResources() { return [] },
    async listPrompts() { return [] },
    async callTool(input) {
      calls.push({ serverID: input.serverID, scope: input.scope, sessionID: input.sessionID })
      return { ok: true, output: "ok" }
    },
  }
  const registry = createNexumToolRegistry({ sessions, mcp })
  await registry.ready

  const definitionsA = await registry.definitionsFor(sessionA.sessionID)
  const namesA = definitionsA.map((definition) => definition.name)
  const sessionATool = "mcp__session_a__session-a-search"
  const sessionBTool = "mcp__session_b__session-b-search"

  expect(namesA).toContain("mcp__global__global-search")
  expect(namesA).toContain(sessionATool)
  expect(namesA).not.toContain(sessionBTool)
  expect((await registry.sourcesFor(sessionA.sessionID)).get(sessionATool!)).toMatchObject({ kind: "mcp", serverID: "session-a", transport: "stdio" })
  expect(listed).toContainEqual({ serverID: "session-a", scope: { kind: "session", sessionID: sessionA.sessionID } })

  await expect(registry.port.execute(normalizeNexumToolRequest(sessionA.sessionID, sessionATool!, {}))).resolves.toEqual({ ok: true, output: "ok" })
  await expect(registry.port.execute(normalizeNexumToolRequest(sessionB.sessionID, sessionATool!, {}))).resolves.toMatchObject({ ok: false, status: "failed" })
  expect(calls).toEqual([{ serverID: "session-a", scope: { kind: "session", sessionID: sessionA.sessionID }, sessionID: sessionA.sessionID }])
})

test("Browser MCP Passthrough 只暴露用户选择的 Server Scope", async () => {
  const sessions = createNexumSessionService()
  const sessionA = await sessions.create({ directory: process.cwd() })
  const sessionB = await sessions.create({ directory: process.cwd() })
  const mcp: McpPort = {
    async listServers() {
      return [
        { id: "global", name: "Global", scope: { kind: "global" as const }, status: "connected" as const },
        { id: "browser-a", name: "Browser A", scope: { kind: "session" as const, sessionID: sessionA.sessionID }, status: "connected" as const },
      ]
    },
    async listTools(serverID) { return [{ name: `${serverID}-tool` }] },
    async listResources() { return [] },
    async listPrompts() { return [] },
    async callTool(input) { return { ok: true, output: input.serverID } },
  }
  const registry = createNexumToolRegistry({
    sessions,
    mcp,
    mcpPassthrough: { serverID: "browser-a", scope: { kind: "session", sessionID: sessionA.sessionID } },
  })
  await registry.ready

  const toolName = "mcp__browser_a__browser-a-tool"
  expect((await registry.definitionsFor(sessionA.sessionID)).map((definition) => definition.name).filter((name) => name.startsWith("mcp__"))).toEqual([toolName])
  expect((await registry.definitionsFor(sessionB.sessionID)).map((definition) => definition.name).filter((name) => name.startsWith("mcp__"))).toEqual([])
  await expect(registry.port.execute(normalizeNexumToolRequest(sessionA.sessionID, toolName, {}))).resolves.toEqual({ ok: true, output: "browser-a" })
  await expect(registry.port.execute(normalizeNexumToolRequest(sessionB.sessionID, toolName, {}))).resolves.toMatchObject({ ok: false })
})

test("keeps local Function sources separate from MCP server sources", async () => {
  const localFunctions = createNexumLocalFunctionRegistry([{
    providerID: "local-tools",
    providerName: "Local Tools",
    functions: [{
      name: "echo",
      description: "Echo input",
      parameters: { type: "object" },
      execute: async () => "ok",
    }],
  }])
  const mcp: McpPort = {
    async listServers() { return [] },
    async listTools() { return [] },
    async listResources() { return [] },
    async listPrompts() { return [] },
    async callTool() { return { ok: true, output: "unused" } },
  }
  const registry = createNexumToolRegistry({ sessions: createNexumSessionService(), mcp, localFunctions })
  await registry.ready

  const sources = await registry.sourcesFor("session-a")
  expect(sources.get("local__local_tools__echo")).toEqual({ kind: "local_function", providerID: "local-tools" })
  expect([...sources.values()].filter((source) => source.kind === "mcp")).toHaveLength(0)
})

test("lets the Agent register Context7 through the Runtime MCP Registry", async () => {
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory: process.cwd() })
  const servers: McpServer[] = []
  const configs: McpServerConfig[] = []
  const mcp: McpPort = {
    async listServers() { return servers },
    async listTools() { return [] },
    async listResources() { return [] },
    async listPrompts() { return [] },
    async callTool() { return { ok: true, output: "unused" } },
  }
  const runtime: NexumMcpRuntime = {
    async registerGlobal(config) {
      configs.push(config)
      const server = { id: config.id, name: config.name, transport: "http" as const, scope: { kind: "global" as const }, status: "pending" as const }
      servers.push(server)
      return server
    },
    async registerSession() { throw new Error("unused") },
    async connect(serverID, scope) {
      const server = requireTestServer(servers, serverID, scope)
      const connected = { ...server, status: "connected" as const }
      servers.splice(servers.indexOf(server), 1, connected)
      return connected
    },
    async setDisabled(serverID, scope, disabled) {
      const server = requireTestServer(servers, serverID, scope)
      const next = { ...server, status: disabled ? "disabled" as const : "connected" as const }
      servers.splice(servers.indexOf(server), 1, next)
      return next
    },
    async credentialStatus() {
      return { status: "missing" as const, kind: "oauth" as const, needsAuthorization: false }
    },
    async remove(serverID, scope) {
      const server = requireTestServer(servers, serverID, scope)
      servers.splice(servers.indexOf(server), 1)
    },
    async removeSession() {},
  }
  const registry = createNexumToolRegistry({
    sessions,
    mcp,
    mcpRuntime: runtime,
    mcpProviderResolver: createNexumMcpProviderResolver(),
  })
  await registry.ready

  expect(registry.names).toContain("mcp_registry")
  const register = await registry.port.execute(normalizeNexumToolRequest(session.sessionID, "mcp_registry", {
    operation: "register",
    provider: "Context 7",
  }))
  expect(register.ok).toBe(true)
  expect(configs).toMatchObject([{ id: "context7", name: "Context7", url: "https://mcp.context7.com/mcp" }])

  const pendingList = JSON.parse((await registry.port.execute(normalizeNexumToolRequest(session.sessionID, "mcp_registry", { operation: "list" }))).output) as { total: number; connected: number }
  expect(pendingList).toMatchObject({ total: 1, connected: 0 })

  const credentialStatus = await registry.port.execute(normalizeNexumToolRequest(session.sessionID, "mcp_registry", { operation: "credential_status", serverID: "context7" }))
  expect(JSON.parse(credentialStatus.output)).toMatchObject({ credential: { status: "missing", kind: "oauth" } })

  const confirmation = await registry.port.execute(normalizeNexumToolRequest(session.sessionID, "mcp_registry", { operation: "disable", serverID: "context-7" }))
  expect(JSON.parse(confirmation.output)).toMatchObject({ requiresConfirmation: true, serverID: "context7" })
  expect(servers[0]?.status).toBe("pending")

  await registry.port.execute(normalizeNexumToolRequest(session.sessionID, "mcp_registry", { operation: "disable", serverID: "context7", confirm: true }))
  expect(servers[0]?.status).toBe("disabled")
  await registry.port.execute(normalizeNexumToolRequest(session.sessionID, "mcp_registry", { operation: "retry", serverID: "context7" }))
  expect(servers[0]?.status).toBe("disabled")
  await registry.port.execute(normalizeNexumToolRequest(session.sessionID, "mcp_registry", { operation: "enable", serverID: "context7" }))
  expect(servers[0]?.status).toBe("connected")
})

function requireTestServer(servers: readonly McpServer[], serverID: string, scope: McpServerScope | undefined): McpServer {
  const server = servers.find((item) => item.id === serverID && (scope?.kind === "session"
    ? item.scope?.kind === "session" && item.scope.sessionID === scope.sessionID
    : !item.scope || item.scope.kind === "global"))
  if (!server) throw new Error(`missing server ${serverID}`)
  return server
}

import { expect, test } from "bun:test"
import type { McpPort } from "@nexum/core"
import { loadNexumMcpToolCatalog } from "../src/mcp-tool-catalog.ts"

test("MCP Tool Catalog 按 Server Scope 过滤并保留原始来源元数据", async () => {
  const calls: string[] = []
  const mcp: McpPort = {
    async listServers() {
      return [
        { id: "browser-a", name: "Browser A", transport: "stdio" as const, scope: { kind: "session" as const, sessionID: "session-a" }, status: "connected" as const },
        { id: "browser-b", name: "Browser B", transport: "http" as const, scope: { kind: "global" as const }, status: "connected" as const },
      ]
    },
    async listTools(serverID) {
      calls.push(serverID)
      return [{ name: "snapshot", description: "Snapshot", inputSchema: { type: "object" } }]
    },
    async listResources() { return [] },
    async listPrompts() { return [] },
    async callTool() { return { ok: true, output: "unused" } },
  }

  const catalog = await loadNexumMcpToolCatalog(mcp, {
    sessionID: "session-a",
    serverID: "browser-a",
    scope: { kind: "session", sessionID: "session-a" },
  })

  expect(calls).toEqual(["browser-a"])
  expect(catalog.names).toEqual(["mcp__browser_a__snapshot"])
  expect(catalog.sources.get("mcp__browser_a__snapshot")).toEqual({
    kind: "mcp",
    serverID: "browser-a",
    scope: { kind: "session", sessionID: "session-a" },
    transport: "stdio",
  })
  expect(catalog.bindings.get("mcp__browser_a__snapshot")).toEqual({
    serverID: "browser-a",
    toolName: "snapshot",
    scope: { kind: "session", sessionID: "session-a" },
    transport: "stdio",
  })
  expect(catalog.names.some((name) => name.startsWith("browser_"))).toBe(false)
})

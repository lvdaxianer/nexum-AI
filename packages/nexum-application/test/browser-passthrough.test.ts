import { expect, test } from "bun:test"
import { type McpPort } from "@nexum/core"
import { createNexumSessionService } from "../../nexum-core/test/test-ports.ts"
import { createNexumToolRegistry } from "../src/local-tools.ts"
import { normalizeNexumToolRequest } from "@nexum/core"

test("Browser Passthrough 复用已注册 MCP Server 且不创建 browser 别名", async () => {
  const sessions = createNexumSessionService()
  const session = await sessions.create({ directory: process.cwd() })
  const listed: string[] = []
  const calls: string[] = []
  const mcp: McpPort = {
    async listServers() {
      return [
        { id: "browser-use", name: "Browser Use", status: "connected" as const },
        { id: "other", name: "Other", status: "connected" as const },
      ]
    },
    async listTools(serverID) {
      listed.push(serverID)
      return [{ name: "snapshot" }]
    },
    async listResources() { return [] },
    async listPrompts() { return [] },
    async callTool(input) {
      calls.push(input.serverID)
      return { ok: true, output: "ok" }
    },
  }
  const registry = createNexumToolRegistry({ sessions, mcp, mcpPassthrough: { serverID: "browser-use" } })
  await registry.ready

  const definitions = await registry.definitionsFor(session.sessionID)
  const toolName = "mcp__browser_use__snapshot"
  expect(listed.length).toBeGreaterThan(0)
  expect(listed.every((serverID) => serverID === "browser-use")).toBe(true)
  expect(definitions.map((definition) => definition.name)).toContain(toolName)
  expect(definitions.map((definition) => definition.name).some((name) => name.startsWith("browser_"))).toBe(false)
  expect((await registry.sourcesFor(session.sessionID)).get(toolName)).toMatchObject({ kind: "mcp", serverID: "browser-use" })

  await expect(registry.port.execute(normalizeNexumToolRequest(session.sessionID, toolName, {}))).resolves.toEqual({ ok: true, output: "ok" })
  expect(calls).toEqual(["browser-use"])
})

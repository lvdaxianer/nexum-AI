import { expect, test } from "bun:test"
import { type McpPort, type ToolPort } from "@nexum/core"
import { createNexumSessionService } from "../../nexum-core/test/test-ports.ts"
import { createNexumToolRegistry } from "../src/local-tools.ts"

test("Normalized Browser 过滤选中的 MCP Server raw 工具并保留 browser 工具", async () => {
  const sessions = createNexumSessionService()
  const calls: string[] = []
  const browser: ToolPort & { readonly definitions: readonly { readonly name: string; readonly description: string; readonly parameters: Record<string, unknown> }[]; readonly close: () => Promise<void> } = {
    definitions: [{ name: "browser_snapshot", description: "Browser snapshot", parameters: { type: "object" } }],
    async execute(request) {
      calls.push(request.toolName)
      return { ok: true, output: "browser" }
    },
    async close() {},
  }
  const mcp: McpPort = {
    async listServers() { return [{ id: "browser-use", name: "Browser Use", status: "connected" as const }] },
    async listTools() { return [{ name: "snapshot" }] },
    async listResources() { return [] },
    async listPrompts() { return [] },
    async callTool() { return { ok: true, output: "raw" } },
  }

  const registry = createNexumToolRegistry({ sessions, mcp, browser, mcpExcluded: { serverID: "browser-use" } })
  await registry.ready

  expect(registry.names).toContain("browser_snapshot")
  expect(registry.names).not.toContain("mcp__browser_use__snapshot")
  await registry.port.execute({ sessionID: "missing", toolName: "browser_snapshot", action: "browser_snapshot", resource: "browser_snapshot", input: {} })
  expect(calls).toEqual([])
})

test("Browser 与 Builtin 同名时保留 Builtin 定义且只出现一次", async () => {
  const sessions = createNexumSessionService()
  const browser: ToolPort & { readonly definitions: readonly { readonly name: string; readonly description: string; readonly parameters: Record<string, unknown> }[]; readonly close: () => Promise<void> } = {
    definitions: [{ name: "read", description: "Browser read", parameters: { type: "object" } }],
    async execute() { return { ok: true, output: "browser" } },
    async close() {},
  }
  const registry = createNexumToolRegistry({ sessions, browser })

  expect(registry.names.filter((name) => name === "read")).toEqual(["read"])
  expect(registry.definitions.find((definition) => definition.name === "read")?.description).toContain("读取")
})

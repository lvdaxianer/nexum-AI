import { expect, test } from "bun:test"
import { createNexumBrowserController } from "@nexum/core"
import type { McpPort } from "@nexum/core"
import type { BrowserAction, BrowserAdapterSelection } from "@nexum/protocol"
import { createPlaywrightMcpBrowserAdapter } from "../src/index.ts"

test("Playwright MCP Adapter 映射标准 Browser Session、Observation 和 Action", async () => {
  const calls: Array<{ readonly toolName: string; readonly input: Record<string, unknown> }> = []
  const listed: string[] = []
  const mcp = createFakeMcp(listed, calls)
  const adapter = createPlaywrightMcpBrowserAdapter({ mcp, serverID: "playwright", enableUnsafeScroll: true })
  const selection: BrowserAdapterSelection = { adapterID: "playwright-mcp", mode: "normalized" }
  const backend = adapter.createBackend(selection)
  const controller = createNexumBrowserController({ backend, permission: { authorize: () => true } })

  const session = await controller.createSession({ workspaceID: "workspace_001", backend: "headless-remote" })
  const page = await controller.createPage(session.id, { url: "https://example.test" })
  const observation = await controller.observe(page.id)
  await controller.act(page.id, action({ type: "click", pageID: page.id, observationID: observation.observationID, revision: observation.revision, elementRef: "@e1" }))
  await controller.act(page.id, action({ type: "fill", pageID: page.id, observationID: observation.observationID, revision: observation.revision, elementRef: "@e1", value: "Nexum" }))
  await controller.act(page.id, action({ type: "press", pageID: page.id, observationID: observation.observationID, revision: observation.revision, key: "Enter" }))
  await controller.act(page.id, action({ type: "scroll", pageID: page.id, observationID: observation.observationID, revision: observation.revision, direction: "down", amount: 500 }))
  await controller.act(page.id, action({ type: "wait", pageID: page.id, observationID: observation.observationID, revision: observation.revision, condition: { type: "text", value: "Ready" } }))
  await controller.act(page.id, action({ type: "screenshot", pageID: page.id }))

  expect(listed).toEqual(["browser_click", "browser_type", "browser_press_key", "browser_run_code_unsafe", "browser_wait_for", "browser_take_screenshot"])
  expect(calls.map((call) => call.toolName)).toEqual(["browser_navigate", "browser_snapshot", "browser_click", "browser_type", "browser_press_key", "browser_run_code_unsafe", "browser_wait_for", "browser_take_screenshot"])
  expect(calls[0]?.input).toEqual({ url: "https://example.test" })
  expect(calls[2]?.input).toMatchObject({ target: "e1" })
  expect(backend.descriptor.capabilities).toContain("browser.scroll")
})

type ActionInput =
  | { readonly type: "click"; readonly pageID: string; readonly observationID: string; readonly revision: number; readonly elementRef: string }
  | { readonly type: "fill"; readonly pageID: string; readonly observationID: string; readonly revision: number; readonly elementRef: string; readonly value: string }
  | { readonly type: "press"; readonly pageID: string; readonly observationID: string; readonly revision: number; readonly key: string }
  | { readonly type: "scroll"; readonly pageID: string; readonly observationID: string; readonly revision: number; readonly direction: "up" | "down"; readonly amount: number }
  | { readonly type: "wait"; readonly pageID: string; readonly observationID: string; readonly revision: number; readonly condition: { readonly type: "text"; readonly value: string } }
  | { readonly type: "screenshot"; readonly pageID: string }

function action(input: ActionInput): BrowserAction {
  return { ...input, actionID: crypto.randomUUID() } as BrowserAction
}

function createFakeMcp(listed: string[], calls: Array<{ readonly toolName: string; readonly input: Record<string, unknown> }>): McpPort {
  const tools = ["browser_navigate", "browser_snapshot", "browser_click", "browser_type", "browser_press_key", "browser_run_code_unsafe", "browser_wait_for", "browser_take_screenshot"]
  return {
    listServers: async () => [{ id: "playwright", name: "Playwright", status: "connected" }],
    listTools: async () => {
      listed.push(...tools.slice(2))
      return tools.map((name) => ({ name }))
    },
    listResources: async () => [],
    listPrompts: async () => [],
    callTool: async (input) => {
      calls.push({ toolName: input.toolName, input: input.input })
      return { ok: true, output: input.toolName === "browser_snapshot" ? "[ref=e1] button Submit" : "ok" }
    },
  }
}

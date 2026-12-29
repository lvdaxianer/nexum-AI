import { expect, test } from "bun:test"
import { createNexumBrowserAdapterRegistry, type NexumBrowserAdapter } from "../src/index.ts"

test("Browser Adapter Registry 支持选择和能力查询", async () => {
  const adapter = createAdapter()
  const registry = createNexumBrowserAdapterRegistry({ adapters: [adapter] })

  expect(registry.list()).toEqual([adapter.descriptor])
  expect(registry.select({ adapterID: "playwright-mcp", mode: "normalized" })).toBe(adapter)
  let missingError: unknown
  try {
    registry.select({ adapterID: "missing", mode: "normalized" })
  } catch (error) {
    missingError = error
  }
  expect(missingError).toMatchObject({ code: "browser_adapter_not_found" })
  let modeError: unknown
  try {
    registry.select({ adapterID: "playwright-mcp", mode: "passthrough" })
  } catch (error) {
    modeError = error
  }
  expect(modeError).toMatchObject({ code: "browser_adapter_mode_unsupported" })
})

test("Browser Adapter Registry 拒绝重复 ID 并关闭注册资源", async () => {
  const first = createAdapter()
  const second = createAdapter()
  const registry = createNexumBrowserAdapterRegistry({ adapters: [first] })

  let conflictError: unknown
  try {
    registry.register(second)
  } catch (error) {
    conflictError = error
  }
  expect(conflictError).toMatchObject({ code: "browser_adapter_conflict" })
  await registry.close()
  expect(first.closed).toBe(1)
})

function createAdapter(): NexumBrowserAdapter & { readonly closed: number } {
  let closed = 0
  return {
    descriptor: {
      adapterID: "playwright-mcp",
      name: "Playwright MCP",
      status: "available",
      modes: ["normalized"],
      capabilities: ["browser.observe", "browser.navigate"],
    },
    createBackend: async () => {
      throw new Error("not needed")
    },
    close: async () => {
      closed += 1
    },
    get closed() {
      return closed
    },
  }
}

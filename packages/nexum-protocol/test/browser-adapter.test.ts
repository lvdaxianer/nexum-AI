import { expect, test } from "bun:test"
import {
  NEXUM_BROWSER_ADAPTER_MODES,
  type BrowserAdapterDescriptor,
  type BrowserAdapterSelection,
} from "../src/index.ts"

test("Browser Adapter Protocol 暴露用户选择所需的模式", () => {
  expect(NEXUM_BROWSER_ADAPTER_MODES).toEqual(["normalized", "passthrough"])

  const descriptor: BrowserAdapterDescriptor = {
    adapterID: "playwright-mcp",
    name: "Playwright MCP",
    status: "available",
    modes: ["normalized"],
    capabilities: ["browser.observe", "browser.navigate"],
  }
  const selection: BrowserAdapterSelection = {
    adapterID: descriptor.adapterID,
    mode: "normalized",
    allowAutoFallback: false,
  }

  expect(selection.adapterID).toBe("playwright-mcp")
  expect(descriptor.modes).toEqual(["normalized"])
})

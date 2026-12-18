import { expect, test } from "bun:test"
import { createTestWorkbenchUiEnvironment, resolveTestWorkbenchApiPort, testWorkbenchApiUrl } from "../src/dev-config.ts"

test("uses the default Workbench API port when no override is provided", () => {
  expect(resolveTestWorkbenchApiPort(undefined)).toBe(4097)
  expect(testWorkbenchApiUrl(4097)).toBe("http://127.0.0.1:4097")
})

test("uses a valid custom Workbench API port for both server and UI", () => {
  expect(resolveTestWorkbenchApiPort("4099")).toBe(4099)
  expect(testWorkbenchApiUrl(4099)).toBe("http://127.0.0.1:4099")
})

test("falls back when the Workbench API port is invalid", () => {
  expect(resolveTestWorkbenchApiPort("0")).toBe(4097)
  expect(resolveTestWorkbenchApiPort("not-a-port")).toBe(4097)
})

test("overrides a stale UI API URL with the resolved Workbench endpoint", () => {
  expect(createTestWorkbenchUiEnvironment(4099, { VITE_NEXUM_API_URL: "http://127.0.0.1:4097" })).toMatchObject({
    VITE_NEXUM_API_URL: "http://127.0.0.1:4099",
  })
})

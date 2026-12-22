import { expect, test } from "bun:test"
import { createNexumBrowserDiagnosticsCollector } from "../src/index.ts"

test("Browser Diagnostics Collector 对高频事件按 kind 有界保留", () => {
  const collector = createNexumBrowserDiagnosticsCollector({ maxPerKind: 2 })
  collector.add({ kind: "console", message: "one" })
  collector.add({ kind: "console", message: "two" })
  collector.add({ kind: "console", message: "three" })
  expect(collector.list("console").map((item) => item.message)).toEqual(["two", "three"])
  collector.clear()
  expect(collector.list()).toEqual([])
})

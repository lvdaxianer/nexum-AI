import { expect, test } from "bun:test"
import { publicEntries } from "../../../script/nexum-package"

test("publishes function-calling through the nexum-ai subpath", () => {
  expect(publicEntries["./core/tools"].source).toBe("packages/nexum-core/src/tools.ts")
  expect(publicEntries["./function-calling"].source).toBe("packages/nexum-function-calling/src/index.ts")
  expect(Object.keys(publicEntries).filter((entry) => entry.startsWith("./function-calling/"))).toEqual([
    "./function-calling/registry",
    "./function-calling/ports",
    "./function-calling/resolver",
    "./function-calling/attachment",
    "./function-calling/csv",
    "./function-calling/json",
    "./function-calling/document",
    "./function-calling/spreadsheet",
    "./function-calling/filesystem",
    "./function-calling/browser",
    "./function-calling/shell",
    "./function-calling/orchestration",
  ])
})

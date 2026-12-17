import { expect, test } from "bun:test"
import { publicEntries } from "../../../script/nexum-package"

test("publishes requirement orchestration through the nexum-ai package", () => {
  expect(publicEntries["./requirement-orchestration"]).toEqual({
    source: "packages/nexum-builtin-plugins/src/requirement-orchestration/index.ts",
    output: "requirement-orchestration",
  })
})

import { describe, expect, test } from "bun:test"
import { resolveCompactionThreshold } from "../src/compaction-config.ts"

describe("compaction configuration", () => {
  test("leaves the threshold unset so Core can derive it from model capacity", () => {
    expect(resolveCompactionThreshold(undefined)).toBeUndefined()
  })

  test("preserves an explicit positive threshold", () => {
    expect(resolveCompactionThreshold("4500")).toBe(4500)
  })

  test("keeps explicit zero as the opt-out", () => {
    expect(resolveCompactionThreshold("0")).toBeUndefined()
  })
})

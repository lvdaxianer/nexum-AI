import { describe, expect, test } from "bun:test"
import { resolveCompactionThreshold } from "../src/compaction-config.ts"

describe("compaction configuration", () => {
  test("uses the proactive default when no threshold is configured", () => {
    expect(resolveCompactionThreshold(undefined)).toBe(8_000)
  })

  test("preserves an explicit positive threshold", () => {
    expect(resolveCompactionThreshold("4500")).toBe(4500)
  })

  test("keeps explicit zero as the opt-out", () => {
    expect(resolveCompactionThreshold("0")).toBeUndefined()
  })
})

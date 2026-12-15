import { expect, test } from "bun:test"
import type { ModelMessage } from "../src/index.ts"
import { limitNexumToolResults } from "../src/tool-result-budget.ts"

test("limits a single tool result while keeping both ends and its call id", () => {
  const messages: ModelMessage[] = [
    { role: "assistant", toolCalls: [{ id: "call-1", name: "read", input: {} }] },
    { role: "tool", toolCallID: "call-1", content: "START\n" + "middle\n".repeat(100) + "END" },
  ]

  const limited = limitNexumToolResults(messages, { perResultTokens: 12 })
  const result = limited[1]

  expect(result).toMatchObject({ role: "tool", toolCallID: "call-1" })
  expect(typeof result?.content === "string" && result.content.includes("START")).toBe(true)
  expect(typeof result?.content === "string" && result.content.includes("END")).toBe(true)
  expect(typeof result?.content === "string" && result.content.includes("结果已截断")).toBe(true)
  expect(messages[1]).toMatchObject({ content: expect.stringContaining("middle") })
})

test("spends the total tool-result budget from the newest results first", () => {
  const messages: ModelMessage[] = [
    { role: "tool", toolCallID: "old", content: "old-result ".repeat(100) },
    { role: "tool", toolCallID: "new", content: "new-result ".repeat(100) },
  ]

  const limited = limitNexumToolResults(messages, { totalTokens: 12 })
  const oldResult = limited[0]
  const newResult = limited[1]

  expect(oldResult).toMatchObject({ role: "tool", toolCallID: "old" })
  expect(newResult).toMatchObject({ role: "tool", toolCallID: "new", content: expect.stringContaining("new-resul") })
  expect(oldResult?.content).toBe("[结果已省略]")
})

test("does not limit tool results when budgets are missing or invalid", () => {
  const messages: ModelMessage[] = [{ role: "tool", toolCallID: "call-1", content: "完整结果" }]

  expect(limitNexumToolResults(messages)).toEqual(messages)
  expect(limitNexumToolResults(messages, { totalTokens: 0, perResultTokens: -1 })).toEqual(messages)
})

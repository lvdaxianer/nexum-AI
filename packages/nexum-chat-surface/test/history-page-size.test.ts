import { expect, test } from "bun:test"
import { resolveHistoryPageSize } from "../src/chat-surface.tsx"

test("ChatSurface 默认使用 30 条历史消息并接受合法自定义值", () => {
  expect(resolveHistoryPageSize(undefined)).toBe(30)
  expect(resolveHistoryPageSize(1)).toBe(1)
  expect(resolveHistoryPageSize(12)).toBe(12)
  expect(resolveHistoryPageSize(100)).toBe(100)
  expect(resolveHistoryPageSize(0)).toBe(30)
  expect(resolveHistoryPageSize(101)).toBe(30)
})

test("ChatSurface 的主历史加载路径统一使用配置后的分页大小", async () => {
  const source = await Bun.file(new URL("../src/chat-surface.tsx", import.meta.url)).text()

  expect(source).toContain("readonly historyPageSize?: number")
  expect(source.match(/limit: historyPageSize\(\)/g)).toHaveLength(4)
  expect(source).toContain("const subagentTranscriptPageSize = 5")
  expect(source).toContain("limit: subagentTranscriptPageSize")
})

import { expect, test } from "bun:test"

const source = await Bun.file(new URL("../src/chat-surface.tsx", import.meta.url)).text()

test("主历史默认每页加载 30 条", () => {
  expect(source).toContain("const DEFAULT_HISTORY_PAGE_SIZE = 30")
})

test("历史存在更早消息时提供可点击的加载更多入口", () => {
  expect(source).toContain("<Show when={historyHasMore()}>")
  expect(source).toContain('aria-label={copy("loadEarlierHistory")}')
  expect(source).toContain('onClick={() => { if (conversationBody) void loadEarlierHistory(conversationBody) }}')
  expect(source).toContain("disabled={historyLoading()}")
})

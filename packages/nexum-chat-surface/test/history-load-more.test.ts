import { expect, test } from "bun:test"

const source = await Bun.file(new URL("../src/chat-surface.tsx", import.meta.url)).text()
const styles = await Bun.file(new URL("../src/styles.css", import.meta.url)).text()

test("主历史默认每页加载 30 条", () => {
  expect(source).toContain("const DEFAULT_HISTORY_PAGE_SIZE = 30")
})

test("历史存在更早消息时提供可点击的加载更多入口", () => {
  expect(source).toContain("<Show when={historyHasMore()}>")
  expect(source).toContain('aria-label={copy("loadEarlierHistory")}')
  expect(source).toContain('onClick={() => { if (conversationBody) void loadEarlierHistory(conversationBody) }}')
  expect(source).toContain("disabled={historyLoading()}")
})

test("prepend 的历史条目不播放入场动画，分页加载不插入额外占位提示条，条目不用估算高度", () => {
  expect(source).toContain("for (const item of earlierItems) renderedItemIDs.add(item.id)")
  expect(source).toContain('<Show when={historyLoading() && chatItems().length === 0}>')
  expect(styles).not.toMatch(/\.nexum-chat-item[^{]*\{[^}]*content-visibility/s)
})

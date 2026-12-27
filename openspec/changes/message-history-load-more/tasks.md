# Tasks

## 1. 历史分页交互测试

- [x] 1.1 在 `packages/nexum-chat-surface/test/history-page-size.test.ts` 更新默认页大小断言为 30，并新增 `history-load-more.test.ts` 源码契约断言：顶部加载按钮受 `historyHasMore` 控制、点击调用 `loadEarlierHistory`、请求期间禁用；先运行 focused test，确认实现前因默认值和按钮缺失而失败。

## 2. ChatSurface 实现

- [x] 2.1 将 `packages/nexum-chat-surface/src/chat-surface.tsx` 的主历史默认页大小改为 30，并在消息流顶部加入可访问的“加载更多”按钮，复用现有 `loadEarlierHistory` 的游标、忙碌、错误和滚动锚定逻辑；运行 focused test 验证默认值与按钮契约通过。
- [x] 2.2 在 `packages/nexum-chat-surface/src/i18n.ts` 增加中文、英文、日文的加载更多、加载中和失败重试文案，并在 `packages/nexum-chat-surface/src/styles.css` 为顶部历史控件提供不破坏窄屏布局的样式；运行 i18n 与样式契约测试验证三种 locale 都有文案且控件可见。

## 3. 文档与能力验证

- [x] 3.1 更新 `packages/nexum-chat-surface/README.zh-CN.md` 的 `historyPageSize` 说明，明确默认 30 和点击/滚动加载更早消息；运行文档检查确认示例与实现一致。
- [x] 3.2 运行 `openspec validate message-history-load-more --strict`、`bun test ./test/history-load-more.test.ts ./test/i18n.test.ts ./test/chat-styles.test.ts` 和 `bun typecheck`（均在 `packages/nexum-chat-surface`）；记录既有 `history-page-size.test.ts` 的 Solid JSX runtime 环境失败并完成可运行检查。

## 4. 集成验证

- [ ] 4.1 运行受影响包的完整 `bun test`、包级 `bun typecheck`、根目录 `bun run check` 和 `git diff --check`，确认历史加载、前端交互、类型与 lint 没有回归。

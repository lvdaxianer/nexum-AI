# Tasks

## 1. 默认适配器顺序规范化

- [x] 1.1 在 `packages/nexum-surface-adapter/test/default-adapter.test.ts` 增加倒序 HTTP 历史响应测试，断言 `loadHistory` 返回的消息 `index` 升序且 `total`、`hasMore`、`snapshotID`、`nextBefore` 等分页字段保持不变。
- [x] 1.2 在 `packages/nexum-surface-adapter/src/index.ts` 让默认 `loadHistory` 返回按 `index` 升序的消息副本，并运行 `bun test test/default-adapter.test.ts` 验证适配器回归测试。

## 2. ChatSurface 防御性投影

- [ ] 2.1 在 `packages/nexum-chat-surface/test/chat-projection.test.ts` 增加倒序 user/assistant/tool 历史测试，断言投影结果按 canonical `index` 升序且 tool result 仍关联到对应 assistant run。
- [ ] 2.2 在 `packages/nexum-chat-surface/src/chat-surface.tsx` 让 `historyItemsFromMessages` 在投影前按 `index` 升序处理消息副本，并运行 `bun test test/chat-projection.test.ts` 验证 UI 投影回归测试。

## 3. 集成验证

- [ ] 3.1 运行 `bun run typecheck`（从两个受影响包目录分别执行 `bun typecheck`）和仓库根目录 `bun run check`，确认类型、lint 与既有测试未回归。
- [ ] 3.2 启动 `bun run dev:surface`，用真实服务请求和倒序夹具完成浏览器冒烟测试，确认最新助手回答显示在历史末端且历史分页仍可向上加载。

## Workflow follow-up

- 按项目流程完成代码审查、逐任务审计、提交、合并到 `develop`，并归档本 OpenSpec change。

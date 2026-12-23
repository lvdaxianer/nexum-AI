# Proposal

## Why

Session 历史接口返回的消息顺序可能与消息 `index` 的 canonical 顺序相反，而 ChatSurface 直接信任响应数组顺序，导致最新助手回答显示在旧消息之前。历史项统一使用 `at = 0`，现有时间排序无法纠正该问题，因此需要在协议适配边界和视图投影边界建立明确、稳定的升序顺序。

## What Changes

- 默认 ChatSurface 协议适配器在返回历史页前按 `index` 升序排列消息，同时保留分页元数据和原始消息内容。
- ChatSurface 的历史投影在消费任意 `ChatHistoryPage` 或消息数组时按 `index` 升序处理，防止非默认适配器或 Runtime 异常顺序污染视图。
- 增加适配器和 ChatSurface 投影的回归测试，覆盖倒序输入、工具结果关联和分页元数据保留。
- 不改变历史分页游标、消息类型、事件流或公开接口字段；这是对既有历史顺序契约的修复。

## Capabilities

### New Capabilities

无。本变更修复现有历史消息恢复能力，不引入新的独立能力。

### Modified Capabilities

- `chat-surface`: 历史消息投影 SHALL 按 canonical `index` 升序渲染，不得直接依赖传输数组顺序。
- `headless-session-history`: 历史消息页 SHALL 以 `index` 升序表达 canonical 消息顺序，客户端可据此稳定恢复对话。

## Impact

- 影响 `packages/nexum-surface-adapter/src/index.ts`、`packages/nexum-chat-surface/src/chat-surface.tsx` 及其测试。
- 不新增运行时依赖，不修改 Protocol 的消息结构或 HTTP 路径。
- 需要运行两个受影响包的单元测试、类型检查，以及仓库级 `bun run check`；完成后启动示例服务进行浏览器级冒烟验证。

# Proposal

## Why

后台任务的消息回显已经支持有界历史分页，但 ChatSurface 目前只在滚动到顶部时自动加载更早消息，用户无法明确点击继续查看历史；同时主历史默认页大小仍为 20 条。需要把默认值调整为 30 条，并提供显式、可配置的“加载更多”入口。

## What Changes

- 将 ChatSurface 主 Session 历史分页的默认值调整为 30 条。
- 保留 `historyPageSize` 参数，让宿主可以用 1～100 的整数指定每次加载的消息条数。
- 在聊天历史顶部显示“加载更多”按钮，仅在 `hasMore` 为真时展示。
- 点击按钮按现有 `before`、`snapshotID` 游标请求更早消息，合并消息并保持当前可见内容位置。
- 加载中禁用重复点击，失败时保留已显示消息并提供重试入口。
- 更新 ChatSurface 文档、分页契约测试和相关能力规范。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `headless-session-history`: 明确历史页面支持默认 30 条的宿主回显场景，并保留有界分页和更早消息加载语义。
- `chat-surface`: 主历史默认页大小改为 30，并新增显式点击加载更早消息的交互，同时保留已配置页大小的一致性。

## Impact

- 主要修改 `packages/nexum-chat-surface` 的 ChatSurface 交互、文案、样式和测试。
- 不修改 HTTP 路由、Protocol 数据结构或生成 Client；现有 Server 的 `before`、`limit`、`hasMore`、`nextBefore`、`snapshotID` 已足够支持该行为。
- 更新 ChatSurface 中文 README 和 OpenSpec 能力增量；无新增依赖和数据库变更。

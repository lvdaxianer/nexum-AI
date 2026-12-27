# Proposal

## Why

用户切换离开正在运行的 Session 后再切回来，前端会重新加载状态并重连 SSE；在模型首个响应、工具执行或恢复期间，页面可能只显示运行中却没有任何可解释的进度。运行过程本身已经产生多种事件，但缺少一个可从状态快照恢复的统一阶段，导致重连后的体验像是模型停住了。

## What Changes

- 增加稳定的 `run.phase` 运行阶段事件，覆盖准备、上下文压缩、等待模型、模型增量、工具执行、交互等待、重试和收尾阶段。
- 在 Session state 中返回当前活动阶段和执行关联信息，使页面切回后无需等待下一条模型输出即可显示进度。
- ChatSurface 在会话切换和恢复期间立即展示连接/恢复状态，并在 state/SSE 到达后切换到服务端阶段。
- 更新 Protocol、Server、Core、Client Surface 的测试和七种文档语言，说明 phase 字段与 SSE 事件契约。

## Capabilities

### New Capabilities

- `runtime-phase-observability`: 为活动 Session 提供可回放的运行阶段事件和可恢复状态快照。

### Modified Capabilities

- `headless-session-control`: 会话切换、刷新和事件恢复必须立即提供当前运行阶段。
- `headless-runtime-control`: Runtime 必须区分模型等待、增量输出、工具执行和交互等待，并公开阶段事件。
- `chat-surface`: ChatSurface 必须在恢复窗口和阶段事件期间持续显示可解释反馈。
- `session-transport-recovery`: 事件流恢复必须能从 state 快照恢复当前活动阶段。

## Impact

影响 `packages/nexum-core` 的运行事件发布、`packages/nexum-protocol` 的公共类型、`packages/nexum-server` 的 Session state、`packages/nexum-client` 的生成客户端、`packages/nexum-chat-surface` 的状态投影，以及 `docs/capabilities/events.*.md` 和相关多语言文档。不会改变模型 Prompt、工具执行权限或 Session 生命周期语义。

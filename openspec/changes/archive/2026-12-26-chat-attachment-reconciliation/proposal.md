# Proposal

## Why

ChatSurface 在运行结束后同时保留实时事件投影和历史回放投影，导致同一条回答可能重复展示；实时事件时间戳和历史索引混合排序也会造成消息顺序跳动。普通 HTML、Vue 等文本附件还可能走过重的资源读取路径，放大等待时间和上下文占用。

## What Changes

- 将实时事件与权威历史消息收敛到稳定的聊天条目身份，终态刷新、重连和重复回放保持幂等。
- 使用事件序列和历史消息索引维护逻辑顺序，避免依赖不同来源的墙上时钟排序。
- 将 HTML、CSS、JavaScript、TypeScript、Vue、Java、Python 等普通文本附件统一走受限快速读取路径，并补齐客户端与服务端的格式识别。
- 保留大文件、CSV、XLSX、PDF 和压缩包的资源化与按需工具路径，避免完整内容一次性进入 Prompt。
- 为重复回放、终态刷新、顺序恢复和常见文本附件读取增加回归测试。

## Capabilities

### New Capabilities

<!-- 本次只修改现有 ChatSurface 与附件能力，不引入新的能力边界。 -->

### Modified Capabilities

- `chat-surface`: 实时消息、历史回放和恢复必须收敛为单一可见时间线，并保持逻辑顺序。
- `attachment-context`: 常见代码和文档文本格式必须使用一致的大小感知解析路径。

## Impact

- 影响 `packages/nexum-chat-surface` 的消息投影、历史合并、附件上下文和相关测试。
- 影响 `packages/nexum-server` 的附件文本格式识别测试或实现（如需要）。
- 不修改 Prompt、Runtime 或 HTTP API 公共协议；CSV、XLSX、PDF 和压缩包的 resolver 接口保持兼容。

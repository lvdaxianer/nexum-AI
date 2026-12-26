# Proposal

## Why

ChatSurface 在终态历史回放或重连恢复后，可能把 assistant/tool 历史项显示在刚提交的用户问题之前。这样用户看到的对话顺序与真实交互顺序不一致，尤其容易误以为附件内容来自错误的提问。

## What Changes

- 修复历史消息与乐观用户消息合并时丢失 canonical message index 的问题。
- 保留乐观用户消息的附件摘要和展示数据，同时继承对应历史用户消息的 `historyIndex`。
- 合并历史、实时 assistant 和工具项后统一使用稳定的 canonical 顺序排序。
- 增加终态回放、工具结果、附件摘要和重复提问场景的顺序回归测试。

## Capabilities

### New Capabilities

<!-- 无新增能力；本次修复现有 ChatSurface 行为。 -->

### Modified Capabilities

- `chat-surface`: 历史回放、实时投影和恢复合并后必须保持用户 Prompt、assistant 与工具项的逻辑顺序。

## Impact

- 影响 `packages/nexum-chat-surface/src/chat-surface.tsx` 的历史合并和排序逻辑。
- 影响 `packages/nexum-chat-surface/test/chat-projection.test.ts` 的回归测试。
- 不修改 Protocol、Server API、附件解析、权限门禁或语言设置。

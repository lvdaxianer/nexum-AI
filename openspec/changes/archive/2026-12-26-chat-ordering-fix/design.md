# Design

## Context

`ChatSurface` 先渲染本地乐观 Prompt，再通过实时事件和终态历史更新可见列表。历史消息带有 canonical `historyIndex`，而乐观 user 只有本地时间戳。当前 `mergeHistoryItems` 为避免重复会丢弃匹配的历史 user，但保留没有 `historyIndex` 的乐观 user；当历史 assistant/tool 仍被保留时，排序器无法判断两者的逻辑先后。

## Goals / Non-Goals

**Goals:**

- 让乐观 user 在与历史消息匹配后继承 canonical 位置。
- 保留当前 user 的附件摘要、图片预览和展示状态。
- 让终态历史回放、重复刷新和事件间隙恢复使用相同的稳定顺序。
- 用回归测试固定用户消息、assistant、tool call 和 tool result 的顺序。

**Non-Goals:**

- 不改变 Protocol 事件序号、Server 历史消息序号或持久化格式。
- 不改变附件上传、解析、权限门禁、语言设置或模型调用流程。
- 不引入新的排序字段、第三方依赖或实时事件缓冲机制。

## Decisions

### 1. 在历史合并阶段传递 canonical position

匹配历史 user 与当前非历史 user 时，保留当前条目作为可见条目，并将历史 user 的 `historyIndex` 复制到它。这样附件等本地展示状态不会丢失，同时排序器获得权威位置。

备选方案是直接用历史 user 替换乐观 user，但会丢失当前尚未由历史快照保存的附件预览和本地展示信息，因此不采用。

### 2. 复用现有排序器，不按网络到达顺序修补

合并结果继续交给 `orderChatItems`，使用 canonical index、同 run event sequence 和时间戳回退。这样终态刷新、重连恢复和普通历史分页都共享同一排序规则，避免为单一终态路径增加特殊 UI 分支。

备选方案是在 `mergeHistoryItems` 中直接拼接历史和当前数组，当前实现已经证明这种方式会把 assistant 放到乐观 user 前面，因此不采用。

### 3. 用真实合并场景做回归测试

测试构造带附件的乐观 user、包含匹配 user/assistant/tool 的 canonical history，并断言合并后的唯一条目及 `orderChatItems` 输出。另保留相同文本多次提问的测试，确保匹配只消耗一个对应条目，不误删更早的相同问题。

## Risks / Trade-offs

- [Risk] 多次发送完全相同的 Prompt 可能被错误匹配 → 按出现次数逐个消耗匹配项，并排除 `history:` 条目作为乐观匹配目标。
- [Risk] 历史 user 不在当前页 → 不强行创建历史位置，继续保留本地 Prompt，等待后续分页或恢复数据。
- [Risk] 当前环境的 Bun 版本对 Solid JSX 测试转换存在 `jsxDEV` 兼容问题 → 记录为基线环境限制，使用 focused 可执行验证、类型检查和完整可运行的包测试结果区分代码回归。

## Migration Plan

1. 在 focused 测试中先复现当前排序错误。
2. 修改历史合并逻辑并运行 focused 测试确认通过。
3. 运行 ChatSurface 包级类型检查、可执行的包测试和仓库检查。
4. 不需要数据迁移或 API 兼容处理；若回滚，仅回滚前端合并逻辑和回归测试。

# Design

## Context

Session 事件流已有 `assistant.thinking`、model、tool、permission、question 和 terminal 事件，但这些事件是过程事实，不是一个可恢复的当前阶段。ChatSurface 在切换 Session 时会先中断旧流，再等待 state/history/interactions，期间没有可从 state 读取的活动阶段。

## Decisions

### 1. Add one stable phase event, keep detailed events

新增 `run.phase`，phase 只表达当前生命周期阶段，保留现有细粒度事件作为事实记录。Core 在模型和工具边界调用一个小型 phase publisher，事件 data 只包含 `phase`、`executionID`、可选 `step` 和安全 detail key。phase publisher 失败不改变业务失败语义。

### 2. Derive state activity from the event history

不新增独立的活动数据库表。Server 从 `eventHub` 中读取当前 Session 的最新 `run.phase`，结合 `executionStore` 校验 execution 仍然 active，再将安全的 `activity` 放入 `NexumSessionState`。这样现有持久化 EventHub 可以在刷新和服务重启后重建阶段，避免内存状态漂移。

### 3. Make reconnect feedback immediate in ChatSurface

Session ID 变化时先设置 `recovering` 状态和本地连接提示；state 返回后应用 activity，history 与 interactions 继续恢复，SSE 连接后用 `run.phase` 更新 activity。旧服务不返回 activity 时保留恢复提示，直到已有事件或终态信息覆盖它。

### 4. Localize phase labels, not protocol values

Protocol 只传英文稳定枚举，ChatSurface 的 zh-CN、en-US、ja-JP 文案表负责用户可见文本。事件能力文档和模块文档的七个语言版本同步列出同一组 phase 值和切回恢复语义。

## Data flow

```text
Coding Loop phase boundary
  -> run.phase (ordered SSE/EventHub fact)
  -> Server state derives latest active activity
  -> ChatSurface applies state immediately
  -> subsequent run.phase events update the visible phase
```

## Error handling

Unknown phase values are ignored by the client. Missing activity is compatible with older servers. `run.phase` never carries raw prompts, hidden reasoning, credentials, or unsanitized tool data. Existing state/history/SSE recovery errors remain caller-safe and do not convert a transport issue into a Session terminal status.

## Testing

Use real Core event collection for phase ordering, protocol contract tests for type/event advertisement, Server HTTP tests for state projection, and ChatSurface projection/source tests for immediate recovery and phase localization. Run focused package tests first, then root `bun run check`.

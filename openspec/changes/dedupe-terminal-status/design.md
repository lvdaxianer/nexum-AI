# Design

## Context

同一运行的后端生命周期包含 run-level `run.settled` 和 session-level `session.completed`/`session.failed`/`session.cancelled`。ChatSurface 当前分别使用 `run:<runID>:settled` 和 `session:<runID>:<result>`，因此事件序列正确时也会创建两个终态状态项。

## Decisions

1. **统一终态条目 ID。** 所有终态事件使用 `run:<runID>:terminal` 作为稳定身份，避免依赖事件类型去重。
2. **后到事件负责更新，不负责追加。** 终态事件先通过统一 ID 查找现有项；不存在时创建，存在时更新状态、标题、文案、时间和事件类型。
3. **保留已有结果优先级。** Session 级事件可携带目标验收或失败原因，应覆盖普通 run-level 文案；没有更具体信息时保留已存在的内容。
4. **仅按 runID 合并。** 不以文案、时间或 status 猜测同一运行，防止不同轮次被错误合并。

## Data Flow

事件流 → `projectChatEvent` → `projectChatEventChanges` → 统一终态条目 → `upsertChatItem` → ChatSurface transcript。

`settleRunItems` 继续负责收敛同一 run 的思考、回答、模型调用和子代理项；本变更只统一终态提示条目本身。

## Verification

- 先收到 `run.settled`，再收到 `session.completed`：结果为单条。
- 先收到 `session.completed`，再收到 `run.settled`：结果为单条。
- 失败和取消：保留对应状态和文案。
- 同一终态事件重放：条目数量保持不变。
- 不同 runID：各自保留一条终态项。

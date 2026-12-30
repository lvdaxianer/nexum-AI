# Design

## Context

See `proposal.md` for the user-visible problem. Core already publishes
`session.recovery.pending` followed by `run.settled` with
`result: "recovery_waiting"`. ChatSurface currently filters that result out in
both event projection and run-item settlement, while the recovery notice is
projected separately as a waiting item.

## Goals / Non-Goals

**Goals:**

- 让同一 run 的模型尝试、重试、思考和助手状态与 `recovery_waiting` 的真实语义一致。
- 保持目标监督的自动恢复、任务计时和正常终态行为不变。
- 通过纯投影回归测试证明不会再出现“任务已完成/等待，但模型尝试仍运行”的矛盾状态。

**Non-Goals:**

- 不调整模型请求超时、重试次数或目标监督器的调度策略。
- 不修改 Protocol 或 HTTP API，不引入新的事件字段。
- 不把 `recovery_waiting` 当作普通 `completed`，避免误导用户认为目标已经验收完成。

## Decisions

### 1. 将 `recovery_waiting` 映射为 ChatItem 的 `waiting`

扩展现有 `settleRunItems` 的可接受状态，使 `recovery_waiting` 收到后将同一
run 的可收敛项标记为 `waiting`。这样 UI 不再显示旋转的运行图标，同时保留
“目标继续推进/等待子任务”的语义。

备选方案是直接删除模型尝试行，但这会丢失运行轨迹；或者标记为
`completed`，会把等待误报成完成。因此选择 `waiting`。

### 2. 不为 `recovery_waiting` 生成第二个终态提示

`session.recovery.pending` 已负责显示独立的恢复说明。`run.settled` 的
`recovery_waiting` 分支只收敛 run-owned items，不新增普通完成卡片，避免再次
产生重复提示。

### 3. 保持任务计时为恢复态

任务计时模块目前故意不把 `recovery_waiting` 当作最终任务终态，因为目标监督
可能继续启动下一轮。此次只修复聊天投影项，不改变任务时钟或 Session 状态的
恢复逻辑。

## Risks / Trade-offs

- [Risk] 某些历史事件只包含 `run.settled(recovery_waiting)` 而没有恢复提示，用户只能看到等待状态。→ 仍然比错误显示“执行中”准确；完整事件流会由 `session.recovery.pending` 提供具体说明。
- [Risk] `waiting` 状态的视觉文案依赖已有 ChatSurface 状态样式。→ 复用现有 `ChatItem` 状态和图标，不新增样式分支。

## Migration Plan

无需数据迁移。发布前运行 ChatSurface 投影回归测试和包级类型检查；回滚时恢复
此次 ChatSurface 投影改动即可，不影响 Core 持久化数据。

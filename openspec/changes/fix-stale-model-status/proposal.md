# Proposal

## Why

目标模式在等待子任务继续执行时会发布 `run.settled` 的
`recovery_waiting` 结果，但 ChatSurface 没有识别这个结果。于是任务底部已经显示
完成或等待，内部最后一条“模型尝试”仍显示“执行中”，用户无法判断系统是否还在工作。

## What Changes

- ChatSurface 识别 `recovery_waiting` 作为本轮运行已停止、等待后续监督恢复的结果。
- 收到该结果时，将同一 run 的模型尝试、重试、思考和助手投影收敛为等待状态，清除运行中的视觉状态。
- 保留现有目标监督提示和自动继续行为，不改变 Core 的恢复调度策略。
- 增加回归测试，覆盖目标等待、正常完成、失败和取消之间的状态边界。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `chat-surface`: ChatSurface 必须把 `recovery_waiting` 的运行投影收敛为等待状态，不能留下“运行中”的模型尝试。

## Impact

- 影响 `packages/nexum-chat-surface/src/chat-surface.tsx` 及其投影测试。
- 不修改公共 HTTP API、Protocol 数据结构或 Core 的目标监督调度。
- 不新增运行时依赖。

# Proposal

## Why

同一次运行会同时产生 `run.settled` 与 Session 级终态事件，ChatSurface 将两者按不同 ID 渲染，导致用户看到重复的“运行完成”提示。该问题直接影响运行结果的可读性，也让用户误以为任务结算了两次。

## What Changes

- 统一同一 `runID` 的运行终态投影身份。
- 让 `run.settled`、`session.completed`、`session.failed`、`session.cancelled` 后到时更新已有终态项，而不是追加新项。
- 保持不同 `runID` 的终态项相互独立。
- 增加事件乱序、重复重放以及完成/失败/取消结果的回归测试。

## Capabilities

### New Capabilities

无。本变更修复已有 ChatSurface 能力的投影一致性。

### Modified Capabilities

- `chat-surface`: 同一运行的终态事件必须投影为一个稳定可见的状态项。

## Impact

- 影响 `packages/nexum-chat-surface/src/chat-surface.tsx` 的事件投影逻辑。
- 影响 `packages/nexum-chat-surface/test/chat-projection.test.ts` 的投影回归测试。
- 不修改 Protocol、Core 事件协议、API、存储或后端事件发送逻辑。

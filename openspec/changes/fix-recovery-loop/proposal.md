# Proposal

## Why

ChatSurface 收到 `session.recovery.pending` 后会进入 `recovering`，但恢复对账只接受后端已经进入完成、失败或取消的 Session 快照。目标模式恢复期间后端可能合法地处于 `idle` 或下一轮 `running`，这些快照被忽略后，前端就会永久显示“状态恢复中”。

## What Changes

- 允许本地处于 `recovering` 时采纳 `idle` 或 `running` 的后端 Session 快照。
- 增加状态判断回归测试，覆盖恢复态收敛和普通运行态的边界。
- 不改变 Core 的恢复调度、重试次数或目标监督决策。

## Capabilities

### Modified Capabilities

- `chat-surface`: 恢复状态必须能够通过后端快照收敛到真实 Session 状态。

## Impact

- 影响 `packages/nexum-chat-surface/src/chat-surface.tsx`、`src/chat-status.ts` 及状态测试。
- 不修改公共 Protocol、HTTP API 或 Core。

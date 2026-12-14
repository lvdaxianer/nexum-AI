# Proposal

## Why

取消请求已经把 Session 标记为 `cancelled`，但 ChatSurface 仍可能根据旧的 `recovery_waiting` 执行记录继续显示“等待中”并增长任务计时。这会让用户误以为模型、工具或适配器仍在执行，也会让取消后的界面无法准确表达可恢复的终态。

## What Changes

- 取消成功后，ChatSurface 立即将当前任务计时冻结为终态，停止本地计时器，并保留最终耗时。
- Session 已进入 `cancelled`、`completed` 或 `failed` 终态时，服务端不再把旧的活动 waiting 任务作为当前任务返回。
- 保持正常运行、权限等待和进程恢复场景的任务计时行为不变。
- 为前端任务终态收敛、服务端终态 Session 的任务摘要以及取消运行链路增加回归测试。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `task-duration`: 取消后的任务必须停止计时并返回稳定终态，不得被旧的恢复等待记录重新暴露为活动任务。
- `chat-surface`: 取消成功后必须立即收敛任务状态，避免终态事件延迟造成持续等待展示。

## Impact

- 影响 `packages/nexum-chat-surface` 的取消交互与任务计时状态机。
- 影响 `packages/nexum-server` 的 Session 状态快照任务摘要投影。
- 不新增公共 API 字段，不改变适配器协议，不新增运行时依赖。

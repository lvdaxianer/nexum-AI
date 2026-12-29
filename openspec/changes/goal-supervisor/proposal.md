# Proposal

## Why

目标模式当前能够自动处理权限和 Question，但普通模型回复“本轮完成”后可能直接结束 Session，即使原始目标、编排任务或验收条件仍未完成。现有 Goal 验证、子代理结算和恢复机制分散在多个运行路径中，缺少统一的终态监督者。

现在需要把“阶段完成”和“目标完成”明确分离：模型负责执行，Runtime 负责收集持久化事实，验收器负责提供证据，只有监督器确认通过后才允许 Session 进入完成态。

## What Changes

- 新增与一次用户 Prompt 绑定的 GoalRun 监督状态，冻结原始目标、验收条件来源、进度、证据和监督决策。
- 在 Coding Loop 的终态边界接入确定性的 GoalSupervisor；模型自述完成不再直接产生 `session.completed`。
- 目标未完成、子任务未收敛或验收不完整时，自动复用原始目标续跑同一 Session。
- 通过执行日志持久化并恢复 GoalRun，保证进程重启、重复唤醒和重试不会创建重复目标或重复执行链。
- 将编排任务、子 Session 结算、测试/构建结果和业务 GoalVerifier 统一作为验收事实来源。
- ChatSurface 区分阶段完成、继续推进、恢复中、需要处理和目标已验收完成。
- 明确连续无进展保护，避免目标模式无限空转。

## Capabilities

### New Capabilities

### Modified Capabilities

- `goal-mode`: 目标模式的终态必须经过验证证据和 GoalSupervisor；未完成时自动续跑，普通模型完成文本不能直接结束目标。

## Impact

- Core Coding Loop、Goal verification、execution journal 和 execution recovery。
- Application 的 orchestration/subagent 事实聚合与父 Session 唤醒。
- Builtin requirement-orchestration plugin 的验收条件来源。
- ChatSurface 长任务状态投影、计时和可访问反馈。
- 不新增外部依赖；不改变权限、Host、Sandbox 和操作系统硬边界。

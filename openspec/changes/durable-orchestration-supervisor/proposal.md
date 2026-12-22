# Proposal

## Why

当前 Runtime 将模型当前回合结束、子代理结算和目标完成混在一起：父 Session 可能已经显示完成，但子代理仍在执行，或者子代理丢失回执后整个编排永久等待。目标模式需要的是“目标未满足就持续推进”，不能依赖模型记住继续执行，也不能依赖内存 Promise 在重启后仍然存在。

现在参考 Orca 的 Run、Task、Dispatch、Message 分层，把编排变成 Runtime 可恢复的持久化监督流程，使父任务可以结束一个回合但不能错误地宣布目标完成；子任务结算后能够可靠唤醒父任务，丢失、超时、取消和重启都能收敛。

## What Changes

- 新增持久化编排运行账本，分别记录 Run、Task、Dispatch attempt、结算证据和父任务唤醒事件。
- 将子代理自然语言完成报告降级为报告信号，由 Runtime 使用当前执行身份、子 Session 终态和验收证据决定是否结算成功。
- 将父 Session 的回合终态与编排 Run 的终态分离，未满足完成屏障时进入 `waiting_children` 或 `recovering`，并持久化唤醒父 Session 的事件。
- 增加幂等结算、版本/CAS 保护、租约超时、丢失执行恢复和有限重试，避免重复回调、旧尝试覆盖新尝试以及永久卡在 `dispatched`。
- 将取消改成可观察的状态机，只有所有 Dispatch 收敛后才宣布 Run 已取消。
- 增加真实复杂编排验证：30 个有交付物、验收标准和依赖关系的子任务，最多 8 个并发，验证批次续跑、重启恢复、丢回执、重复结算和取消收敛。

## Capabilities

### New Capabilities

- `durable-orchestration`: 提供可恢复的 Run、Task、Dispatch、Barrier、Outbox 和 Watchdog 编排生命周期。

### Modified Capabilities

- `orchestration-runtime`: 修改计划执行的持久化、结算、恢复和父 Session 唤醒要求。
- `subagent-runtime`: 修改子代理结算身份、完成证据、父任务独立恢复和取消收敛要求。
- `goal-mode`: 修改目标模式的终态判定，使目标未满足时不能因单次模型回合结束而完成。

## Impact

- 影响 `packages/nexum-core` 的编排领域类型、事件和存储端口。
- 影响 `packages/nexum-application` 的编排执行器、SessionExecution 收敛和启动恢复。
- 影响内存/文件持久化适配器、子代理事件流和 ChatSurface 的运行状态展示。
- 需要新增 Core/Application 单测及浏览器端 30 子任务稳定性验证；不改变已有单个子代理调用的公共输入格式。

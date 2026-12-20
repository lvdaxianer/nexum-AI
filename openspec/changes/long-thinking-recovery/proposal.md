# Proposal

## Why

复杂任务中，模型可能持续输出 reasoning 心跳却迟迟不进入工具或最终回答，当前工作台会把这种状态长期视为活跃，父任务和子代理都可能一直显示“思考中”。同时，点击取消后，模型流、子代理执行、父任务等待和前端状态更新没有统一的有界终止路径，容易出现取消按钮一直等待、页面仍显示运行中的情况。

## What Changes

- 为模型步骤增加独立的长思考恢复预算；持续 reasoning 仍被视为有效活动，但超过可配置预算后触发一次可恢复的压缩/重试，而不是无限等待。
- 统一模型流、Coding Loop、子代理协调器和编排执行器的取消结算顺序，确保取消在有限时间内中断上游流、释放执行占用、结算子代理和刷新父任务状态。
- 为长思考恢复、父任务取消、子代理取消和重复取消补充真实实现回归测试及工作台验证。

## Capabilities

### New Capabilities

- `long-thinking-recovery`: 为持续 reasoning 的模型步骤提供有界、可观察、可恢复的执行策略。

### Modified Capabilities

- `model-stream-termination`: 修改长时间 reasoning 和取消时的模型流终止要求。
- `subagent-runtime`: 修改子代理取消、父子任务结算和取消后的资源回收要求。
- `orchestration-runtime`: 修改编排计划取消和长时间子任务等待的终止要求。

## Impact

- 影响 `packages/nexum-core` 的模型流、Coding Loop、子代理协调器和相关类型。
- 影响 `packages/nexum-application` 的编排执行器与 Runtime 组装配置。
- 不新增对外 HTTP API；新增配置仅用于 Runtime 内部超时/恢复策略，并保持现有默认行为可向后兼容。

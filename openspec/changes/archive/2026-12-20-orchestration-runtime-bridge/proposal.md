# Proposal

## Why

当前需求编排 Plugin 只把拆解结果注入主模型上下文，是否启动 SubAgent 仍取决于主模型是否主动调用工具。复杂任务因此可能得到计划却没有真实并行执行，Plugin 的分析无法成为 Runtime 的可靠行为保证。

## What Changes

- 为 Loop Hook 增加结构化 `OrchestrationPlan` 返回能力，保留自然语言上下文注入作为解释层。
- 在 Application Runtime 增加计划校验、幂等提交和执行器边界，调用现有 SubAgent Coordinator 创建 child。
- 按计划策略调度 delegation DAG，支持并行、串行和混合依赖。
- 将 child Session、workspace、结果和恢复状态纳入编排生命周期事件。
- 保留主模型 `subagent` 工具作为补充路径，不让它成为 Plugin 自动编排的前置条件。

## Capabilities

### New Capabilities

- `orchestration-runtime`: 结构化编排计划到 SubAgent 执行的 Runtime 协议和生命周期。

### Modified Capabilities

- `subagent-runtime`: 支持由编排器提交的幂等 delegation 和计划级恢复。
- `plugin-loop-hooks`: Loop Hook 可以返回经过校验的编排计划。

## Impact

- 影响 `packages/nexum-core` 的 Loop Hook 协议和编排类型。
- 影响 `packages/nexum-builtin-plugins` 的需求编排 Plugin。
- 影响 `packages/nexum-application` 的 Runtime 组合、调度器和持久化适配。
- 影响子代理事件、workspace 生命周期、Application/Chat Surface 测试。
- 本变更不新增公开 HTTP 路径；若后续暴露编排控制 API，必须单独完成 REST API 文档门禁和客户端生成检查。

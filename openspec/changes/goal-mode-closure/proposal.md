# Proposal

## Why

目标模式目前只改变权限决策，没有把用户目标作为可持续执行的约束；当多个子代理同时完成时，父 Session 的结算 continuation 还会并发竞争，导致只处理第一批结果后提前结束或长期停留。现在需要把“已接受但未完成的目标”与可靠的结算排空统一起来，确保复杂任务必须闭环后才结束。

## What Changes

- 将同一父 Session 的子代理 settlement continuation 改为串行、可恢复的排空流程，保证已持久化的终态通知逐个交付并继续父执行。
- 为目标模式注入明确的持续执行契约：阶段性计划、子代理启动回执、等待中的工作和模型自称完成都不能单独结束目标；只有满足目标或遇到不可恢复失败才能结束。
- 保持普通模式的现有终止语义不变，并保留显式 deny、取消和失败边界。
- 增加并发 settlement、目标模式多阶段继续和普通模式回归测试，覆盖 8 个并发子代理以及 30 个复杂子任务的运行约束。

## Capabilities

### New Capabilities

- 无。

### Modified Capabilities

- `goal-mode`: 修改目标模式从权限开关扩展为可持续执行的目标约束，并保持 Goal object 生命周期与权限开关的独立性。
- `subagent-runtime`: 修改父 Session 对并发子代理终态结算的串行排空和 continuation 恢复要求。

## Impact

- 影响 `packages/nexum-core/src/subagent-coordinator.ts` 的父子结算调度与 continuation 竞争控制。
- 影响 `packages/nexum-core/src/index.ts` 及默认 prompt 资源的目标模式运行时契约注入。
- 增加 Core/Application 的回归测试；不新增公共 HTTP API，不修改生成客户端，不改变普通模式的工具权限协议。

# Proposal

## Why

Session 在进入运行态后，如果执行前的模型快照校验失败，异常会绕过 Coding Loop 的终态处理。这样会留下 `running` Session 和未结算 execution，页面只能一直显示“Agent 正在回复”，也无法通过事件流获得可恢复的失败原因。

## What Changes

- 将执行前的 Session、模型快照和历史准备阶段纳入统一运行生命周期的失败处理。
- 执行前失败时发布与普通运行失败一致的安全终态事件，并将 Session 与 execution claim 结算为失败。
- 增加回归测试，验证模型快照不可用时不会遗留 `running` 状态或活动 execution。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `nexum-run-lifecycle`: 执行开始前发生的可恢复/不可用错误也必须进入一次可观察、可结算的失败终态。

## Impact

- 影响 `packages/nexum-core/src/index.ts` 的 Coding Loop 执行边界。
- 增加 `packages/nexum-core/test/run-lifecycle.test.ts` 的 Core 回归覆盖。
- 不新增 API、数据库迁移、依赖或配置项；Protocol 和 ChatSurface 继续消费已有生命周期事件。

# Tasks

## 1. 领域状态与持久化接口

- [ ] 1.1 在 `packages/nexum-core/src/orchestration-plan.ts` 增加 Run、Task、Dispatch、Evidence、Outbox 的稳定状态和身份类型，并让 30 Task 的校验要求真实范围、交付物和验收标准；在 `packages/nexum-core/test/orchestration-plan.test.ts` 先写占位计划被拒绝、有效复杂计划通过的 RED 测试，再实现并验证测试通过。
- [ ] 1.2 在 `packages/nexum-core/src/orchestration-store.ts` 扩展持久化端口，提供基于 plan/run ID 的版本更新、幂等 Dispatch claim、settlement 记录和 parent resume outbox 操作；在 `packages/nexum-application/test/orchestration-executor.test.ts` 先写重复 claim 和版本冲突的 RED 测试，再实现内存适配并验证不重复创建。
- [ ] 1.3 在 `packages/nexum-persistence` 的文件存储和内存存储中实现新端口，保持旧 orchestration 快照可读取；运行 `bun test packages/nexum-core/test/orchestration-plan.test.ts packages/nexum-application/test/orchestration-executor.test.ts`（从对应 package 目录执行）验证持久化读写和旧数据兼容。

## 2. 编排执行器与完成屏障

- [ ] 2.1 在 `packages/nexum-application/src/orchestration-executor.ts` 将 delegation 执行映射到 Task/Dispatch attempt，并用当前 epoch 校验 settle；先添加父回合完成但子任务仍运行时 Run 不得 completed 的 RED 测试，再实现 barrier 状态投影并验证 `waiting_children`。
- [ ] 2.2 在 `packages/nexum-application/src/index.ts` 和相关 Coding Loop 适配层分离“当前回合 completed”和“编排 Run completed”，确保目标 Session 在 Run 未满足 barrier 时保持 waiting 或 active；增加回归测试证明父状态不会提前终态。
- [ ] 2.3 为 settlement、retry、stale callback 和最终 barrier 增加 `packages/nexum-application/test/orchestration-executor.test.ts` 的真实 coordinator 测试，不用全局 mock 代替状态转移；验证 30 个 required Task 缺一个时不会发布 completed。

## 3. 父任务唤醒与恢复监督

- [ ] 3.1 在 `packages/nexum-application/src/orchestration-executor.ts` 实现幂等 `parent.resume_required` Outbox，保证子任务结算先落库再唤醒父 Session；先写父不在线时仍保留事件的 RED 测试，再实现投递和重启恢复。
- [ ] 3.2 在 Runtime 启动恢复流程中加载未确认 Outbox、重新观察活动 Dispatch 并避免重复父 execution；运行 `packages/nexum-application/test/runtime.test.ts` 的新增恢复场景，验证刷新/重启后只恢复一个父 execution。
- [ ] 3.3 增加有界 Watchdog/recovery sweep，处理 lease 过期、child 无回执、可继续 child 和恢复耗尽；测试必须验证 `recovering`、`retryable`、`failed` 的稳定分支以及不产生重复 child。

## 4. 取消、证据与子代理协议

- [ ] 4.1 在 `packages/nexum-core/src/subagent.ts` 和 `packages/nexum-core/src/subagent-coordinator.ts` 绑定 child settlement 的 task/dispatch/epoch 身份，拒绝 stale 或错误来源并保留机器可判断的失败码；先写身份不匹配的 RED 测试，再实现幂等结算。
- [ ] 4.2 将 completion gate 从“有 summary”升级为“终态事实 + evidence 引用 + 验收结果”的验证入口；增加空摘要、文本声明但无终态、重复结算和真实终态无摘要的测试。
- [ ] 4.3 实现 `cancelling` 两阶段收敛，确认所有 active child 后才将 Run 设为 cancelled；增加取消中断、重复取消和无法确认停止的测试，确保不会伪造 completed 或 cancelled。

## 5. 协议、UI 与文档契约

- [ ] 5.1 更新 `packages/nexum-protocol`、`packages/nexum-server` 和生成客户端涉及的编排状态类型与事件；若修改公共 Protocol/Server HttpApi，运行 `bun run generate`（从 `packages/client`）并验证生成文件没有手工编辑。
- [ ] 5.2 更新 ChatSurface 的编排状态展示，使 `waiting_children`、`recovering`、`cancelling`、`blocked` 与 `completed` 可区分，并允许在等待期间继续发送 steer；用现有前端测试覆盖刷新、取消和重试交互。
- [ ] 5.3 更新中英文核心文档和多语言 README，说明目标模式的“回合结束不等于目标完成”、30 Task 并发上限、恢复和取消语义；运行文档链接/结构检查确认各语言版本对齐。

## 6. 复杂并发与浏览器验收

- [ ] 6.1 增加一个复杂 30 Task 测试 fixture，任务必须覆盖后端模型/事件/API/幂等、worker 执行/取消/恢复、前端交互、Protocol/SDK、一致性测试和文档验收，每个 Task 有独立交付物、验收标准和依赖。
- [ ] 6.2 在浏览器中执行该 fixture，验证一次最多 8 个 active child，父 Run 在 30 个 Task 全部验收前始终是 waiting/recovering，并且每批结算会自动唤醒父继续调度，不需要用户再次发送消息。
- [ ] 6.3 在浏览器中完整重复上述复杂任务 10 遍，记录每轮 30 个 Task 的 terminal ledger、重试/恢复次数、父唤醒次数、失败数和孤儿 child 数；只有 10/10 轮达到 30/30 verified、0 个孤儿和 0 次提前完成才通过。
- [ ] 6.4 运行受影响 package 的 focused tests、`bun run check`（仓库根目录）和 OpenSpec verify，逐项核对本变更的 Run barrier、恢复、取消、30 Task 复杂交付物和浏览器证据。

## Workflow follow-up

- 在所有任务通过代码审查、领域可靠性审查和最终审计后，将变更合并回 `multilingual-docs`。
- 合并前保留浏览器 10 轮测试记录和失败重现证据，禁止以单轮成功替代稳定性验收。

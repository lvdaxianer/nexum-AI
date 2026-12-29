# Goal Supervisor T7 审计

## 问题

继承父 Session `goalMode` 的子代理也进入了用户级 GoalRun terminal gate。子代理没有独立业务 Goal/verifier 时会被自动放入 recovery，Application completion gate 随后把结果判为 `child_not_terminal`，破坏既有子代理结算。

## 修复

- 在 Core 的内部执行上下文增加 `goalSupervisor` 控制位。
- 用户 Prompt 和父 Session 默认继续创建/执行 GoalRun。
- Subagent Runtime 的初始执行和 continuation 明确传 `goalSupervisor: false`，由子代理自己的 completion gate 负责 `evidence`、`acceptance` 和摘要校验。
- 子代理仍继承 `goalMode` 的 Permission/Question 行为，但不再把内部 child task 当成用户目标终态。

## 验证

- `cd packages/nexum-application && bun test test/runtime.test.ts`：49 pass，0 fail。
- `cd packages/nexum-core && bun test test/goal-supervisor-runtime.test.ts test/goal-admission.test.ts test/goal-verification.test.ts`：9 pass，0 fail。
- `cd packages/nexum-core && bun check src/index.ts`：通过。
- `cd packages/nexum-application && bun check src/subagent-runtime.ts src/index.ts`：通过。
- 根 `bun run check`：18/18 packages 通过。
- `git diff --check`：通过。

## 结论

用户目标监督与子代理内部完成门职责重新分离；目标模式的父级自动续跑语义保持不变，子代理 settlement 不再被误判为目标监督失败。

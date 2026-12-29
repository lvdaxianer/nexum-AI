# Goal Supervisor T8 审计

## 变更

将 ChatSurface 的任务计时、终态判断、事件序列合并和 timer 生命周期提取到无 JSX 依赖的 `task-timing.ts`。ChatSurface 仍使用同一组生产函数，测试不再因为 Solid JSX 模块加载失败而无法执行。

## 验证

- `cd packages/nexum-chat-surface && bun test test/task-timing.test.ts test/runtime-phase.test.ts test/i18n.test.ts test/chat-status.test.ts`：18 pass，0 fail。
- `cd packages/nexum-chat-surface && bun check src/task-timing.ts src/chat-surface.tsx`：通过，18 files 无类型错误。
- `git diff --check`：通过。

## 结论

长任务 timer 的 running/waiting/recovery/final 语义、旧事件拒绝和 cancellation 冻结行为现在都有可直接执行的纯逻辑覆盖，消除了此前 `jsxDEV` 解析阻塞。

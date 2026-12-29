# Goal Supervisor T5 审计

## 范围

本轮把 Goal Supervisor 的关键状态投影到 ChatSurface：验收尚未完成时显示 checking，自动续跑或编排等待时显示 continuing，重复无进展时显示 needs_attention，只有携带 `goalVerified=true` 的 `session.completed` 才显示 verified。计时在 checking/continuing 阶段继续运行，在 needs_attention/verified 阶段冻结。

## RED / GREEN 证据

- RED：先为 `run.settled`、`session.recovery.pending` 和已验收 `session.completed` 写状态映射断言，锁定四种不可混淆的展示状态。
- GREEN：把事件映射抽到无 JSX 依赖的 `runtime-phase.ts`，ChatSurface 复用同一映射更新文案、颜色、计时和 Session 状态。
- GREEN：Core terminal gate 只在 Supervisor 返回 completed 时给 `session.completed` 加 `goalVerified=true`，普通 Session 完成事件不会误显示为“目标已验收”。

## 验证结果

- `cd packages/nexum-chat-surface && bun test test/runtime-phase.test.ts test/i18n.test.ts test/chat-status.test.ts`：10 pass，0 fail。
- `cd packages/nexum-chat-surface && bun check src/runtime-phase.ts src/i18n.ts`：通过，7 files 无类型错误。
- `cd packages/nexum-core && bun test test/goal-supervisor-runtime.test.ts test/goal-admission.test.ts test/goal-verification.test.ts test/coding-loop.test.ts test/execution-recovery.test.ts`：74 pass，0 fail。
- `cd packages/nexum-core && bun check src/goal-run.ts src/goal-supervisor.ts src/index.ts`：通过，79 files 无类型错误。
- `git diff --check`：通过。
- `test/task-timing.test.ts` 受当前依赖解析环境阻塞：`solid-js/dist/solid.js` 未导出 `jsxDEV`；不是本轮新增断言失败。
- ChatSurface 全包 `bun typecheck` 仍受工作树已有依赖缺失阻塞：`@mdgate/doc`、`@playwright/test`、`vite-plugin-solid`，并连带产生既有 E2E 测试隐式 any 错误；本轮新增的纯逻辑模块已单独通过 `bun check`。

## 审查结论

- `checking` / `continuing` 只改变展示状态，不会把执行误判为终止；任务计时仍从原始 `taskStartedAt` 持续计算。
- `needs_attention` 与 `verified` 均通过终态投影冻结计时；`needs_attention` 将 ChatSurface 置为 idle，`verified` 保留已验收成功反馈。
- `session.recovery.pending` 会立即把普通 UI 状态切换到 recovering，重复无进展则切换为 idle，避免界面继续显示后台自动执行。
- `goalVerified=true` 是服务端验收事实的显式标记，ChatSurface 不根据模型自述或普通完成事件推断目标已完成。
- 状态文案和颜色在中文、英文、日文目录中均有对应项；warning 用于检查/续跑，danger 用于需要关注，success 用于已验收。
- 本轮未修改 Protocol、Server HttpApi 或生成客户端文件。

## 已知限制

ChatSurface 的 TSX 集成测试和完整 typecheck 需要补齐当前工作树缺失的 Solid/Playwright/文档依赖；本轮用无 JSX 的状态投影测试和 Core runtime focused tests 覆盖了新增行为。最终根 `bun run check` 仍在 T6 集成阶段执行。

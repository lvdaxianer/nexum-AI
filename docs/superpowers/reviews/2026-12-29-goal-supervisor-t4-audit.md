# Goal Supervisor T4 审计

## 范围

本轮把 GoalRun Supervisor 接入 Coding Loop terminal gate：模型输出完成不再等同于目标完成，Supervisor 依据验收结果、真实 evidence、编排状态和 no-progress 状态决定完成、续跑、恢复、阻塞或需要人工关注。

## RED / GREEN 证据

- RED：新增运行时测试覆盖 incomplete 自动续跑、verified completion、重复无进展和不可恢复失败；先以失败断言锁定状态机行为。
- GREEN：terminal gate 写入 `goal.evidence.recorded` / `goal.decision`，并复用同一 GoalRun 与 execution 启动 recovery；新增测试通过。
- GREEN：补充恢复路径加载 GoalRun、blocked 不续跑、needs_attention 不续跑的边界测试。

## 验证结果

- `cd packages/nexum-core && bun test test/goal-supervisor-runtime.test.ts`：3 pass，0 fail。
- `cd packages/nexum-core && bun test test/goal-supervisor-runtime.test.ts test/goal-admission.test.ts test/goal-verification.test.ts test/coding-loop.test.ts test/execution-recovery.test.ts`：73 pass，0 fail。
- `cd packages/nexum-core && bun check src/goal-run.ts src/goal-supervisor.ts src/index.ts`：通过，79 files 无类型错误。
- `cd packages/nexum-core && bun test`：当前工作树全包结果为 481 pass / 12 fail / 3 errors；失败集中在既有 `run.phase` 事件期望与测试不一致，以及 `@nexum/function-calling` 缺失的测试加载错误，T4 focused tests 未出现失败。
- `git diff --check`：通过。
- `openspec validate goal-supervisor --strict`：待任务清单更新后执行。

## 审查结论

- `goal.decision=completed` 只有在 verification passed、evidence 非空且所有冻结 criteria 映射为 passed 时产生；随后才允许原有 `session.completed` 结算。
- `continue` / `recover` 写入 recovery waiting，复用原 executionID 和 GoalRun，通过定时 recovery 自动再次调用 Coding Loop。
- recovery admission 会重新加载最新 GoalRun，因此不会因 `mode=recovery` 缺少普通 Prompt 而丢失监督状态。
- `needs_attention` 将 Session 保持 idle，不设置 recovery timer；`blocked` 进入 failed，均不会无限续跑。
- no-progress fingerprint 只由验收状态、真实 evidence、criteria 状态和编排状态组成，不使用模型自述作为 evidence。
- 既有非 GoalRun 旧路径仍保留，避免没有 execution journal 的旧调用被静默改变。
- 本轮没有新增 HTTP API、前端交互或生产日志；没有生成 SDK 的要求。

## 已知限制

T4 的 ChatSurface 状态投影和长任务文案属于后续 T5；跨进程 recovery 继续依赖现有 execution store/recovery 机制，最终根 check 仍需在全部任务完成后执行。

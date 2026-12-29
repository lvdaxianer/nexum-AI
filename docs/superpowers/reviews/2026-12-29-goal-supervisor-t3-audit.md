# Goal Supervisor T3 审计

## 范围

本轮将 GoalRun 接入 Core 的 Goal mode admission：原始 Prompt、GoalRun 身份、显式 Goal 条件和编排计划验收条件在模型调用前形成 durable facts；普通模式保持原有路径。

## RED / GREEN 证据

- RED：新增 `goal-admission.test.ts` 覆盖目标模式 admission、普通模式隔离和活动 GoalRun 复用边界。
- GREEN：实现 admission 后，目标模式写入 `goal.started` 与 `goal.criteria.frozen`，普通模式不产生 `goal.*` facts；测试通过。
- GREEN：补充 exact Prompt、criteria provenance 和活动 GoalRun 原始 objective 保持测试，均通过。

## 验证结果

- `cd packages/nexum-core && bun test test/goal-admission.test.ts`：2 pass，0 fail。
- `cd packages/nexum-core && bun test test/goal-admission.test.ts test/execution-journal.test.ts test/coding-loop.test.ts`：63 pass，0 fail。
- `cd packages/nexum-core && bun check src/goal-run.ts src/goal-supervisor.ts src/index.ts`：通过，79 files 无类型错误。
- `git diff --check`：通过。
- `openspec validate goal-supervisor --strict`：将在任务清单更新后再次执行。

## 审查结论

- `goal.started.objective` 取 admission 收到的原始 `input.text`，不取附件解析文本、模型回复或 Planner 摘要。
- `promptID` 在 Coding Loop admission 入口生成并传入执行输入，GoalRun 可用同一身份恢复与关联。
- 显式 Goal 的 `successCriteria` 标记为 `explicit`；已通过 Loop Hook 边界校验的 orchestration plan 中 task/delegation acceptance criteria 标记为 `plan`。
- criteria 在 `prompt.received` 后、首次模型调用前冻结；活动 GoalRun 只复用，不覆盖 objective 或重新创建。
- 普通模式完全绕过 GoalRun admission，不改变既有 execution journal 事实序列。
- 本轮未新增 HTTP API、前端交互或生产日志；没有生成 SDK 的要求。

## 已知限制

T3 只负责 admission 与 criteria provenance；Terminal gate 的证据收集、Supervisor 决策和自动续跑属于后续 T4。没有 execution journal 时仍保留原有 Coding Loop 行为，但不会伪造不可恢复的 GoalRun 状态。

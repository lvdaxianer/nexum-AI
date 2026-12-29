# Goal Supervisor T2 审计

## 范围

本轮完成 execution journal 中 GoalRun durable facts 的类型扩展、replay、幂等追加覆盖和 Session 删除清理验证。

## RED / GREEN 证据

- RED：先加入 GoalRun replay 测试，确认实现尚不存在时测试无法通过。
- GREEN：实现 `replayNexumGoalRun` 后，核心 replay 与 Supervisor focused tests 通过。
- GREEN：补充空 criteria 的二次冻结测试，确认 criteria 冻结是事实状态而非数组长度推断。

## 验证结果

- `cd packages/nexum-core && bun test test/goal-run-replay.test.ts test/goal-supervisor.test.ts`：7 pass，0 fail。
- `cd packages/nexum-core && bun check src/goal-run.ts src/goal-supervisor.ts src/index.ts`：通过，79 files 无类型错误。
- `cd packages/nexum-persistence && bun test test/execution-journal-store.test.ts`：5 pass，0 fail。
- `cd packages/nexum-persistence-sqlite && bun test`：37 pass，0 fail；覆盖 GoalRun journal 重开与 atomic delete。
- `cd packages/nexum-persistence-postgres && bun test`：14 pass，0 fail；本机未配置 `NEXUM_TEST_POSTGRES_URL`，真实数据库测试按项目约定跳过，集成测试入口包含 GoalRun journal round-trip。
- `git diff --check`：通过。
- `openspec validate goal-supervisor --strict`：通过。

## 审查结论

- `goal.started` 只接受同一 GoalRun ID 的重复事实，重复事实不会覆盖原始 objective、session 或 prompt。
- criteria 通过独立 `criteriaFrozen` 状态保证只冻结一次，包括空 criteria；重放时拒绝覆盖。
- evidence 追加采用去重集合，重复 evidence 不会膨胀状态。
- decision 只允许已定义的 Supervisor 决策值，非法值拒绝重放。
- 文件、SQLite、PostgreSQL 适配器复用 execution journal 的 journalID 幂等语义；Session 删除路径包含 execution journal namespace。
- 本轮没有新增 HTTP API、前端交互或生产日志，因此对应专项审查不适用。

## 已知验证限制

包级 `bun typecheck` 仍受到现有 worktree 依赖解析问题影响：`@nexum/function-calling` 缺失，以及部分测试从主 checkout 解析旧版 `@nexum/core`，导致新增 goal fact union 被报告为不兼容。该问题不影响 focused `bun check` 或上述运行时测试，后续集成任务完成后需在根 `bun run check` 中复核。

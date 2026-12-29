# Goal Supervisor Final 审计

## 交付范围

Goal mode 现在以 GoalRun + deterministic Supervisor 为唯一目标终态裁决链：

1. Prompt admission 记录原始 `prompt.text` 为 `goal.started.objective`，并按显式 Goal 条件与结构化编排验收条件冻结 criteria。
2. 验收器返回的结构化 evidence 进入 `goal.evidence.recorded`；模型自述、Planner 摘要和 UI 状态都不能作为完成证据。
3. Supervisor 依据验收状态、编排状态、取消/不可恢复失败和 no-progress fingerprint 返回 `continue`、`recover`、`completed`、`blocked`、`cancelled` 或 `needs_attention`。
4. 只有 `completed` 且 evidence 非空、所有冻结 criteria 通过时才发布带 `goalVerified=true` 的 `session.completed`；其余可恢复情况复用原 GoalRun 自动续跑。
5. ChatSurface 区分 checking、continuing、recovering、needs_attention 和 verified，并保持同一长任务计时周期。

## 验证证据

- `bun run check`：通过，18/18 packages typecheck 成功，lint 成功。
- `openspec validate goal-supervisor --strict`：通过。
- Core focused tests：74 pass，0 fail。
- ChatSurface projection/i18n/status tests：10 pass，0 fail。
- Builtin requirement-orchestration tests：31 pass，0 fail。
- Persistence journal/Goal/memory tests：10 pass，0 fail；File persistence tests：2 pass，0 fail。
- Protocol focused check：`packages/nexum-protocol` `bun check src/index.ts` 通过。
- `git diff --check`：通过。

## 契约审查

- OpenSpec、根 README、Session capability（英文/简体中文）、Runtime API 和 Events 文档已说明 GoalRun 字段来源及 `goalVerified` 终态标记。
- Core 的四类 `goal.*` journal facts 已同步到 Protocol `NexumExecutionJournalEntry`，消除 Server 类型边界不一致。
- 本仓库没有 `packages/client` 目录或 `generate` script；本次只同步了现有 Protocol 类型，没有手工修改生成 Client 文件，也没有新增 HttpApi 路由。
- 普通模式仍沿用原 terminal path；目标监督只在 GoalRun + Goal mode 条件同时成立时介入。
- `needs_attention`、`blocked`、`cancelled` 都停止自动续跑，不会无限空转或把失败伪装成完成。

## 已知限制

- `packages/nexum-chat-surface/test/task-timing.test.ts` 仍受当前依赖解析环境阻塞：`solid-js/dist/solid.js` 未导出 `jsxDEV`。新增状态映射已用无 JSX projection tests 覆盖，根 typecheck 仍通过。
- `packages/nexum-application/test/runtime.test.ts` 当前有 4 个既有编排断言失败，均表现为 child settlement 返回 `failureCode: "child_not_terminal"` 而旧断言期待 `status: "completed"`；目标监督 focused tests 和根级类型检查未受影响，未在本变更中改写该独立编排语义。

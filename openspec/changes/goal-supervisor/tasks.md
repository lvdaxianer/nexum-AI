# Tasks

## 1. GoalRun 与 Supervisor 核心契约

- [x] 1.1 定义并导出 GoalRun 的 criteria/observation 类型和 `GoalDecision`；实现确定性决策优先级、证据门禁和 no-progress 保护，并用 `packages/nexum-core/test/goal-supervisor.test.ts` 与 `cd packages/nexum-core && bun check src/goal-run.ts src/goal-supervisor.ts` 验证。

## 2. Durable GoalRun 事实与恢复

- [x] 2.1 扩展 execution journal 的 goal facts，完成 GoalRun replay、幂等追加和 Session 删除清理，并通过 memory/file/SQLite/Postgres persistence tests 验证恢复一致性。

## 3. Prompt admission 与验收条件冻结

- [x] 3.1 在 Goal mode admission 创建或复用 GoalRun，冻结原始 Prompt、criteria provenance 和 orchestration acceptance criteria，并通过 Core/Application/Builtin Plugin focused tests 验证普通模式不创建 GoalRun。

## 4. Terminal gate 与自动续跑

- [x] 4.1 在 Coding Loop terminal gate 接入 Supervisor，未完成时复用原 GoalRun 自动续跑，覆盖 verified completion、取消、不可恢复失败、重复唤醒、重启恢复和 no-progress，并通过 Core/Application runtime tests 验证每个终态只产生一次。

## 5. ChatSurface 长任务状态

- [x] 5.1 更新 ChatSurface 投影、文案和计时，使 checking/continuing/recovering/needs_attention 与 verified completion 可区分，并通过 projection/timing tests 以及 ChatSurface typecheck 验证重连、慢网络和可访问反馈。

## 6. 文档与集成验证

- [ ] 6.1 更新 goal-mode OpenSpec/main spec/README/API 文档，完成根 check、OpenSpec strict、plan consistency、domain review、project-hygiene 和 final audit，并在所有前置任务通过后归档 change。

## Workflow follow-up

- 所有 tracked tasks 完成并合并到 `develop` 后，运行最终 OpenSpec verification 和 final audit。
- 按项目归档流程归档 `goal-supervisor` change，并确认 `develop` 包含全部任务提交。

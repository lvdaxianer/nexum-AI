# Design

## Context

`requirement-orchestration` 已能调用分析模型、校验 JSON 并把结果格式化成 runtime system message，但 `NexumLoopHookResult` 目前只有 `runtimeMessages`、`modelPrompt` 和 `toolRequest`。SubAgent Runtime 已经提供 coordinator、独立 child Session 和 Git worktree 能力，缺少的是结构化计划到 coordinator 之间的受控桥接。

## Decisions

### 1. 计划是协议对象，不从提示词反解析

Loop Hook 返回可选的 `orchestrationPlan`。计划在 Plugin 边界完成 schema 校验，Runtime 再做宿主侧策略校验。`runtimeMessages` 只用于向模型解释计划，不作为执行指令来源。

### 2. Plugin 无副作用，Runtime 统一执行

Plugin 不直接创建 child 或 workspace。Application 提供 `OrchestrationExecutor`，由 Runtime 在 Session 执行边界调用。这样权限、并发、幂等、恢复和审计全部集中在 Runtime。

### 3. DAG 调度与 SubAgent Coordinator 分层

Scheduler 只负责计划节点的依赖和状态；Coordinator 负责单个 child 的创建、运行、结果、权限、workspace 和终态。Scheduler 不重复实现 child 生命周期。

### 4. 计划和 delegation 使用稳定身份

`planID`、`delegationID`、父 `executionID` 和派发幂等键共同决定一次执行。重复提交返回已有计划或 child receipt，不重新创建资源。

### 5. 失败可恢复，不静默清理

计划失败、child 失败、workspace 冲突和 Runtime 重启都保留事件及状态。只有明确 cleanup 策略才清理 workspace；集成冲突进入可见的 `review-ready`/`conflicted` 状态。

## Task boundaries

1. Core protocol and Plugin output: only loop-hook types, orchestration domain types, Plugin schema/formatter and unit tests.
2. Runtime executor: only Application orchestration executor/scheduler, coordinator adapter and persistence-facing tests.
3. Lifecycle and workspace: only Core/Application event, recovery and workspace integration behavior.
4. Integration verification: package tests, real workbench scenario, docs and final audit.

## Risks

- Plugin 计划不可信：通过 schema、DAG、权限和容量校验拒绝非法计划。
- Runtime 重启重复派发：用计划/委派幂等键和持久化状态恢复。
- child 代码自动污染主分支：默认 review gate，禁止隐式合并。
- 主模型仍然自行调用 subagent：保留手工调用，但由 Runtime 去重相同 delegation。

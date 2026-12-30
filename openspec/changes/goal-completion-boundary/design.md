# Design

## Context

See `proposal.md` for the user-visible problem. 当前 Core 在 Goal mode admission 时无条件创建 GoalRun；没有持久化 Goal 时，criteria 为空，终态监督器把 `verifyNexumGoalTerminal()` 的 `none` 当成 `verification_incomplete`，因而自动恢复。ChatSurface 对 `recovery_waiting` 保留动态计时，但无法自动续跑的终态没有统一的 final timing snapshot。

## Goals / Non-Goals

**Goals:**

- 在 admission 边界区分可监督执行目标与普通信息问答。
- 复用现有的持久化 Goal、冻结 criteria 和 orchestration plan 作为结构化事实；本变更不新增关键词或额外模型分类调用。缺少这些事实时低风险地停止自动续跑。
- 保留持久化 Goal、显式 criteria、编排子任务和失败验收的严格监督。
- 让不可继续的终态冻结耗时，避免 UI 显示动态等待。

**Non-Goals:**

- 不通过关键词判断业务验收是否通过。
- 不把模型回答文字当作外部验证证据。
- 不修改权限策略、Goal HTTP API 或持久化表结构。
- 不把所有普通问答都送入额外的模型分类调用；分类结果必须来自已有 admission 结构化结果或可复用的请求类型。

## Decisions

### 1. GoalRun admission 使用显式目标优先、编排条件兜底

持久化 Goal 是最高优先级来源；存在 active/created/paused Goal 时继续创建/恢复 GoalRun。没有持久化 Goal 时，仅当现有 `prompt.received` 编排结果提供非空验收 criteria 才创建 GoalRun。没有持久化 Goal、criteria 也为空时，不创建监督 GoalRun，保持普通 run；因此不需要另造一个易误判的 `requestKind` 分类器。

相比“所有 Goal mode Prompt 都监督”，这个边界避免把信息请求变成无限恢复；相比纯关键词匹配，持久化 Goal 和编排 criteria 都是已有的结构化事实，且不会把模型回答文字当作验收证据。

### 2. 失败关闭策略

意图缺失或不确定时不自动续跑。普通 run 仍可执行工具并返回答案；若用户需要继续执行，可提交新的 Prompt 或先创建显式 Goal。这样不会因分类服务异常造成模型调用风暴。

### 3. Timer 以终态事件冻结

ChatSurface 对 `run.completed`、`run.failed`、`run.cancelled`、`run.timeout`、`session.*` 终态以及“recovery 无 continuation”事件统一调用 final timing 转换。只有 `orchestration_waiting` 或仍可继续的 recovery 保持动态。相同 execution 的后续 stale waiting snapshot 不得覆盖 final timing。

### 4. 验收证据边界保持不变

持久化 Goal 和可监督 action 仍需要 configured verifier、工具结果、测试结果、健康检查、文件状态或子任务结算等证据。普通 Question 的“答案已输出”是交互终点，不会伪装成业务 Goal 的 verified evidence。

## Risks / Trade-offs

- [Risk] 编排 criteria 缺失时，复杂任务可能被当作普通回答结束 → 这是 fail-closed 选择；用户仍可重新提交或创建显式 Goal，且持久化 Goal 路径不受影响。
- [Risk] 某些工具调用既可能是问答取数，也可能是执行任务 → 以 admission 的持久化 Goal、criteria 和编排状态为边界，不以“调用过工具”单独决定继续。
- [Risk] recovery 事件顺序到达时可能先收到 waiting 再收到失败 → timer merge 保持 sequence 防护，第一次 final 状态冻结后拒绝同 execution 的旧 waiting 更新。

## Migration Plan

无需数据库迁移。先在 Core 和 ChatSurface 加回归测试，再上线运行时边界；旧的空 GoalRun 在重放时按“无持久化 Goal 且无可监督 criteria”处理为普通终态，不再触发新的自动续跑。若发现误停止，用户可以通过创建显式 Goal 或重新提交 Prompt 恢复执行。

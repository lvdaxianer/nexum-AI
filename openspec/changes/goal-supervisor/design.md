# Design

## Context

当前 Coding Loop 在 `beforeTerminal` 阶段已经能够调用 Goal verifier，并且在子代理结算或可恢复错误时使用 `scheduleGoalRecovery`。但普通模型响应结束时，目标模式没有一个统一的、可恢复的目标实例来承载原始 Prompt、验收条件和监督决策，因此会把阶段性完成误判为 Session 完成。

本变更需要同时满足 Goal mode、执行恢复、需求编排、子代理结算和 ChatSurface 状态投影的约束。现有 execution journal 已经具备按 Session/Execution 追加和回放事实的能力，适合作为 GoalRun 的 durable source of truth；不再引入第二套独立的 JSON/SQLite/Postgres 状态存储。

## Goals / Non-Goals

**Goals:**

- 为每个 Goal mode Prompt 建立一个可回放的 GoalRun 身份。
- 在终态边界统一判断 `continue`、`recover`、`completed`、`blocked`、`cancelled` 和 `needs_attention`。
- 冻结原始用户目标和验收条件来源，使用真实执行事实收集证据。
- 复用现有 `continueStart`、`scheduleGoalRecovery`、orchestration executor 和 Goal verifier。
- 让 UI 能区分阶段完成与目标完成，并保持一个任务计时周期。

**Non-Goals:**

- 不改变 Permission、Question、Host、Sandbox 或操作系统安全边界。
- 不允许监督器直接执行工具、Shell、Git 或业务动作。
- 不把模型自述、Planner 输出或 UI 状态当作最终验收证据。
- 不实现跨进程集群调度；继续保持当前进程本地 Session drain 约束。
- 不新增公开 Goal HTTP endpoint；现有显式 Goal API 继续保持兼容。

## Decisions

### 1. GoalRun 使用 execution journal 事实回放

GoalRun 不新增独立持久化适配器，而是通过新的 `goal.*` journal facts 记录不可推导的新事实：GoalRun admission、criteria freeze、evidence record、supervisor decision 和 continuation admission。Runtime 启动或恢复时按 Session/Execution 回放这些事实形成当前 GoalRun projection。

这样可以复用现有 file、SQLite、Postgres 的 execution journal 事务/幂等能力，避免 GoalRun store 与 execution store 之间出现双写不一致。代价是 projection 必须严格校验事件顺序和数据边界；对于需要 UI 展示的状态，继续通过 Runtime event 投影，不把整个聚合状态重复写进每条 journal fact。

### 2. Supervisor 是确定性裁决器，模型不是终态来源

Supervisor 接收结构化 observation：原始目标、冻结 criteria、GoalVerifier 结果、编排状态、子 Session 结算、工具/测试证据、取消状态和无进展指纹。它按固定优先级返回 `GoalDecision`：取消/不可恢复失败优先，其次是待完成工作和不完整验收，最后才允许带 evidence 的 `completed`。

保留可插拔 `NexumGoalVerifier` 作为业务验收边界；Planner 或模型可以生成候选 criteria 和摘要，但必须记录来源并经过结构化校验，不能直接生成 completion evidence。

### 3. Terminal gate 只有一个完成出口

Core `beforeTerminal` 负责调用 Supervisor。`continue` 和 `recover` 进入现有 recovery waiting/continuation admission；`completed` 才继续发布 Session completed 事件。Application 的 `withSubagentDrain`、orchestration settlement 和 child wakeup 不再各自推断父任务完成，而是向 Supervisor 提供 observation，避免多个完成出口互相竞态。

### 4. Continuation 复用 GoalRun 与原始 Prompt 身份

自动续跑使用原来的 Session、Prompt/GoalRun identity 和 execution context；runtime continuation message 只作为临时上下文，不创建新的用户 Prompt。通过现有 `continuationAdmissions` 和 execution claim 防止重复唤醒；所有 recovery admission 都写入同一 GoalRun 的 journal facts。

### 5. 无进展使用持久化指纹和安全终态

Supervisor 对 criteria 状态、证据 ID、子任务状态和工作区事实计算稳定 fingerprint。连续决策没有产生新事实时递增 `noProgressCount`；达到配置上限后进入 `needs_attention`，停止自动空转并保留可恢复的 GoalRun。该状态不是成功或取消，UI 必须显示原因和下一步操作。

## Risks / Trade-offs

- [缺少可靠验收器] → 允许记录推断 criteria，但禁止伪造 `completed`；进入 `needs_attention` 或继续要求可验证执行。
- [重复事件或重启导致重复续跑] → journalID 幂等、GoalRun key 绑定 Prompt/Session、沿用现有 continuation admission 和 execution claim。
- [监督器等待时间增加] → 只在模型声明终态或恢复边界执行 bounded verification，不在每个 token/工具 chunk 上重复验收。
- [旧客户端无法理解新状态] → 继续提供现有 run/session terminal 事件，新增状态通过兼容的 runtime recovery data 和本地文案投影。
- [自动续跑消耗过多资源] → 复用现有最大恢复次数，并增加可持久化 no-progress guard；取消始终优先。

## Migration Plan

1. 先追加 journal fact 类型和向后兼容的 GoalRun replay；旧 journal 没有 `goal.*` facts 时按普通 Session 读取。
2. 在 Goal mode admission 开始记录 GoalRun，普通模式完全不创建监督状态。
3. 接入 terminal gate，默认只对 Goal mode 生效；已有显式 Goal verification 行为保持兼容。
4. 更新 ChatSurface 投影和文案，验证重连、刷新和恢复后仍显示同一个任务状态。
5. 若运行中发现问题，可通过关闭 Goal mode 回到普通执行；旧 Session 不需要数据迁移。

## Open Questions

无。无进展阈值沿用现有 recovery 配置的上限，并在实现任务中用测试固定其边界。

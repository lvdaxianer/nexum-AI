# Spec Delta

## Purpose

为 Nexum 提供可持久化的多 Agent 任务协作能力，使不同角色的 Agent 能按照依赖图并行或顺序执行，并通过事件和 Inbox 可靠交换结果。

## ADDED Requirements

### Requirement: Tasks SHALL express role, capabilities and dependencies

每个协作 Task SHALL 记录角色、能力要求、依赖 Task、状态和输出 Artifact；Task 只有在所有依赖完成后才可进入 ready。

#### Scenario: Dependent task waits for upstream
- **WHEN** Task B 依赖未完成的 Task A
- **THEN** B 保持 pending/waiting，不得被调度执行

#### Scenario: All dependencies complete
- **WHEN** A 的所有上游 Task 已成功完成并产生有效 Artifact
- **THEN** Coordinator 将 A 提升为 ready，并允许创建 Dispatch

### Requirement: Coordinator SHALL settle dispatches transactionally

Coordinator SHALL 以幂等方式结算 Dispatch、保存结果和 Artifact、推进下游 Task；过期或重复的完成报告不得覆盖已结算结果。

#### Scenario: Successful dispatch promotes downstream
- **WHEN** Dispatch A 报告完成且验证通过
- **THEN** A 的结果和 Artifact 先持久化，再推进依赖 A 的 Task

#### Scenario: Stale completion report
- **WHEN** 已失败或已完成的 Dispatch 再次报告成功
- **THEN** Runtime 拒绝覆盖终态，并保留原始结算事实

### Requirement: Agent selection SHALL use hard constraints before scoring

Selector SHALL 先过滤角色、能力、认证、权限、健康状态和策略不允许的候选，再按可解释评分选择 Agent；模型提出的候选不得绕过 Runtime 校验。

#### Scenario: Two coding agents are eligible
- **WHEN** Codex 和 Claude 都满足 coder 能力要求
- **THEN** Selector 根据角色匹配、历史成功率、延迟、成本和偏好选择一个，并记录选择原因

#### Scenario: Model proposes an unavailable agent
- **WHEN** Router 模型选择了未注册或无权限的 Agent
- **THEN** Runtime 拒绝该选择，并按明确的 fallback policy 重新选择或返回错误

### Requirement: Agent messages SHALL use a durable inbox

Agent 间的 ask、reply、dependency-ready 和控制消息 SHALL 进入接收方的持久化 Inbox，具有消息 ID、顺序、幂等键、ack 和可恢复状态。

#### Scenario: Busy consumer receives a message
- **WHEN** B 正在执行当前 step 时收到 A 的完成事件
- **THEN** 消息留在 B 的 Inbox，B 在安全边界消费，不打断当前原子 step

#### Scenario: Consumer restarts before acknowledgement
- **WHEN** B 在 ack 前重启
- **THEN** 消息保持未消费状态，B 恢复后可重新读取且不会重复产生副作用

### Requirement: Parent sessions SHALL receive safe child settlement summaries

子 Agent 进入终态时，Runtime SHALL 向父 Session 持久化安全摘要和结果引用；摘要 SHALL 标识 child、task、dispatch 和状态，但不得嵌入敏感原始输出。

#### Scenario: Child completes while parent is running
- **WHEN** child 完成且 parent 正在执行 step
- **THEN** Runtime 先保存 parent Inbox 通知，parent 到达安全边界后最多启动一次 continuation

#### Scenario: Child fails
- **WHEN** child 失败
- **THEN** parent 收到带稳定错误分类的结果摘要，并由 DAG policy 决定继续、重试或阻塞

### Requirement: Coordination SHALL distinguish single, race and ensemble policies

Task SHALL 显式声明 `single`、`race` 或 `ensemble` 协作策略；默认使用 single，不得因为存在多个候选 Agent 而自动启动多个执行。

#### Scenario: Default task selection
- **WHEN** task 未声明并行策略
- **THEN** Runtime 只启动一个得分最高且满足约束的 Agent

#### Scenario: Race task
- **WHEN** task 明确声明 race 并提供候选 Agent
- **THEN** Runtime 为每个候选创建独立 Dispatch 和 Provider Session，并以策略结算结果

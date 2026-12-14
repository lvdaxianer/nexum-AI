# Spec Delta

## MODIFIED Requirements

### Requirement: Task timing SHALL expose safe terminal summaries

服务端 SHALL 在任务状态和终态事件中提供开始时间、终态时间、耗时和任务状态；这些字段不得包含凭据、完整 Prompt、内部锁或原始异常详情。已进入 `completed`、`failed` 或 `cancelled` 的 Session SHALL 不得把旧执行记录投影为活动中的 `running` 或 `waiting` 任务。

#### Scenario: Complete a task

- **WHEN** 任务进入完成、失败或取消终态
- **THEN** 服务端返回稳定的终态状态和最终耗时
- **AND** 重复接收同一任务的终态事件不会改变已结算耗时

#### Scenario: Read legacy task state

- **WHEN** 客户端读取没有任务计时字段的旧状态
- **THEN** 客户端仍能显示原有任务状态
- **AND** 缺失耗时字段不会阻塞聊天或恢复流程

#### Scenario: Read a terminal Session with an old waiting execution

- **WHEN** Session 已进入 `completed`、`failed` 或 `cancelled`，但持久化执行记录仍为 `recovery_waiting`
- **THEN** Session 状态快照不得把该记录作为当前活动 waiting 任务返回
- **AND** 页面不得继续增长该 Session 的活动任务计时

# task-duration Specification

## Purpose
为每次用户提交的长任务提供从服务端受理到最终终态的统一端到端耗时，使目标模式下的用户能够持续了解任务进度，并在完成、失败或取消后获得可恢复、可核对的最终耗时。

## Requirements

### Requirement: Each accepted Prompt SHALL have one end-to-end task timer

系统 SHALL 为每次被服务端受理的用户 Prompt 建立一个独立任务计时器，起点为服务端确认受理的时间，终点为该任务进入完成、失败或取消终态的时间。

#### Scenario: Start timing after Prompt admission

- **WHEN** 服务端受理一个新的 Prompt
- **THEN** 系统创建一个任务计时状态并记录服务端开始时间
- **AND** 发送失败且未被受理的 Prompt 不创建正式任务计时

#### Scenario: A new Prompt starts a new task

- **WHEN** 同一 Session 的上一任务已经进入终态后用户再次发送 Prompt
- **THEN** 系统创建新的任务计时状态
- **AND** 上一任务的最终耗时不被覆盖

### Requirement: Goal-mode task duration SHALL include the complete waiting interval

目标模式任务 SHALL 将模型调用、工具调用、子代理、重试、权限确认和用户问题等待时间全部计入同一任务耗时；内部步骤变化不得重置任务计时。

#### Scenario: Long goal-mode work keeps one timer

- **WHEN** 目标模式任务连续执行多个模型、工具或子代理步骤
- **THEN** 这些步骤共享同一个任务开始时间
- **AND** UI 显示的耗时持续增长而不归零

#### Scenario: Waiting time remains included

- **WHEN** 任务等待权限、用户问题、工具或子代理结果
- **THEN** 任务耗时继续累加等待期间的时间

### Requirement: Task timing SHALL survive reconnect and process recovery

系统 SHALL 持久化任务计时所需的安全时间信息，并在页面刷新、事件流重连或运行恢复后继续使用原任务开始时间；恢复重试不得创建新的用户任务计时。

#### Scenario: Refresh an active task

- **WHEN** 用户刷新页面时任务仍在运行
- **THEN** 页面从服务端恢复任务开始时间和当前状态
- **AND** 计时从原开始时间继续而不是从刷新时间重新开始

#### Scenario: Recover after process restart

- **WHEN** Runtime 从持久化执行记录恢复一个未完成任务
- **THEN** 恢复后的任务继续使用原任务开始时间
- **AND** 任务最终结算只产生一个最终耗时

### Requirement: Task timing SHALL expose safe terminal summaries

服务端 SHALL 在任务状态和终态事件中提供开始时间、终态时间、耗时和任务状态；这些字段不得包含凭据、完整 Prompt、内部锁或原始异常详情。已进入 `completed`、`failed` 或 `cancelled` 的 Session SHALL 不得把旧执行记录投影为活动中的 `running` 或 `waiting` 任务。ChatSurface SHALL freeze the task elapsed time when execution reaches completed, failed, cancelled, timeout, or a recovery outcome that cannot be automatically continued.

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

#### Scenario: Failed run cannot continue

- **WHEN** a run settles as failed with no continuation available
- **THEN** the task timer displays the final elapsed duration
- **AND** the timer does not continue ticking while the Session is idle

#### Scenario: Recoverable waiting remains dynamic

- **WHEN** a run is waiting for a child or recoverable recovery event and continuation is available
- **THEN** the task timer may remain in waiting or recovery state
- **AND** it freezes when a terminal success, failure, cancellation, or non-continuable outcome arrives

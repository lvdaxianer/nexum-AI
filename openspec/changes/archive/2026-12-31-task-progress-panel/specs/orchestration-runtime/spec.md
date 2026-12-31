# Spec Delta

## ADDED Requirements

### Requirement: Runtime SHALL project task-level orchestration progress

Runtime SHALL 将已接受编排计划中的任务、依赖、委派状态和恢复结果聚合为稳定的任务级公开投影；该投影 SHALL 与现有编排执行持久化状态使用同一计划身份。

#### Scenario: Plan has parallel delegations

- **WHEN** 一个计划包含多个可并行委派且其中只有部分委派已经开始
- **THEN** 任务投影分别反映 queued 和 running 状态
- **AND** 聚合计数不会把尚未开始的任务计入完成或运行中

#### Scenario: Parent run settles while children remain active

- **WHEN** 父 Session 的 Run 已结算但编排子任务仍未完成
- **THEN** 任务投影继续保留未完成任务和当前编排状态
- **AND** 不把计划误报为 completed

### Requirement: Runtime SHALL publish task progress changes on the parent Session stream

Runtime SHALL 在任务状态或当前活动发生可见变化时向父 Session 的事件流发布带稳定计划 ID、任务 ID、执行关联和序号的结构化进度事件；编排 Journal 仍保留用于审计的生命周期事实。

#### Scenario: Task starts execution

- **WHEN** 一个满足依赖的任务开始委派或执行
- **THEN** 父 Session 事件流发布该任务的 running 进度
- **AND** 事件包含任务 ID 与当前执行关联，不要求客户端订阅子 Session 才能更新列表

#### Scenario: Task reaches a terminal state

- **WHEN** 任务完成、失败、阻塞或取消
- **THEN** 父 Session 事件流发布对应终态和安全摘要
- **AND** 同一个任务的重复终态不会使聚合计数重复增加

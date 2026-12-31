# Spec Delta

## ADDED Requirements

### Requirement: ChatSurface SHALL render a collapsed task progress entry

当 Session 状态提供任务进度时，ChatSurface SHALL 在不遮挡主要聊天内容的位置渲染一个默认收起的任务 Icon，并显示完成数与任务总数；没有任务进度时不得渲染空入口。

#### Scenario: Running Session shows the entry

- **WHEN** Session 存在至少一个未完成的编排任务
- **THEN** ChatSurface 显示任务进度 Icon
- **AND** Icon 显示当前完成数量与任务总数
- **AND** 初次加载时面板保持收起

#### Scenario: Completed plan keeps progress accessible

- **WHEN** 编排计划已经完成且用户仍在查看该 Session
- **THEN** ChatSurface 保留任务 Icon
- **AND** Icon 显示完整完成计数，用户可以展开查看历史任务

### Requirement: ChatSurface SHALL update the task panel from snapshots and ordered events

ChatSurface SHALL 先使用 Session 状态快照建立任务面板，再按事件序号应用任务进度更新；事件流断开、Session 切换或游标恢复时 SHALL 忽略旧 Session 的更新。

#### Scenario: Apply a live task update

- **WHEN** 当前 Session 收到一个更新任务状态或活动的有效事件
- **THEN** ChatSurface 更新对应任务和聚合计数
- **AND** 不清空或重排聊天历史

#### Scenario: Switch Sessions while updates are queued

- **WHEN** 宿主切换到另一个 Session，同时旧 Session 的任务更新尚未应用
- **THEN** ChatSurface 丢弃旧 Session 的排队更新
- **AND** 只显示新 Session 的快照与后续事件

### Requirement: ChatSurface SHALL protect terminal task state

ChatSurface SHALL 将任务终态视为权威状态；完成、失败、阻塞或取消之后到达的普通活动事件不得把任务重新显示为运行中，重复事件不得产生重复计数或重复列表项。

#### Scenario: Ignore late activity

- **WHEN** 任务已显示 completed 或 failed 后收到该任务的 running 活动事件
- **THEN** 任务仍显示原终态
- **AND** 面板不显示过期活动作为当前活动

#### Scenario: Reconnect during execution

- **WHEN** 页面在任务执行中断线并根据快照恢复
- **THEN** 面板恢复服务端快照中的任务状态和当前活动
- **AND** 不创建第二份任务或重复完成标记

### Requirement: Task progress controls SHALL be informational only

任务面板 SHALL 只提供展开、收起和查看详情的交互；不得提供手动勾选、编辑、删除、暂停或恢复单个编排任务的操作。

#### Scenario: User inspects a task

- **WHEN** 用户点击任务 Icon 或任务行
- **THEN** 页面展示对应的状态、依赖和活动信息
- **AND** 用户不能通过面板直接改变 Runtime 任务状态

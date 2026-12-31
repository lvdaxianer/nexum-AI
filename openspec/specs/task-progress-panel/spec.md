# task-progress-panel Specification

## Purpose
为 Session 提供可恢复、可订阅的编排任务进度视图，让用户能够在不阅读执行细节的情况下看到整体进度、当前任务和异常状态。

## Requirements

### Requirement: Session SHALL expose a task progress snapshot

Session 任务进度快照 SHALL 包含计划身份、计划状态、聚合计数和任务列表；每个任务 SHALL 至少包含稳定 ID、标题、状态、依赖、更新时间，并可包含当前活动、开始时间、完成时间和安全错误摘要。

#### Scenario: Load a running orchestration snapshot

- **WHEN** 客户端读取一个存在编排计划的 Session 状态
- **THEN** 响应包含该计划的任务列表和 `completed`、`running`、`queued`、`blocked`、`failed` 计数
- **AND** 当前执行任务的 `status` 为 `running`，并包含可读的当前活动摘要（如果存在）

#### Scenario: Load a Session without an orchestration plan

- **WHEN** 客户端读取没有编排计划的普通 Session 状态
- **THEN** 响应不创建虚假的任务列表
- **AND** 现有聊天状态和运行状态保持不变

### Requirement: Task status SHALL be derived from authoritative runtime state

任务状态 SHALL 由 Runtime 的编排、委派、运行阶段和恢复状态聚合产生；客户端不得通过解析模型文本、工具输出或任务标题推断完成状态。

#### Scenario: Delegation completes

- **WHEN** 一个任务关联的委派已经产生可接受的完成结果
- **THEN** 该任务状态变为 `completed`
- **AND** 聚合完成计数只增加一次，即使相同完成事实被重放

#### Scenario: Task is blocked or failed

- **WHEN** 任务因依赖、恢复失败或执行失败无法继续
- **THEN** 该任务状态变为 `blocked` 或 `failed`
- **AND** 快照保留安全的失败摘要，不暴露原始异常、凭据或完整工具输入

### Requirement: Task progress updates SHALL be ordered and recoverable

任务进度更新 SHALL 使用 Session 事件游标与稳定事件 ID；客户端 SHALL 能够去重、从已知序号继续订阅，并在游标过期时通过最新快照重建状态。

#### Scenario: Receive duplicate progress events

- **WHEN** 客户端收到同一任务进度事件的重复投递
- **THEN** 客户端只应用一次状态变化
- **AND** 完成计数、当前任务和更新时间不发生重复推进

#### Scenario: Recover after an expired event cursor

- **WHEN** SSE 订阅返回游标过期
- **THEN** 客户端加载权威 Session 状态快照
- **AND** 客户端从快照的最新序号之后重新订阅，不重新提交 Prompt 或创建任务

### Requirement: Task progress SHALL expose runtime activity without claiming completion

当前任务的活动摘要 SHALL 用于说明 Runtime 正在执行的阶段或等待原因；活动事件不得把 `completed`、`failed` 或 `cancelled` 任务重新变成 `running`。

#### Scenario: Activity moves between phases

- **WHEN** 当前任务从模型阶段转为工具调用或等待子任务
- **THEN** 快照或增量事件更新该任务的活动摘要
- **AND** 任务仍保持 `running`，直到权威终态到达

#### Scenario: Late activity arrives after terminal state

- **WHEN** 任务终态已经落盘后收到迟到的活动事件
- **THEN** 客户端保持原终态
- **AND** 不重新显示该任务正在执行

### Requirement: Task progress panel SHALL be read-only and collapsed by default

ChatSurface SHALL 提供一个默认收起的任务进度入口；展开后显示整体计数、任务状态图标、当前任务和活动摘要，但不得提供手动勾选、修改、删除或推进任务的操作。

#### Scenario: Open the collapsed panel

- **WHEN** 当前 Session 存在任务进度且用户激活任务 Icon
- **THEN** 页面展开任务进度面板
- **AND** 面板显示完成数量与任务列表

#### Scenario: View an active task

- **WHEN** 任务列表中存在 `running` 任务
- **THEN** 当前任务以进行中样式高亮
- **AND** 面板显示最新可用的活动摘要

#### Scenario: No task progress is available

- **WHEN** 当前 Session 没有编排任务
- **THEN** 任务进度入口不抢占聊天内容
- **AND** 页面不渲染空的任务看板

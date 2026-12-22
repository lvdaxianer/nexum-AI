# Spec Delta

## Purpose

为内部 Todo 和未来外部 Issue Provider 提供统一的任务、Mission 与执行尝试模型，使任务状态、执行资源和外部引用可以独立演进并在失败后恢复。

## ADDED Requirements

### Requirement: Work items SHALL have provider-neutral identity

每个 WorkItem SHALL 具有稳定 ID、kind、标题、描述、状态和时间戳；外部 Issue 信息 SHALL 通过可选 provider reference 表达，而不是写入 provider-specific 核心字段。

#### Scenario: Create a Todo work item
- **WHEN** 调用方创建 kind 为 `todo` 的 WorkItem
- **THEN** 系统返回稳定 WorkItem ID、`backlog` 状态和可选的 provider-neutral metadata

#### Scenario: Link an external issue
- **WHEN** WorkItem 关联 GitHub、Linear 或其他外部 Issue
- **THEN** 系统保存 provider、repository、external ID 和 URL，并保持核心生命周期协议不变

### Requirement: Missions SHALL separate planning from execution

一个 WorkItem SHALL 可以包含一个或多个 Mission；每个 Mission SHALL 具有独立 objective、状态和 ExecutionAttempt 引用。

#### Scenario: Retry a failed mission
- **WHEN** Mission 的一次 ExecutionAttempt 失败
- **THEN** 系统保留原 attempt 结果并创建或激活新的 attempt，而不复制 WorkItem 或覆盖历史结果

### Requirement: Work item transitions SHALL be validated

系统 SHALL 只允许符合生命周期的状态转换，并对无效转换返回稳定错误；状态转换 SHALL 产生可关联的事件。

#### Scenario: Start a ready Todo
- **WHEN** `ready` Todo 被分配给 Mission 并启动
- **THEN** WorkItem 进入 `in_progress`，Mission 和 attempt 进入对应的 active 状态，并发布关联事件

#### Scenario: Reject an invalid transition
- **WHEN** 已 `completed` 的 WorkItem 被直接改回 `in_progress`
- **THEN** 系统拒绝请求并保持原终态，不创建新的执行资源

### Requirement: Work item completion SHALL not imply integration

WorkItem 或 Mission 完成 SHALL 表示 Agent 已完成执行并提交结果，但 MUST NOT 自动表示代码已经集成或 workspace 已删除。

#### Scenario: Completed Todo awaits integration
- **WHEN** Todo 的 Agent 任务完成且结果可审查
- **THEN** WorkItem/Mission 进入 review 或 completed 状态，关联 workspace 仍保持可用，直到显式 integration 或 cleanup

### Requirement: Work item events SHALL expose safe lifecycle summaries

系统 SHALL 发布 WorkItem、Mission 和 ExecutionAttempt 的创建、启动、阻塞、完成、失败、取消和恢复事件；事件不得携带 child transcript、凭据、原始异常或完整工具输出。

#### Scenario: Parent observes Todo completion
- **WHEN** Todo 的 attempt 完成
- **THEN** 调用方收到包含 workItemID、missionID、attemptID、workspaceID、状态和安全结果摘要的事件

#### Scenario: Restart recovers an active attempt
- **WHEN** Runtime 重启时存在 active attempt
- **THEN** 系统恢复原 attempt 及其关联 workspace，不创建重复的 WorkItem、Mission 或 Session

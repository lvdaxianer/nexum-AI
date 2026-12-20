# Spec Delta

## ADDED Requirements

### Requirement: Session SHALL manage a persistent Goal object separately from goal mode

Session SHALL 支持独立 Goal object；Goal object 的目标内容和生命周期 SHALL 不等同于现有 `goalMode` 权限策略开关。

#### Scenario: Create a goal without changing permission policy
- **WHEN** 调用方创建 Goal
- **THEN** Goal 保存 objective 和状态
- **AND** 现有 `goalMode` 值不会被隐式修改

### Requirement: Goal SHALL expose a resumable lifecycle

Goal SHALL 支持 created、active、paused、blocked、completed、failed 和 cancelled 状态，并 SHALL 允许安全的 pause、resume、replace 和 cancel 操作。

#### Scenario: Resume a paused goal
- **WHEN** 调用方恢复一个 paused Goal
- **THEN** Goal 进入 active 状态并关联新的 execution admission
- **AND** 不创建第二个并发 Goal

### Requirement: Goal completion SHALL support verification evidence

Goal SHALL 能够保存 success criteria 和验证结果；系统不得仅凭模型文本声明就把 Goal 标记为 completed。

#### Scenario: Verification fails
- **WHEN** Agent 声明完成但必需验证未通过
- **THEN** Goal 保持 active 或进入 blocked/failed
- **AND** 终态数据包含 caller-safe 验证失败摘要

### Requirement: Goal recovery SHALL preserve task identity

进程重启或 execution recovery 后，Goal SHALL 保留 goalID、原始 objective、历史进度和任务开始时间，并 SHALL 继续使用受限 recovery policy。

#### Scenario: Runtime restarts during an active goal
- **WHEN** Runtime 在 Goal 执行中重启
- **THEN** Goal 恢复为可继续状态并关联原任务事实
- **AND** 不创建重复 Goal 或重复用户任务

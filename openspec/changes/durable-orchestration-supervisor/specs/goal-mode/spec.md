# Spec Delta

## ADDED Requirements

### Requirement: Goal mode SHALL remain active until required orchestration work is verified

开启 goal mode 的 Session 在存在未完成的 required orchestration Task、活动 Dispatch 或可恢复事件时 SHALL 保持 active 或 waiting，不得因为一次模型回合返回 completed 而把目标标记为 completed。

#### Scenario: Goal mode parent turn ends before all thirty tasks

- **WHEN** goal mode Session 已派发 30 个复杂 Task 但当前回合只完成了第一批
- **THEN** Goal SHALL 保持 active 或 waiting_children
- **AND** Runtime SHALL 在后续子任务结算后唤醒并继续推进

### Requirement: Goal mode SHALL expose a non-terminal recovery state

Goal mode 遇到丢失回执、租约过期、父唤醒失败或取消未收敛时 SHALL 暴露 recovering、blocked 或 cancelling 等非成功状态，并保留可恢复 identity 和下一步动作。

#### Scenario: Child result is lost

- **WHEN** 子任务没有提供有效结算回执但仍可通过 Session 事实恢复
- **THEN** Goal SHALL 进入 recovering
- **AND** Runtime SHALL 自动检查或重试，而不是向用户报告目标已完成


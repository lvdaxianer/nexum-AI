# Spec Delta

## ADDED Requirements

### Requirement: Goal mode SHALL keep an accepted objective active until closure

当用户开启目标模式并提交一个目标后，Runtime SHALL 将原始目标作为持续执行约束；阶段性计划、部分子代理启动回执、等待中的工作或模型自称完成都不得单独结束本次目标。Runtime SHALL 继续推进可执行的剩余工作，直至目标满足可观察成功条件或进入不可恢复的失败/取消状态。

#### Scenario: Partial delegation does not complete the goal

- **WHEN** 目标要求多个阶段且仅部分子代理已启动或已完成
- **THEN** Session 保持可继续执行状态并推进剩余阶段
- **AND** 不得仅因为模型输出阶段总结而记录目标完成

#### Scenario: Waiting children resume the parent

- **WHEN** 子代理异步完成并持久化终态摘要
- **THEN** Runtime 在父 Session 的安全边界继续执行原目标
- **AND** 只有已处理全部可用结算且没有剩余可执行工作时才允许结束该回合
- **AND** 父本轮 execution 可以先结束，但子代理结算必须自动唤醒父 Session，不能要求用户重新提交

#### Scenario: Goal closes only after success or unrecoverable failure

- **WHEN** 原始目标的成功条件已满足或已确认无法继续
- **THEN** Runtime 分别记录 completed 或 failed/cancelled 终态
- **AND** 不得把未知、部分完成或等待状态伪装为 completed

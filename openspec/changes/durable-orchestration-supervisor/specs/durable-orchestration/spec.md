# Spec Delta

## Purpose

为长时间、多子任务的 Agent 工作提供一个独立于模型回合的持久化监督层，保证任务在并发、重启、丢失回执、重复消息和取消过程中仍能恢复、收敛并准确报告最终状态。

## ADDED Requirements

### Requirement: Run SHALL have an independent durable lifecycle

每次多子任务编排 SHALL 拥有独立 Run；Run 的状态不得由单个模型回合状态直接替代。Run SHALL 暴露 running、waiting_children、recovering、cancelling、completed、failed 和 cancelled 等状态。

#### Scenario: Parent model turn ends before children

- **WHEN** 父 Session 的当前模型回合结束且仍有未结算子任务
- **THEN** Run SHALL 进入 `waiting_children` 或 `recovering`
- **AND** Run SHALL NOT 进入 `completed`

### Requirement: Task completion SHALL use a durable barrier

Run 只有在所有必需 Task 都成功、没有活动 Dispatch、每个 Task 的验收证据通过且最终验证通过时 SHALL 进入 `completed`。模型文本声明不得单独满足完成屏障。

#### Scenario: One required task remains active

- **WHEN** 29 个必需 Task 已成功但第 30 个 Task 仍在运行、等待或恢复
- **THEN** Run SHALL 保持非终态
- **AND** 父 Session SHALL 不能发布目标已完成的终态通知

### Requirement: Dispatch attempts SHALL be fenced and idempotent

每次 Task 执行 SHALL 使用稳定的 `taskID`、唯一的 `dispatchID`、递增 `attempt` 和执行 epoch。结算只 SHALL 接受当前活动 Dispatch 的身份，重复结算 SHALL 幂等，旧 Dispatch SHALL 不能覆盖新尝试。

#### Scenario: Stale completion arrives after retry

- **WHEN** Dispatch A 超时后 Task 已创建 Dispatch B，随后收到 Dispatch A 的完成消息
- **THEN** Runtime SHALL 拒绝或记录该消息为 stale
- **AND** Task 状态 SHALL 保持由 Dispatch B 决定

### Requirement: Parent wake-up SHALL be durable

子任务状态变化需要父 Session 继续时，Runtime SHALL 在发布唤醒前持久化幂等的 `parent.resume_required` 事件。事件投递失败、父进程退出或客户端重连不得丢失该恢复机会。

#### Scenario: Child settles while parent is offline

- **WHEN** 子任务在父 Session 不在线时结算
- **THEN** Runtime SHALL 持久化未确认的父唤醒事件
- **AND** 父 Session 恢复后 SHALL 消费该事件并重新检查 Run Barrier

### Requirement: Runtime SHALL recover expired or lost Dispatch attempts

Runtime SHALL 为活动 Dispatch 维护有界租约或等价活动标记，并 SHALL 在超时、进程退出或状态未知时执行恢复检查。恢复 SHALL 选择继续观察、重试或记录不可恢复失败，不能让 Task 永久停留在 dispatched。

#### Scenario: Child exits without a settlement report

- **WHEN** 子进程已退出但没有有效结算消息
- **THEN** Runtime SHALL 根据子 Session 事实和证据进入 verifying、retryable 或 failed
- **AND** Run SHALL 收到可观察的恢复结果

### Requirement: Cancellation SHALL settle all active Dispatches

取消 Run SHALL 先记录 `cancel_requested`，向所有活动 Dispatch 传播取消并等待其状态收敛；只有所有活动 Dispatch 已 settled 后，Run 才能进入 `cancelled`。无法确认停止时 SHALL 保持 `cancelling` 并暴露恢复信息。

#### Scenario: One child cannot confirm stop

- **WHEN** 用户取消 Run 但一个子 Dispatch 没有确认停止
- **THEN** Run SHALL 保持 `cancelling`
- **AND** Runtime SHALL 不得伪造 `cancelled` 或 `completed`

### Requirement: Recovery SHALL preserve task identity and progress

Runtime 重启后 SHALL 从持久化 Run、Task 和 Dispatch 记录恢复已完成进度、未完成依赖、重试次数和唤醒事件。恢复不得重复创建已经被幂等键接受的 Task 或 Dispatch。

#### Scenario: Runtime restarts after eight children start

- **WHEN** Runtime 在第一批八个子任务运行期间重启
- **THEN** 恢复 SHALL 保留这八个 Task 的身份和状态
- **AND** SHALL 继续观察或按租约恢复它们，而不是创建另一批重复 Task

### Requirement: Complex orchestration SHALL require real deliverables

当 Run 包含 30 个或更多 Task 时，每个必需 Task SHALL 具有非空范围、交付物、验收标准和可关联的证据引用；仅返回固定文本的占位 Task SHALL 被 Runtime 拒绝。

#### Scenario: Thirty placeholder tasks are submitted

- **WHEN** 计划包含 30 个没有范围、交付物或验收标准的文本占位 Task
- **THEN** Runtime SHALL 返回稳定校验错误
- **AND** SHALL 不创建任何子 Session、Dispatch 或 workspace


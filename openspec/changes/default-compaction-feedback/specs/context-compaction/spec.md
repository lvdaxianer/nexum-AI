# Spec Delta

## Purpose

让长 Session 在模型调用前主动收敛上下文，降低旧历史导致的首字节延迟，并让压缩行为在默认开发运行时中可预测、可配置和可观察。

## ADDED Requirements

### Requirement: Development Runtime SHALL enable proactive compaction by default

内部演示 Runtime SHALL 在未提供阈值配置时启用主动上下文压缩，并使用 3000 作为默认估算阈值；显式配置 SHALL 能覆盖默认值，关闭配置 SHALL 保持可用。

#### Scenario: Default threshold enables compaction

- **WHEN** Runtime 启动且未提供上下文压缩阈值
- **THEN** Runtime SHALL 创建上下文压缩能力并使用 3000 作为阈值

#### Scenario: Explicit threshold overrides the default

- **WHEN** Runtime 启动且提供有效的正数阈值
- **THEN** Runtime SHALL 使用该阈值而不是 3000

#### Scenario: Explicit zero disables compaction

- **WHEN** Runtime 启动且显式配置阈值为 0
- **THEN** Runtime SHALL 不执行主动上下文压缩

### Requirement: Compaction SHALL happen before each model attempt

当可压缩上下文的估算值达到阈值时，Runtime SHALL 在模型调用前发布压缩开始和完成事件，持久化压缩后的历史，然后才发布模型尝试事件。

#### Scenario: Large history is compacted before the model call

- **WHEN** 新 Prompt 使可压缩上下文估算值达到阈值
- **THEN** Runtime SHALL 先发布 `context.compaction.started` 和 `context.compaction.completed`，再发布 `model.attempt`

#### Scenario: Small history skips compaction

- **WHEN** 可压缩上下文估算值低于阈值
- **THEN** Runtime SHALL 不发布压缩事件并直接进入模型尝试

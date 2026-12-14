# Spec Delta

## ADDED Requirements

### Requirement: ChatSurface SHALL show model waiting feedback immediately

ChatSurface SHALL 在模型开始等待后立即复用现有 thinking 状态和动画展示思考中反馈，不得要求用户等待首个周期性心跳。

#### Scenario: Model wait starts with the existing thinking animation

- **WHEN** Runtime 开始等待模型增量且尚未产生 reasoning 或 text
- **THEN** ChatSurface SHALL 立即显示现有 thinking 动画和思考文案

#### Scenario: Thinking feedback settles with the run

- **WHEN** 当前运行完成、失败或取消
- **THEN** ChatSurface SHALL 移除或结算该运行的 thinking 状态，不得留下持续动画

### Requirement: ChatSurface SHALL show compaction as active work

ChatSurface SHALL 将上下文压缩开始事件展示为可识别的运行中执行节点，并在压缩阶段将 Session 视为运行中。

#### Scenario: Compaction is visible while active

- **WHEN** Runtime 发布 `context.compaction.started`
- **THEN** ChatSurface SHALL 显示现有“上下文压缩”执行节点的进行中状态，并保持运行态反馈

#### Scenario: Compaction completes before model attempt

- **WHEN** Runtime 发布 `context.compaction.completed` 后发布 `model.attempt`
- **THEN** ChatSurface SHALL 保留已完成的压缩节点，并继续显示模型等待反馈

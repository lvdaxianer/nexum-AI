# Spec Delta

## ADDED Requirements

### Requirement: Thinking heartbeat SHALL settle before run terminal events

运行时 MUST 在发布 `run.completed`、`run.failed`、`run.cancelled` 或 `run.settled` 前停止 thinking heartbeat；停止操作 MUST 清理 interval、阻止新的 heartbeat，并等待已开始的 publish 完成。

#### Scenario: Heartbeat is stopped during normal completion
- **WHEN** 模型步骤结束并进入运行终态
- **THEN** 已开始的 thinking publish 完成后才发布终态事件
- **AND** 事件序列中不得出现 terminal 事件之后的 `assistant.thinking`

#### Scenario: Heartbeat publish fails while stopping
- **WHEN** in-flight thinking publish 失败且运行同时进入终态
- **THEN** stop 操作仍然完成且不产生未处理 Promise rejection
- **AND** 运行仍按原有逻辑发布终态

### Requirement: Heartbeat stop SHALL be idempotent and quiescent

同一个 heartbeat 的 stop 操作 MUST 可重复调用；第一次 stop 后不得创建新 heartbeat，且所有 interval 都必须被清理。

#### Scenario: Stop is called after an interval tick is queued
- **WHEN** heartbeat stop 与 interval tick 并发发生
- **THEN** stop 后不会再开始新的 thinking publish
- **AND** stop 返回前等待已经执行中的 publish

# Spec Delta

## ADDED Requirements

### Requirement: Run terminal events SHALL carry the complete safe error

`run.failed`、`session.failed`、`run.timeout`、`run.cancelled` 和 `run.settled` SHALL 携带一致的错误码和结构化错误类型；终态事件不得只提供无法区分根因的通用消息。

#### Scenario: Tool failure reaches the terminal event
- **WHEN** 工具执行因权限、进程退出或超时失败并导致运行终止
- **THEN** 终态包含对应 Tool 错误码、错误类型、可恢复性和链路标识

#### Scenario: Timeout remains distinct
- **WHEN** 运行达到整体截止时间
- **THEN** 终态仍为 `NEXUM_RUN_TIMEOUT` 和 `type=timeout`，不得被归类为 `NEXUM_INTERNAL_ERROR`

### Requirement: Retry and recovery events SHALL not overwrite the root failure

重试和恢复过程 SHALL 记录当前阶段错误；当恢复失败时，最终事件 SHALL 同时保留原始失败和恢复失败的安全摘要。

#### Scenario: Recovery fails after model network error
- **WHEN** 首次运行因模型网络错误失败且目标模式恢复再次失败
- **THEN** 最终终态同时包含原始模型网络错误和恢复阶段错误，并明确恢复已耗尽或失败

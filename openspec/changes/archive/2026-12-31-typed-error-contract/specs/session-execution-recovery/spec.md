# Spec Delta

## ADDED Requirements

### Requirement: Recovery attempts SHALL preserve failure lineage

自动恢复 SHALL 为每次尝试记录稳定的恢复阶段和错误类型；恢复失败不得覆盖触发恢复的原始错误，最终状态 SHALL 能区分 primary error、recovery error 和 recovery exhausted。

#### Scenario: Recovery starts after a recoverable failure
- **WHEN** 运行因可恢复的模型网络错误进入目标模式恢复
- **THEN** 恢复事件关联原 execution ID，并保留原始 `NEXUM_MODEL_NETWORK_ERROR`

#### Scenario: Recovery budget is exhausted
- **WHEN** 自动恢复达到最大尝试次数
- **THEN** Session 暴露稳定的恢复耗尽错误，保留最后一次恢复错误和最初失败错误，并等待显式用户操作

### Requirement: Recovery failures SHALL be caller-safe and actionable

恢复状态 SHALL 暴露错误码、错误类型、尝试次数、是否还能继续和安全 Trace ID，但 MUST NOT 暴露原始异常堆栈或内部执行锁信息。

#### Scenario: Recovery error is shown to the caller
- **WHEN** 目标模式恢复阶段在模型调用前发生内部异常
- **THEN** Caller 能看到 `NEXUM_INTERNAL_ERROR` 及其恢复阶段和 Trace ID，而不是只有“Coding Loop 执行失败”

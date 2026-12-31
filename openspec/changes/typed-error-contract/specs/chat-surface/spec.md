# Spec Delta

## ADDED Requirements

### Requirement: ChatSurface SHALL render typed failure feedback

ChatSurface SHALL 显示错误类型、稳定错误码或可读错误名称、阶段、是否可重试和 Trace ID；当错误具备安全诊断时，用户 SHALL 能查看诊断摘要，而不是只看到“运行失败”。

#### Scenario: Model network failure is rendered
- **WHEN** Session 收到 `NEXUM_MODEL_NETWORK_ERROR`
- **THEN** 页面显示模型网络错误和重试动作，并保留 Trace ID

#### Scenario: MCP authentication failure is rendered
- **WHEN** MCP 工具返回认证失败
- **THEN** 页面显示 MCP 认证错误和授权或更新凭据动作，不显示模型网络错误

### Requirement: Failure actions SHALL match error recoverability

ChatSurface SHALL 只为当前错误类型展示有效操作；不可自动恢复的错误不得显示自动续跑按钮，恢复失败 SHALL 提供重新提交指令或复制诊断信息的操作。

#### Scenario: Internal error after recovery
- **WHEN** 目标模式恢复失败并返回内部错误
- **THEN** 页面显示恢复失败状态、原始错误摘要和 Trace ID，并允许用户提交新指令

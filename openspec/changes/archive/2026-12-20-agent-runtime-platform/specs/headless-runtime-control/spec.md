# Spec Delta

## ADDED Requirements

### Requirement: Runtime control SHALL expose Prompt and Goal operations consistently

Headless Runtime SHALL 为 Prompt queue、steer、cancel、Goal pause、resume、replace 和 cancel 提供稳定的请求、响应、幂等和 caller-safe 错误语义。

#### Scenario: Duplicate control request
- **WHEN** 调用方重复提交同一 idempotency key 的 control request
- **THEN** Runtime 返回原操作结果
- **AND** 不重复交付 Prompt、启动 execution 或改变 Goal 终态

### Requirement: Runtime control SHALL preserve execution correlation

所有控制响应和事件 SHALL 在可用时关联 sessionID、promptID、goalID、runID、executionID、requestID 和 traceID。

#### Scenario: Client follows a steered prompt
- **WHEN** Prompt 被 steer 后继续执行
- **THEN** 控制响应和 terminal event 可通过同一 Prompt 和 execution identity 关联

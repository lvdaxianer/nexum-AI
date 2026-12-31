# Spec Delta

## ADDED Requirements

### Requirement: Model terminal failures SHALL preserve structured diagnostics

模型适配器在最终失败时 SHALL 返回统一错误码和错误类型，并将安全的 `phase`、`errorName`、HTTP 状态、请求大小或 Provider request ID 作为可选诊断字段传递到运行终态。

#### Scenario: Fetch failure after bounded retries
- **WHEN** 模型请求在没有可见增量时连续三次在 fetch 阶段失败
- **THEN** Runtime 发布 `NEXUM_MODEL_NETWORK_ERROR`，类型为 `network`，并保留 `phase=fetch` 和安全请求大小

#### Scenario: Authentication failure is not hidden
- **WHEN** Provider 返回 401 或 403
- **THEN** Runtime 发布认证错误类型，不得将其转换为网络错误或通用 Coding Loop 错误

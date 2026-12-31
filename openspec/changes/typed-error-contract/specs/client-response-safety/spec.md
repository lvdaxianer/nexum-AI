# Spec Delta

## ADDED Requirements

### Requirement: Client errors SHALL preserve structured classifications

当 HTTP 响应或事件包含结构化错误时，Client SHALL 同时保留 `errorCode`、`error.type`、`message`、`traceId`、可重试性和安全诊断字段，不得只生成通用 `NEXUM_HTTP_ERROR`。

#### Scenario: Structured model error response
- **WHEN** Server 返回模型网络错误的 JSON 响应
- **THEN** `NexumClientError` 暴露 `NEXUM_MODEL_NETWORK_ERROR`、`type=network` 和 Trace ID

#### Scenario: Malformed response remains typed
- **WHEN** 网关返回无法解析的错误页面
- **THEN** Client 使用 `NEXUM_HTTP_ERROR`、`type=protocol` 和截断安全摘要，不抛出无类型 JSON SyntaxError

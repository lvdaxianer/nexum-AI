# client-response-safety Specification

## Purpose

为 Nexum 客户端提供稳定、可诊断且不依赖网关响应格式的 HTTP 错误处理，使 JSON API 和事件流在收到 HTML、纯文本或畸形 JSON 时都能返回一致的客户端错误类型。

## Requirements

### Requirement: Client SHALL parse HTTP responses by media type

Nexum 客户端 MUST 先读取响应文本，再根据 Content-Type 判断是否解析 JSON；非 JSON 响应或畸形 JSON MUST 保留截断的原文诊断信息，但不得抛出 JSON `SyntaxError`。

#### Scenario: Gateway returns an HTML error page
- **WHEN** JSON API 或事件流请求收到 502/504 和 `text/html` 响应
- **THEN** 客户端抛出 `NexumClientError`
- **AND** 错误码为 `NEXUM_HTTP_ERROR`
- **AND** 错误消息明确表示 Nexum 网关返回 HTML 错误页及 HTTP 状态

#### Scenario: Gateway returns malformed JSON
- **WHEN** HTTP 错误响应声明 `application/json` 但响应文本不是合法 JSON
- **THEN** 客户端抛出 `NexumClientError`
- **AND** 不抛出 `SyntaxError`

### Requirement: Client SHALL preserve structured JSON error fields

当非 2xx 响应包含合法 Nexum 错误 JSON 时，客户端 MUST 保留响应中的 `errorCode`、`message`、`traceId` 和安全数据字段。

#### Scenario: Gateway returns a structured JSON error
- **WHEN** 请求收到包含 `errorCode` 和 `message` 的 JSON 错误响应
- **THEN** `NexumClientError` 的 `code` 和 `message` 与响应一致
- **AND** HTTP 状态和 `traceId` 保持可读取

### Requirement: Client errors SHALL preserve structured classifications

当 HTTP 响应或事件包含结构化错误时，Client SHALL 同时保留 `errorCode`、`error.type`、`message`、`traceId`、可重试性和安全诊断字段，不得只生成通用 `NEXUM_HTTP_ERROR`。

#### Scenario: Structured model error response
- **WHEN** Server 返回模型网络错误的 JSON 响应
- **THEN** `NexumClientError` 暴露 `NEXUM_MODEL_NETWORK_ERROR`、`type=network` 和 Trace ID

#### Scenario: Malformed response remains typed
- **WHEN** 网关返回无法解析的错误页面
- **THEN** Client 使用 `NEXUM_HTTP_ERROR`、`type=protocol` 和截断安全摘要，不抛出无类型 JSON SyntaxError

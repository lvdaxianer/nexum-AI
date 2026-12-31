# error-taxonomy Specification

## Purpose

为 Nexum 提供跨 Runtime、Protocol、Server 和 Client 的稳定错误分类，使每次失败都能被识别、关联、展示和处理，同时避免向调用方泄露凭据、完整输入或内部堆栈。

## Requirements

### Requirement: Every failure SHALL expose a typed error contract

每个对外可观察的失败 SHALL 包含稳定 `code`、有限集合中的 `type`、安全 `message`、`retryable` 和 `recoverable` 字段；未知异常 SHALL 被归类为 `NEXUM_INTERNAL_ERROR`，不得以无类型异常结束。

#### Scenario: Known model failure
- **WHEN** 模型请求在 fetch 阶段发生网络中断
- **THEN** 运行终态包含 `code=NEXUM_MODEL_NETWORK_ERROR`、`type=network`、重试属性和安全阶段信息

#### Scenario: Unknown failure
- **WHEN** Runtime 捕获未被专门识别的异常
- **THEN** 运行终态包含 `code=NEXUM_INTERNAL_ERROR` 和 `type=internal`，并保留可关联的安全指纹

### Requirement: Error classification SHALL be stable across boundaries

Core、Integration、Server、Protocol 和 Client SHALL 对同一失败保留相同的错误码和错误类型；转换边界不得把已分类错误降级为通用运行失败。

#### Scenario: Model error crosses the HTTP boundary
- **WHEN** 模型适配器产生一个可重试网络错误并由 Server 返回或发布事件
- **THEN** Client 读取到与 Runtime 相同的错误码和类型，而不是新的通用错误

### Requirement: Public diagnostics SHALL be safe and correlated

公共错误 SHALL 可携带 `traceId`、`requestId`、`runID`、`executionID`、`phase`、`fingerprint` 和有限诊断字段，但 MUST NOT 包含凭据、Cookie、Authorization、完整 Prompt、脚本正文、完整请求/响应体或原始堆栈。

#### Scenario: Network error diagnostics
- **WHEN** 模型请求因网络错误失败
- **THEN** 错误可包含 `errorName`、HTTP 状态、请求字节数或 Provider request ID，并排除 Authorization 和请求正文

### Requirement: Error recovery metadata SHALL be explicit

每个错误 SHALL 明确是否允许自动重试、是否允许目标模式恢复以及用户可采取的动作；不可恢复错误 SHALL 不被自动恢复流程重复提交。

#### Scenario: Authentication failure
- **WHEN** Provider 返回认证失败
- **THEN** 错误标记为不可自动重试和不可自动恢复，并建议用户更新模型凭据

### Requirement: Error codes SHALL remain backward compatible

新增结构化错误字段 SHALL 与现有 `failureCode` 并存；旧客户端只读取 `failureCode` 时仍能完成状态收口，新客户端可读取完整错误对象。

#### Scenario: Older client receives a typed failure
- **WHEN** Server 发布包含 `error` 和 `failureCode` 的终态事件
- **THEN** 旧客户端按 `failureCode` 显示失败，新客户端按 `error.type` 和 `error.code` 显示具体诊断

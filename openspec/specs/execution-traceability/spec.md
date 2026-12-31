# execution-traceability Specification

## Purpose
为每次 Agent 执行建立跨 HTTP、Session、run 和 Tool 的安全关联上下文，使调用方可以区分超时、取消、断开和传输失败，并能用稳定摘要重建生产故障而不泄露敏感内容。

## Requirements

### Requirement: Execution events SHALL preserve correlation context

每个由一次 Agent run 产生的 session、run 和 tool 事件 SHALL 保留 requestId、traceId、sessionId 以及可选 workflowId；同一请求链路中的这些字段不得被替换或串到另一 Session。

#### Scenario: Correlation IDs remain consistent
- **WHEN** 一个请求启动 run 并产生 session、run 和 tool 事件
- **THEN** 所有事件中的 requestId、traceId、sessionId 和 workflowId 与请求上下文一致

### Requirement: Run failures SHALL expose stable classifications

运行终态 SHALL 区分 timeout、cancelled、session disconnected 和 transport error，并分别映射为 `NEXUM_RUN_TIMEOUT`、`NEXUM_RUN_CANCELLED`、`NEXUM_SESSION_DISCONNECTED` 和 `NEXUM_TRANSPORT_ERROR`；公共错误不得暴露原始异常文本。

#### Scenario: Run timeout is classified
- **WHEN** run 超过配置的整体 timeoutMs
- **THEN** 运行进入 timeout 终态并返回 `NEXUM_RUN_TIMEOUT`

#### Scenario: Cancel is classified separately
- **WHEN** 用户在运行中取消 Session
- **THEN** 运行进入 cancelled 终态并返回 `NEXUM_RUN_CANCELLED`，而不是 timeout 或普通失败

### Requirement: Execution summaries SHALL be safe and deterministic

运行日志和终态事件 SHALL 记录 timeoutMs、elapsedMs、eventCount、reconnectCount、lastEventId、terminalState、failureCode 和 failureFingerprint 等安全摘要；相同失败输入和失败类别 SHALL 生成相同 fingerprint，摘要不得包含 token、cookie、Authorization、完整请求/响应体或脚本正文。

#### Scenario: Same failure has same fingerprint
- **WHEN** 两次执行产生相同的稳定失败类别和安全输入摘要
- **THEN** 两次 failureFingerprint 相同，且不包含 requestId 等易变标识

### Requirement: Runtime loop replacement SHALL update all execution controls

Runtime SHALL 让 prompt、cancel 和 codingLoop 使用同一个当前 loop 实例；替换当前 loop 后，后续 prompt 和 cancel MUST 不再调用旧 loop 闭包。

#### Scenario: Prompt and cancel use the replacement loop
- **WHEN** 运行时将当前 codingLoop 替换为新实例后调用 prompt 和 cancel
- **THEN** 两个操作都调用新实例，旧实例不再收到调用

### Requirement: Async capability failures SHALL preserve execution correlation

异步 Prompt 失败日志 MUST 使用请求携带的 `requestId`、`traceId`、Session ID 和 execution ID 关联同一次执行，并使用稳定的 `failureCode` 区分图片能力拒绝；日志内容 MUST 经过统一脱敏和长度限制。

#### Scenario: Async image rejection is logged once

- **WHEN** 已受理的 Prompt 在执行阶段因图片能力不足失败
- **THEN** 服务端记录一条带 `NEXUM_MULTIMODAL_UNSUPPORTED` 的 WARN 失败日志，且关联字段与该 Prompt 一致

#### Scenario: Diagnostic log excludes image bytes

- **WHEN** 失败日志包含异常或 Prompt 上下文摘要
- **THEN** 日志不包含图片 Base64、凭据、完整请求体或未受控的用户输入

### Requirement: Typed failures SHALL retain execution correlation

每个错误终态和恢复错误 SHALL 保留产生它的 `requestId`、`traceId`、`sessionID`、`runID` 和 `executionID`；错误指纹 MUST 只依赖稳定错误分类和安全摘要，不得包含凭据或易变请求标识。

#### Scenario: Model failure is traceable
- **WHEN** 模型网络错误经过重试后进入终态
- **THEN** `run.failed`、`session.failed` 和 `run.settled` 中的错误具有相同的执行关联字段和稳定指纹

### Requirement: Error diagnostics SHALL be redacted and bounded

运行日志、事件和公共响应中的错误诊断 SHALL 经过统一脱敏和长度限制；完整 Prompt、Cookie、Authorization、Token、脚本正文和完整请求/响应体 MUST NOT 被写入。

#### Scenario: Large model request fails
- **WHEN** 模型请求体较大并在网络层失败
- **THEN** 诊断只记录请求字节数和安全错误名称，不记录请求正文

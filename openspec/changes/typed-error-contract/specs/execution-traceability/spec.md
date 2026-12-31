# Spec Delta

## ADDED Requirements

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

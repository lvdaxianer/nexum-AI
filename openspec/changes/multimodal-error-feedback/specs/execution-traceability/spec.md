# Spec Delta

## ADDED Requirements

### Requirement: Async capability failures SHALL preserve execution correlation

异步 Prompt 失败日志 MUST 使用请求携带的 `requestId`、`traceId`、Session ID 和 execution ID 关联同一次执行，并使用稳定的 `failureCode` 区分图片能力拒绝；日志内容 MUST 经过统一脱敏和长度限制。

#### Scenario: Async image rejection is logged once

- **WHEN** 已受理的 Prompt 在执行阶段因图片能力不足失败
- **THEN** 服务端记录一条带 `NEXUM_MULTIMODAL_UNSUPPORTED` 的 WARN 失败日志，且关联字段与该 Prompt 一致

#### Scenario: Diagnostic log excludes image bytes

- **WHEN** 失败日志包含异常或 Prompt 上下文摘要
- **THEN** 日志不包含图片 Base64、凭据、完整请求体或未受控的用户输入

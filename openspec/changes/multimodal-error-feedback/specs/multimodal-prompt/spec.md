# Spec Delta

## ADDED Requirements

### Requirement: Image capability failures SHALL remain distinct from service failures

当 Prompt 携带合法图片但当前模型链路无法解析图片时，Server MUST 返回图片能力错误，而不是 `NEXUM_INTERNAL_ERROR`；该请求 MUST 不得写入部分可见消息或启动模型调用。

#### Scenario: Unsupported image is rejected before model execution

- **WHEN** 当前没有可用多模态模型，用户提交合法图片
- **THEN** Server 返回 HTTP 422 和 `NEXUM_MULTIMODAL_UNSUPPORTED`，Session 保持可重试状态，模型调用次数为零

#### Scenario: Generic internal failures remain internal failures

- **WHEN** 图片能力检查之外发生未预期的服务异常
- **THEN** Server 继续返回 `NEXUM_INTERNAL_ERROR`，不把未知异常伪装为多模态能力错误

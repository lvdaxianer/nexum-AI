# multimodal-error-feedback Specification

## Purpose
为图片 Prompt 的能力缺失提供稳定、可操作的用户提示和安全的服务端诊断关联，使用户知道如何修正配置，也使运维可以按请求和执行身份定位失败。

## Requirements

### Requirement: Image capability rejection SHALL be actionable

当图片 Prompt 没有可用的视觉模型时，服务端 MUST 返回稳定错误码 `NEXUM_MULTIMODAL_UNSUPPORTED`，并提示用户配置或切换支持图片输入的多模态模型；不得将该能力错误提示为通用服务不可用。

#### Scenario: No multimodal model is configured

- **WHEN** 用户提交图片且当前 Session 没有可用的多模态模型
- **THEN** 服务端返回 HTTP 422、`NEXUM_MULTIMODAL_UNSUPPORTED`，以及说明配置多模态模型后重试的中文消息

#### Scenario: Selected model lacks image capability

- **WHEN** 用户提交图片且选中的模型不支持图片输入
- **THEN** 服务端返回相同稳定错误码和可操作的切换模型提示，且不调用模型、不保存部分 Prompt

### Requirement: Image capability failures SHALL be diagnosable

服务端 MUST 为图片能力拒绝记录预期失败级别的结构化日志，并包含 `requestId`、`traceId`、`sessionID`、`executionID` 和稳定失败分类；日志 MUST 不包含图片原文、Base64、凭据或完整请求体。

#### Scenario: Admission rejects an image

- **WHEN** 图片在 Prompt admission 阶段被判定为不支持
- **THEN** 服务端记录 WARN 日志，且日志中的失败分类为 `NEXUM_MULTIMODAL_UNSUPPORTED`

#### Scenario: Async run rejects an image

- **WHEN** Prompt 已受理后，异步 Coding Loop 判定图片能力不可用并失败
- **THEN** 服务端记录同一失败分类和请求关联字段的 WARN 日志，并保留安全的异常摘要

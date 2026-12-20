# Spec Delta

## Purpose

让一次 Prompt 能携带有序的混合附件，并在 Session 恢复、模型适配和 Provider 能力不足时保持明确、可重试且不泄露原始数据的行为。

## ADDED Requirements

### Requirement: Prompt SHALL accept an ordered mixed attachment batch

公开 Prompt 输入 MUST 保持 `text` 必填，并允许最多 15 个有序附件；附件总原始大小 MUST 不超过 20 MiB，未提供附件的旧请求 MUST 保持原有 JSON 和模型消息形状。

#### Scenario: Submit multiple images

- **WHEN** 客户端提交两张或更多合法图片
- **THEN** Server、Core 和 ModelPort 按提交顺序传递全部图片，不只保留第一张

#### Scenario: Submit mixed attachments

- **WHEN** 客户端提交图片、文本上下文和通用文件的混合批次
- **THEN** Server 保留批次顺序和每个附件的元数据，Core 将可用内容交给模型适配器处理

#### Scenario: Preserve legacy image input

- **WHEN** 旧客户端提交原有单图片字段
- **THEN** Server 将其视为一个附件处理，现有单图片调用和历史消息保持兼容

### Requirement: Prompt validation SHALL reject unsafe batches before execution

Server MUST 在启动 Coding Loop 或写入 canonical history 前校验数量、总大小、文件名、MIME 和编码；校验失败 MUST 返回稳定的 400 错误并且不得产生部分消息。

#### Scenario: Reject too many attachments

- **WHEN** 请求包含超过 15 个附件
- **THEN** Server 返回稳定的数量错误，不启动 Coding Loop，也不保存 Prompt

#### Scenario: Reject malformed attachment data

- **WHEN** 请求包含非法 Base64、空文件名、路径分隔符或超过 20 MiB 的总内容
- **THEN** Server 返回稳定的参数错误，不启动 Coding Loop，也不保存 Prompt

### Requirement: Model adapters SHALL report unsupported generic files explicitly

模型适配器 MUST 将图片附件 lowering 为其 Provider 支持的图片内容块；当 Provider 不能消费通用文件附件时 MUST 返回稳定的能力错误，不得静默丢弃文件或伪装成图片。

#### Scenario: Lower multiple images

- **WHEN** 支持视觉的 Provider 收到多个图片附件
- **THEN** 请求包含与输入顺序一致的多个图片内容块，且不包含本地路径

#### Scenario: Reject an unsupported generic file

- **WHEN** 当前 Provider 不支持请求中的通用二进制文件
- **THEN** Server 返回可识别的附件能力错误，且用户可保留原问题和附件后修正或重试

### Requirement: Attachment history SHALL be recoverable and redacted

canonical history MUST 保留用户消息中的附件顺序和安全摘要；公开历史 MUST 不返回 Base64、服务端路径或凭据，并 MUST 能按消息索引和附件索引按需读取允许展示的原始媒体。

#### Scenario: Load multiple attachment summaries

- **WHEN** 客户端读取包含多个附件的历史消息
- **THEN** 历史返回全部文件名、MIME、类型和状态摘要，不返回原始 Base64

#### Scenario: Continue after an attachment prompt

- **WHEN** Session 在多附件 Prompt 后继续运行或恢复
- **THEN** Core 使用同一批 canonical 附件上下文，不要求客户端再次上传

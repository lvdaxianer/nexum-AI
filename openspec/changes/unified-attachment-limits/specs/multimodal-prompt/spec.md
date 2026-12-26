# Spec Delta

## MODIFIED Requirements

### Requirement: Prompt SHALL accept an ordered mixed attachment batch

公开 Prompt 输入 MUST 允许最多 `maxAttachments` 个有序附件，默认 10 个；附件总原始大小 MUST 使用 Server 的有效 `maxBatchBytes`，单个附件 MUST 使用 `maxFileBytes`，单个 inline 图片仍受显式 `maxInlineImageBytes` 安全上限约束；未提供附件的旧请求 MUST 保持原有 JSON 和模型消息形状。

#### Scenario: Configured inline attachment is accepted

- **WHEN** a valid inline attachment is within the effective configured single-file and batch limits
- **THEN** Server accepts it without changing the existing Prompt message shape

#### Scenario: Submit multiple images

- **WHEN** 客户端提交两张或更多合法图片
- **THEN** Server、Core 和 ModelPort 按提交顺序传递全部图片

#### Scenario: Configured batch is rejected safely

- **WHEN** inline attachments exceed the effective batch limit
- **THEN** Server returns the existing stable validation error shape with the configured byte limit and traceId

#### Scenario: Submit mixed attachments

- **WHEN** 客户端提交图片、文本上下文和通用文件的混合批次
- **THEN** Server 保留批次顺序和每个附件的元数据，Core 将可用内容交给模型适配器处理

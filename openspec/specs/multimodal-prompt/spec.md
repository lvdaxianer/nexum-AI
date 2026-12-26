# multimodal-prompt Specification

## Purpose

让一次 Prompt 携带有序的混合附件，并在服务端、Core 和模型适配器之间保持明确的能力边界。

## Requirements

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

### Requirement: Prompt validation SHALL reject unsafe batches before execution

Server MUST 在启动 Coding Loop 或写入 canonical history 前校验数量、总大小、文件名、MIME 和编码；校验失败 MUST 返回稳定的 400 错误并且不得产生部分消息。

#### Scenario: Reject too many attachments

- **WHEN** 请求包含超过当前 `maxAttachments` 个附件
- **THEN** Server 返回稳定的数量错误，不启动 Coding Loop，也不保存 Prompt

#### Scenario: Reject malformed attachment data

- **WHEN** 请求包含非法 Base64、空文件名、路径分隔符或超过当前 `maxBatchBytes` 的总内容
- **THEN** Server 返回稳定的参数错误，不启动 Coding Loop，也不保存 Prompt

### Requirement: Model adapters SHALL report unsupported generic files explicitly

模型适配器 MUST 将图片附件 lowering 为 Provider 支持的图片内容块；当 Provider 不能消费通用文件附件时 MUST 返回稳定的能力错误，不得静默丢弃文件或伪装成图片。

#### Scenario: Lower multiple images

- **WHEN** 支持视觉的 Provider 收到多个图片附件
- **THEN** 请求包含与输入顺序一致的多个图片内容块

#### Scenario: Reject an unsupported generic file

- **WHEN** 当前 Provider 不支持请求中的通用二进制文件
- **THEN** Server 返回可识别的附件能力错误，且用户可保留原问题和附件后修正或重试

### Requirement: Prompt SHALL accept ready attachment resource references

公开 Prompt SHALL 允许携带已绑定当前 Session 的附件资源引用；资源引用 MUST 在进入 Coding Loop 前校验所有权、状态和来源，并 SHALL 与现有内联文本及图片附件保持有序语义。

#### Scenario: Submit a ready resource reference

- **WHEN** 客户端提交当前 Session 的 ready attachmentID
- **THEN** Server 接受引用并让 Runtime 使用该资源的解析内容或受控读取能力

#### Scenario: Reject a foreign resource reference

- **WHEN** 客户端提交其他 Session 或不存在的 attachmentID
- **THEN** Server 返回稳定的资源错误，不启动 Coding Loop，也不写入 canonical history

### Requirement: Runtime SHALL keep resource bytes out of ordinary Prompt history

Runtime SHALL persist resource metadata and safe summaries in ordinary history；原始上传字节、完整解压内容和未请求的分块 MUST NOT 被复制到普通消息历史或公开历史响应。

#### Scenario: Replay a resource-backed message

- **WHEN** 客户端重新加载包含附件资源的历史消息
- **THEN** 历史只返回资源名称、MIME、状态和安全摘要，模型可通过当前 Session 的受控资源能力继续读取

#### Scenario: Keep inline image compatibility

- **WHEN** 旧客户端提交合法的内联图片附件
- **THEN** Server、Core 和 Provider 继续按原有图片路径处理，不要求旧客户端先创建资源

### Requirement: Image capability failures SHALL remain distinct from service failures

当 Prompt 携带合法图片但当前模型链路无法解析图片时，Server MUST 返回图片能力错误，而不是 `NEXUM_INTERNAL_ERROR`；该请求 MUST 不得写入部分可见消息或启动模型调用。

#### Scenario: Unsupported image is rejected before model execution

- **WHEN** 当前没有可用多模态模型，用户提交合法图片
- **THEN** Server 返回 HTTP 422 和 `NEXUM_MULTIMODAL_UNSUPPORTED`，Session 保持可重试状态，模型调用次数为零

#### Scenario: Generic internal failures remain internal failures

- **WHEN** 图片能力检查之外发生未预期的服务异常
- **THEN** Server 继续返回 `NEXUM_INTERNAL_ERROR`，不把未知异常伪装为多模态能力错误

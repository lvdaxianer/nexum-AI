# Spec Delta

## Purpose

为聊天输入提供可恢复的多附件上下文，统一处理可提取文本、图片媒体和未知二进制文件，并在客户端与服务端之间保持数量、大小和错误边界一致。

## ADDED Requirements

### Requirement: Attachment selection SHALL accept arbitrary file types

附件选择 SHALL 不按文件扩展名或 MIME 白名单拒绝文件；缺失 MIME 时 MUST 使用稳定的通用二进制类型，并保留原始文件名供用户确认和历史摘要使用。

#### Scenario: Select a known document

- **WHEN** 用户选择 Markdown、纯文本、CSV、XLSX、PDF 或 DOCX 文件
- **THEN** 系统接受文件并为后续解析保留文件名和 MIME

#### Scenario: Select an unknown binary file

- **WHEN** 用户选择当前解析器未识别的二进制文件
- **THEN** 系统仍接受文件，保留文件名、MIME 和原始内容，不因扩展名未知而丢弃

### Requirement: Attachment batches SHALL be bounded

一次待发送附件批次 MUST 不超过 15 个，所有附件的原始字节总数 MUST 不超过 20 MiB；超限校验 MUST 在读取或 Base64 编码前完成。

#### Scenario: Reach the attachment count limit

- **WHEN** 用户已选择 15 个附件并再次选择文件
- **THEN** 新文件被拒绝，已有 15 个附件和 Prompt 文本保持不变，并显示可理解的数量错误

#### Scenario: Exceed the total size limit

- **WHEN** 新增附件会使批次原始字节总数超过 20 MiB
- **THEN** 新文件被拒绝，已有附件保持不变，并显示总大小错误

### Requirement: Attachment parsing SHALL preserve content semantics

可提取的文档 MUST 规范化为文本上下文，图片 MUST 保持为独立媒体，其他文件 MUST 保持为通用二进制附件；解析结果 MUST 保留文件名并可按原顺序组合。

#### Scenario: Parse mixed attachments

- **WHEN** 批次同时包含文本文件、图片和未知二进制文件
- **THEN** 文本文件产生文本上下文，图片产生媒体数据，未知文件产生通用二进制数据，三者顺序与用户选择顺序一致

#### Scenario: Reject a failed parser

- **WHEN** 已知文档损坏或无法提取正文
- **THEN** 该文件进入失败状态，系统不提交包含不完整上下文的 Prompt，并保留其他附件和当前问题

### Requirement: Attachment preparation SHALL be retryable

附件读取或编码失败 MUST 停止对应的忙碌状态，保留失败项和当前 Prompt，并允许移除失败项或重新执行该项；重试不得复用不完整结果。

#### Scenario: Retry a failed attachment

- **WHEN** 用户对失败附件执行重试
- **THEN** 系统重新读取该文件并在成功后只替换对应项，不改变批次中其他附件的顺序和状态

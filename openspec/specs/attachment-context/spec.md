# attachment-context Specification

## Purpose

在 ChatSurface 中统一解析、限制和恢复多附件上下文。

## Requirements

### Requirement: Attachment selection SHALL accept arbitrary file types

附件选择 SHALL 不按文件扩展名或 MIME 白名单拒绝文件；缺失 MIME 时 MUST 使用稳定的通用二进制类型，并保留原始文件名。

#### Scenario: Select a known document

- **WHEN** 用户选择 Markdown、纯文本、CSV、XLSX、PDF 或 DOCX 文件
- **THEN** 系统接受文件并为后续解析保留文件名和 MIME

#### Scenario: Select an unknown binary file

- **WHEN** 用户选择当前解析器未识别的二进制文件
- **THEN** 系统仍接受文件，保留文件名、MIME 和原始内容

### Requirement: Attachment batches SHALL be bounded

一次待发送附件批次 MUST 不超过 15 个，所有附件的原始字节总数 MUST 不超过 20 MiB；超限校验 MUST 在读取或 Base64 编码前完成。

#### Scenario: Reach the attachment count limit

- **WHEN** 用户已选择 15 个附件并再次选择文件
- **THEN** 新文件被拒绝，已有附件和 Prompt 文本保持不变，并显示数量错误

#### Scenario: Exceed the total size limit

- **WHEN** 新增附件会使批次原始字节总数超过 20 MiB
- **THEN** 新文件被拒绝，已有附件保持不变，并显示总大小错误

### Requirement: Attachment preparation SHALL be retryable

附件读取或编码失败 MUST 停止对应的忙碌状态，保留失败项和当前 Prompt，并允许移除失败项或重新执行该项。

#### Scenario: Retry a failed attachment

- **WHEN** 用户对失败附件执行重试
- **THEN** 系统重新读取该文件并在成功后只替换对应项，不改变其他附件的顺序和状态

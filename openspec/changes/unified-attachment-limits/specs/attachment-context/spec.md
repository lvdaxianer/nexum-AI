# Spec Delta

## MODIFIED Requirements

### Requirement: Attachment batches SHALL be bounded

一次待发送附件批次 MUST 不超过 10 个，批次原始字节总数 MUST 使用 attachment-limits capability 的有效值；单个图片内联附件仍 MUST 不超过返回的 inline image 安全上限。小型文本上下文 MUST 同时满足既有内联字节和 Token 预算。超过内联预算的文件 SHALL 进入附件资源上传流程，并由统一的可配置资源上限控制；分流 MUST 在读取全文或 Base64 编码前完成。

#### Scenario: Dynamic single-file error

- **WHEN** a selected file exceeds the configured single-file limit
- **THEN** ChatSurface rejects it before reading the file and displays the configured limit in the actionable error

#### Scenario: Reach the attachment count limit

- **WHEN** 用户已选择 10 个附件并再次选择文件
- **THEN** 新文件被拒绝，已有附件和 Prompt 文本保持不变，并显示数量错误

#### Scenario: Dynamic batch error

- **WHEN** adding a file would exceed the configured batch limit
- **THEN** ChatSurface rejects only the new addition, preserves accepted files and prompt text, and displays the configured total limit

#### Scenario: Exceed the total size limit

- **WHEN** 新增附件会使批次原始字节总数超过有效配置的批次上限
- **THEN** 新文件被拒绝，已有附件保持不变，并显示包含有效配置值的总大小错误

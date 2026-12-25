# Spec Delta

## MODIFIED Requirements

### Requirement: Attachment batches SHALL be bounded

一次待发送附件批次 MUST 不超过 10 个，附件原始字节总数 MUST 不超过 256 MiB；图片内联附件单文件 MUST 不超过 20 MiB；小型文本上下文 MUST 同时满足 64 KiB 原始字节上限和 8,000 Token 预算。超过内联预算的文件 SHALL 进入附件资源上传流程，资源单文件上限 SHALL 默认是 100 MiB；分流 MUST 在读取全文或 Base64 编码前完成。

#### Scenario: Reach the attachment count limit
- **WHEN** 用户已选择 10 个附件并再次选择文件
- **THEN** 新文件被拒绝，已有附件和 Prompt 文本保持不变，并显示数量错误

#### Scenario: Exceed the total size limit
- **WHEN** 新增附件会使批次原始字节总数超过 256 MiB
- **THEN** 新文件被拒绝，已有附件保持不变，并显示总大小错误

#### Scenario: Select a 100 MiB resource
- **WHEN** 用户选择大小不超过 100 MiB 且超过内联预算的 CSV、文档或压缩包
- **THEN** 文件进入附件资源分块上传流程，而不是被读取为完整正文或 Base64

#### Scenario: Select an oversized resource
- **WHEN** 用户选择超过 100 MiB 的非图片附件
- **THEN** 文件被拒绝并显示资源大小错误，已有附件和 Prompt 文本保持不变

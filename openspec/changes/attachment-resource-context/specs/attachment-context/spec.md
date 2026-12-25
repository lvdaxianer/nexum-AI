# Spec Delta

## MODIFIED Requirements

### Requirement: Attachment batches SHALL be bounded

一次 Prompt 内联附件批次 MUST 不超过 15 个，内联附件原始字节总数 MUST 不超过 20 MiB；小型文本上下文 MUST 同时满足原始字节上限和上下文 Token 预算。超过内联预算的文件 SHALL 进入附件资源上传流程，并由独立的可配置资源上限控制；分流 MUST 在读取全文或 Base64 编码前完成。

#### Scenario: Reach the attachment count limit

- **WHEN** 用户已选择 15 个内联附件并再次选择文件
- **THEN** 新文件被拒绝，已有附件和 Prompt 文本保持不变，并显示数量错误

#### Scenario: Exceed the total size limit

- **WHEN** 新增内联附件会使批次原始字节总数超过 20 MiB
- **THEN** 新文件被拒绝，已有附件保持不变，并显示总大小错误

#### Scenario: Keep a small text file inline

- **WHEN** 文本文件不超过 64 KiB 且估算上下文不超过 8,000 Token
- **THEN** ChatSurface 解析文件并将其作为当前 Prompt 的文本上下文发送

#### Scenario: Route a large file to a resource

- **WHEN** 文件超过内联字节上限或上下文预算
- **THEN** ChatSurface 创建附件资源上传，不将全文或 Base64 放入 Prompt

#### Scenario: Reject a resource that exceeds configured storage limits

- **WHEN** 文件超过 Runtime 配置的资源大小上限
- **THEN** 上传在解析前失败，已有 Prompt 和其他附件保持不变，并显示可重试的大小错误

## ADDED Requirements

### Requirement: Attachment context SHALL classify common text and document formats

附件解析 SHALL 将常见文本、配置、代码、表格和文档格式归一化为带来源边界的文本；未注册的二进制文件 SHALL 保留为资源但不得伪装成图片。

#### Scenario: Parse a properties file
- **WHEN** 用户选择 `application-dev.properties`
- **THEN** 系统按文本文件解析其内容，并将文件名和正文边界保留给模型

#### Scenario: Parse a source or configuration file
- **WHEN** 用户选择 JSON、YAML、TOML、XML、HTML、SQL 或支持的源代码文件
- **THEN** 系统按文本上下文或附件资源方式处理，不因扩展名未列入图片白名单而拒绝

#### Scenario: Parse an archive family
- **WHEN** 用户选择 ZIP、TAR、TAR.GZ 或 TGZ
- **THEN** 系统保存并解析压缩包目录，按内部文件类型提取可支持内容，并遵守附件资源安全限制

### Requirement: ChatSurface SHALL accept pasted files as attachments

ChatSurface SHALL accept file objects from the browser clipboard and add them to the pending attachment batch; ordinary text-only paste SHALL remain text input, and file paste SHALL not auto-submit a Prompt.

#### Scenario: Paste a document file
- **WHEN** 用户从文件管理器复制 PDF、配置文件或压缩包并粘贴到 composer
- **THEN** ChatSurface 将文件加入附件列表并展示上传或解析状态

#### Scenario: Paste text without a file
- **WHEN** 剪贴板只有普通文本
- **THEN** ChatSurface 按当前光标位置插入文本，不创建附件

### Requirement: Attachment preparation SHALL expose size-aware progress

附件准备 SHALL 区分读取、上传、解析和索引状态，并显示已处理大小或阶段；任何失败 SHALL 保留 Prompt 和附件以便重试或移除。

#### Scenario: Retry a resource preparation failure
- **WHEN** 大文件上传或解压失败
- **THEN** ChatSurface 停止忙碌状态，保留失败附件和错误信息，并允许只重试该附件

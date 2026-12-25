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

一次待发送附件批次 MUST 不超过 10 个，批次原始字节总数 MUST 不超过 256 MiB；单个图片内联附件仍 MUST 不超过 20 MiB。小型文本上下文 MUST 同时满足 64 KiB 原始字节上限和 8,000 Token 预算。超过内联预算的文件 SHALL 进入附件资源上传流程，并由独立的可配置资源上限控制；分流 MUST 在读取全文或 Base64 编码前完成。

#### Scenario: Reach the attachment count limit

- **WHEN** 用户已选择 10 个附件并再次选择文件
- **THEN** 新文件被拒绝，已有附件和 Prompt 文本保持不变，并显示数量错误

#### Scenario: Exceed the total size limit

- **WHEN** 新增附件会使批次原始字节总数超过 256 MiB
- **THEN** 新文件被拒绝，已有附件保持不变，并显示总大小错误

### Requirement: Attachment preparation SHALL be retryable

附件读取或编码失败 MUST 停止对应的忙碌状态，保留失败项和当前 Prompt，并允许移除失败项或重新执行该项。

#### Scenario: Retry a failed attachment

- **WHEN** 用户对失败附件执行重试
- **THEN** 系统重新读取该文件并在成功后只替换对应项，不改变其他附件的顺序和状态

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

ChatSurface SHALL accept file objects from the browser clipboard and add them to the pending attachment batch；ordinary text-only paste SHALL remain text input，and file paste SHALL not auto-submit a Prompt。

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

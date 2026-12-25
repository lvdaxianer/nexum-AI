# Proposal

## Why

当前附件链路把文件内容直接编码进 Prompt；这既限制了文件大小，也使 `.properties`、代码、压缩包等可解析文件在 Runtime 入口被当作不支持的通用二进制拒绝。需要把附件从一次性 Prompt 字段升级为可解析、可恢复、可按需读取的 Session 资源。

## What Changes

- 新增 Session 级附件资源：支持分块上传、断点重试、完整性校验、解析状态、清理和权限绑定。
- 按原始大小与解析后上下文预算分流：小型文本直接作为 Prompt 上下文，大文件进入隔离附件工作区并通过路径/资源引用按需读取。
- 扩展确定性附件解析器，支持文本、配置、代码、表格、PDF、DOC/DOCX、ZIP、TAR、TAR.GZ 和 TGZ；不包含 OCR、音视频转写、RAR/7z 或加密压缩包。
- 对 ZIP/TAR 内部条目执行路径安全、数量、单文件大小、解压总量和嵌套归档限制。
- 为解析结果建立带文件路径、页码、工作表、行号和范围信息的分块索引，支持附件搜索与精确读取。
- ChatSurface 支持选择、拖放和从剪贴板粘贴任意文件；普通文本粘贴仍保持原有输入行为，附件解析/上传状态可重试且不会重复提交。
- 更新 Protocol、Client、Server、Core、Surface Adapter、ChatSurface、API 文档及全部多语言 README。现有小文本和图片 Prompt 保持兼容。

## Capabilities

### New Capabilities

- `attachment-resource`: 定义大文件上传、附件工作区、解析生命周期、分块和按需检索行为。

### Modified Capabilities

- `attachment-context`: 扩展可解析格式、大小分流、压缩包安全边界和文件粘贴行为。
- `multimodal-prompt`: 允许 Prompt 引用已就绪的附件资源，并保持图片与小文本的旧输入兼容。
- `chat-surface`: 扩展选择、粘贴、上传进度、解析状态、失败恢复和资源引用展示。

## Impact

- 受影响模块：`@nexum/protocol`、`@nexum/client`、`@nexum/server`、`@nexum/core`、`@nexum/application`、`@nexum/surface-adapter`、`@nexum/chat-surface`、`@nexum/integrations`。
- 新增附件资源 HTTP API、解析端口和受控附件读取工具；公开 API 需要同步生成/校验 Client 类型及 `apis/` 文档。
- 新增压缩包解析依赖和附件存储配置；默认使用 Runtime 数据目录下的 Session 隔离目录，生产环境可配置持久化根目录。
- 大文件不再通过 Prompt JSON Base64 传输；Prompt 仅携带附件引用，原有小文件图片路径继续兼容。

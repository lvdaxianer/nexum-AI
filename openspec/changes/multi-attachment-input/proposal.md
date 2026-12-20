# Proposal

## Why

ChatSurface 当前只能保留一个附件，且通过扩展名白名单限制文件选择，无法满足用户一次提交多张图片或多个文件的场景。现有协议和模型链路已经有图片数组的基础，但输入状态、历史摘要和通用文件边界没有统一起来。

## What Changes

- ChatSurface 支持一次选择、粘贴和管理最多 15 个附件，附件总原始大小不超过 20 MB。
- 文件选择不再按扩展名拒绝；缺失 MIME 时使用稳定的通用二进制类型，所有附件都能进入待发送列表。
- Markdown、纯文本、CSV、XLSX、PDF 和 DOCX 继续在浏览器中提取为文本上下文；图片保持为独立媒体附件；其他二进制文件保留为通用文件附件。
- Prompt、Session canonical history、Client、Server、Core 和 ModelPort 统一传输混合附件数组，并保持旧的单图片调用兼容。
- 当前模型适配器无法消费通用二进制文件时，提交返回稳定的能力错误，不丢失用户草稿或附件状态，也不启动半截 Coding Loop。
- 历史消息显示多个附件的安全摘要；图片内容按需读取，不在普通历史响应中暴露 Base64。

## Capabilities

### New Capabilities

- `attachment-context`: 定义多附件的归一化、数量/总大小边界、可解析文本和通用二进制上下文。
- `multimodal-prompt`: 定义 Prompt、模型消息和 Provider 适配器中的混合附件传递及能力错误。

### Modified Capabilities

- `chat-surface`: 将单附件选择、解析、发送和历史回放扩展为最多 15 个混合附件。
- `headless-session-history`: 历史消息保留多个附件摘要，并支持按索引恢复可展示的附件内容。

## Impact

- 受影响模块：`@nexum/chat-surface`、`@nexum/surface-adapter`、`@nexum/protocol`、`@nexum/client`、`@nexum/server`、`@nexum/core`、`@nexum/integrations`。
- 公开 Prompt JSON、消息历史类型和附件读取接口增加通用附件字段；旧图片字段继续兼容。
- HTTP Prompt 请求仍受 32 MiB 请求体保护，附件原始内容总量限制为 20 MiB，数量限制为 15。
- 不新增 OCR、版式还原或 Provider-specific 文件上传；无法被当前 Provider 消费的未知二进制必须明确失败。

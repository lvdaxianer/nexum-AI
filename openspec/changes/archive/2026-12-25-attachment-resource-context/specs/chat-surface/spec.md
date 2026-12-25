# Spec Delta

## ADDED Requirements

### Requirement: ChatSurface SHALL upload large attachments outside Prompt submission

ChatSurface SHALL upload files that exceed the inline context budget through a resumable attachment resource flow before submitting the Prompt; the composer SHALL display upload and parsing progress without blocking ordinary draft editing.

#### Scenario: Upload a large archive
- **WHEN** 用户选择超过内联预算的 TAR.GZ 文件
- **THEN** ChatSurface 显示分块上传和解析状态，并在资源 ready 后提交 attachmentID 而不是文件 Base64

#### Scenario: Cancel a large upload
- **WHEN** 用户取消仍在上传的附件
- **THEN** ChatSurface 停止该上传并保留其他附件与 Prompt 文本，不产生可用的部分资源

### Requirement: ChatSurface SHALL preserve resource attachments across reconnect

ChatSurface SHALL restore pending resource state from the Session resource status or accepted Prompt response after reconnect; already accepted resources SHALL NOT be re-uploaded or duplicated.

#### Scenario: Reconnect after upload completion
- **WHEN** 网络在资源完成后、Prompt 响应前断开并恢复
- **THEN** ChatSurface 查询并复用原 attachmentID，避免重复上传和重复 Prompt

### Requirement: ChatSurface SHALL present resource source summaries

ChatSurface SHALL render the attachment filename, resource status, parsed entry count or source summary, and SHALL NOT render raw Base64, server filesystem paths, or the complete extracted body in the user bubble.

#### Scenario: Render a parsed archive summary
- **WHEN** ZIP/TAR 资源完成解析并包含多个内部文件
- **THEN** 用户消息显示压缩包名称和安全摘要，完整内容保持通过资源读取能力访问

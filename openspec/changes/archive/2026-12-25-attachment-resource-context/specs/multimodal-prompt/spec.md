# Spec Delta

## ADDED Requirements

### Requirement: Prompt SHALL accept ready attachment resource references

公开 Prompt SHALL 允许携带已绑定当前 Session 的附件资源引用；资源引用 MUST 在进入 Coding Loop 前校验所有权、状态和来源，并 SHALL 与现有内联文本及图片附件保持有序语义。

#### Scenario: Submit a ready resource reference
- **WHEN** 客户端提交当前 Session 的 ready attachmentID
- **THEN** Server 接受引用并让 Runtime 使用该资源的解析内容或受控读取能力

#### Scenario: Reject a foreign resource reference
- **WHEN** 客户端提交其他 Session 或不存在的 attachmentID
- **THEN** Server 返回稳定的资源错误，不启动 Coding Loop，也不写入 canonical history

### Requirement: Runtime SHALL keep resource bytes out of ordinary Prompt history

Runtime SHALL persist resource metadata and safe summaries in ordinary history;原始上传字节、完整解压内容和未请求的分块 MUST NOT 被复制到普通消息历史或公开历史响应。

#### Scenario: Replay a resource-backed message
- **WHEN** 客户端重新加载包含附件资源的历史消息
- **THEN** 历史只返回资源名称、MIME、状态和安全摘要，模型可通过当前 Session 的受控资源能力继续读取

#### Scenario: Keep inline image compatibility
- **WHEN** 旧客户端提交合法的内联图片附件
- **THEN** Server、Core 和 Provider 继续按原有图片路径处理，不要求旧客户端先创建资源

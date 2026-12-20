# Design

## Context

当前 ChatSurface 以单个 `AttachmentContext` 保存待发送附件，文件选择器没有 `multiple`，`buildChatMessageInput` 也只会生成一个文本上下文或一张图片。Protocol、Core 和 Provider 适配器已有图片数组的部分能力，但公开输入、历史摘要和服务端校验仍按图片专用字段建模。详见 `proposal.md` 及本变更的 capability delta。

## Goals / Non-Goals

**Goals:**

- 让一个 Prompt 携带最多 15 个有序附件，总原始字节数不超过 20 MiB。
- 接受任意文件类型；已知文档继续提取文本，图片继续走媒体链路，未知文件保留为通用二进制附件。
- 让多附件在 optimistic message、canonical history、continue、重试和刷新后保持一致。
- 对 Provider 不支持的通用二进制返回稳定能力错误，不静默丢文件。
- 保持旧的单图片 Prompt 输入、文本-only Prompt 和历史摘要客户端兼容。

**Non-Goals:**

- 不实现 OCR、PDF 图片识别、DOC/DOCX 版式还原或通用二进制的服务端内容解析。
- 不把任意二进制伪装成 Markdown、图片或工作区路径。
- 不在本变更中新增 Provider-specific 文件上传 API；后续 Provider 支持可以在 ModelPort lowering 层增加。
- 不取消现有 HTTP 请求体保护；20 MiB 是附件原始内容总量，不是无限上传额度。

## Decisions

### 1. 使用统一的有序附件数组

ChatSurface 用 `AttachmentEntry[]` 代替单个附件信号，每项携带原始 `File`、解析状态和 `AttachmentContext`。文本、图片和通用二进制在同一数组中保留选择顺序；移除、重试和发送只按数组项操作。

Protocol 的 Prompt 输入继续使用 `attachments` 数组，元素保留 `name`、`mime` 和 `base64`，并允许任意非空 MIME；`kind` 由 MIME 和解析结果在边界归一化，不要求新客户端重复传递推导字段。旧的图片元素形状因此仍然有效。

替代方案是为图片、文档和二进制分别增加三个字段，代价是顺序丢失、校验重复和历史恢复复杂，因此不采用。

### 2. 在浏览器边界完成类型归一化，在 Server 边界完成安全校验

文件选择不使用扩展名白名单，缺失 `File.type` 时归一化为 `application/octet-stream`。选择时先以原始 `File.size` 计算批次数量和总大小，再读取内容；每次追加只接受不超过 15 项且不超过 20 MiB 的结果。

Server 仍必须重新校验请求，因为客户端边界不是信任边界。Server 校验附件数组、名称、MIME、Base64、解码后的总字节数和 32 MiB JSON body 上限；不合格请求在 Coding Loop 和 message store 之前失败。

### 3. 已知内容和未知内容采用不同 lowering

- `.md`、`.txt`、`.csv`、`.xlsx`、`.pdf` 和 `.docx` 在 ChatSurface 中转换为带文件名和稳定边界的文本上下文。
- 图片保持 `ModelImageAttachment`，由各 Provider 适配器转换为其既有的图片内容块。
- 其他文件使用 `ModelFileAttachment` 保留名称、MIME 和 Base64。当前 Chat Completions、Messages 和 Responses 适配器在遇到该类型时返回稳定的附件能力错误，而不是发送不符合 Provider 契约的内容。

这样可以满足“类型不限制”的选择、保留和历史语义，同时不假装当前 Provider 能读任意二进制。未来支持文件 API 时只需要在 ModelPort lowering 层添加能力，不需要改变 ChatSurface 或 canonical history。

### 4. 历史摘要与原始内容分离

canonical user message 保存附件摘要数组和运行时恢复所需的原始附件内容；公开历史只返回顺序、文件名、MIME、kind 和 status。媒体读取接口增加 `attachmentIndex`，默认值 0 兼容旧客户端；普通历史响应永远不内联 Base64。

ChatSurface 历史投影显示所有附件摘要，图片通过按需接口加载；未知文件只显示通用文件卡片。这样既支持刷新恢复，又避免把大块 Base64 放进历史 JSON 或 DOM。

### 5. 提交和失败恢复保持现有 admission 语义

发送前只允许所有附件处于成功状态。ChatSurface 先建立 optimistic user message，再调用 Prompt adapter；只有 adapter 成功返回才清空 Prompt 和附件。任何本地解析、Server 校验或 Provider 能力错误都会恢复原问题和完整附件数组，且不会生成第二次提交。

## Risks / Trade-offs

- [Risk] 15 个附件接近 20 MiB 时 Base64 和 JSON 会产生额外膨胀 → 继续使用现有 32 MiB Prompt body 上限，并在客户端按原始字节数提前提示；Server 再按解码字节数校验。
- [Risk] 任意 MIME 的文件无法被当前 Provider 消费 → 统一返回稳定能力错误，保留草稿和附件，让用户移除不支持文件或切换支持能力的模型。
- [Risk] 并行读取结果乱序 → 以选择顺序保存数组位置，解析完成只更新对应索引，不按完成时间重排。
- [Risk] 历史中多个图片导致加载请求增多 → 图片使用懒加载和按索引读取，普通历史列表只传摘要。
- [Risk] 旧宿主只实现单图历史读取 → 新接口的 `attachmentIndex` 默认 0，旧调用继续得到第一张图片；多图展示需要宿主升级 adapter，但不影响文本-only 使用。

## Migration Plan

1. 先扩展 Protocol、Server、Core 和 Integrations 的附件类型与校验，保留旧单图片输入和历史读取默认索引。
2. 再升级 Client/Surface Adapter 的附件读取参数和 ChatSurface 的多附件交互；未升级宿主仍可提交旧 Prompt。
3. 发布后验证旧文本-only、单图片和历史消息回放，再启用多附件 UI。
4. 回滚时恢复旧 ChatSurface 和旧 Protocol 输入即可；新历史摘要中的首个图片仍可由默认索引读取，不需要迁移已有消息数据。

## Open Questions

无。附件数量、总大小、任意类型选择和未知文件的 Provider 能力错误均已在设计和规格中确定。

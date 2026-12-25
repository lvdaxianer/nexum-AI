# Attachment Resource T3 Audit

## Current task

完成 OpenSpec `attachment-resource-context` 的 3.1–3.4：Client 资源 API、ChatSurface 文件分流与粘贴、上传阶段控制、以及 Integration adapter 资源引用适配。

## Gate

通过。实现、聚焦验证、计划一致性审查、代码审查、后端可靠性审查、前端交互审查、REST API 文档边界审查和项目卫生审查均完成；允许标记 OpenSpec 3.1–3.4 并提交任务分支。

## Evidence

- `packages/nexum-client`: `bun test` 通过，56 个测试、0 失败；`bun typecheck` 通过。
- `packages/nexum-surface-adapter`: `bun test` 通过，17 个测试、0 失败；`bun typecheck` 通过。
- `packages/nexum-chat-surface`: `bun test test/chat-file-context.test.ts test/attachment-context.test.ts` 通过，29 个测试、0 失败；`bun typecheck` 通过。
- `packages/nexum-chat-surface`: 全包测试有 10 个既有 TSX/Solid Bun 加载失败；同一 `jsxDEV` 错误已在干净 `develop` checkout 的 `test/skill-suggestions.test.ts` 单测复现，故不归因于本任务。
- 根目录 `bun run check` 通过：lint 通过，17/17 package typecheck 通过。
- 资源请求使用 Session-scoped path、原始 `application/octet-stream` chunk、幂等键、断点 `receivedBytes` 和可中止的分块/解析轮询；Client 对 `Uint8Array` 子视图复制精确字节范围，避免误上传底层 buffer 的额外内容。
- ChatSurface 对 `.zip`、`.tar`、`.tar.gz`、`.tgz` 直接走资源 workspace；非图片文件超过 64 KiB 或文本估算超过 8,000 Token 走资源引用；图片仍走受限内联多模态；文件型剪贴板粘贴会阻止默认插入并进入同一附件管线，纯文本粘贴保持浏览器默认行为。
- 上传失败保留可重试附件；上传中的附件可通过 AbortController 取消；资源消息只发送 `attachmentResources[{ attachmentID }]`，不发送 Base64、完整正文或服务器绝对路径。
- `bun run lint` 通过；`bunx openspec validate attachment-resource-context --strict` 通过；`git diff --check` 通过；未新增构建产物、敏感文件或基线文件变更。

## Review findings and disposition

- Client API 与 T2 已文档化的 experimental Server routes 对齐；T3 未新增 HTTP route，因此 REST API 文档继续沿用 T2 的 `apis/nexum.md` 覆盖。
- 上传链路保持顺序 chunk，重复/断点行为委托 Server 资源存储的幂等边界；UI 只展示文件名和阶段状态，不把资源正文提升到 Prompt Base64。
- 取消只终止当前客户端上传/轮询并移除 composer 条目；已完成资源仍由 Runtime TTL 管理，避免前端取消动作误删已提交资源。
- 发现并修复两项边界问题：CSV 小文件不能被通用文本分支抢先读取；图片 MIME 与扩展名不一致时仍应用 20 MiB 图片限制。

## Result

T3 审计通过。

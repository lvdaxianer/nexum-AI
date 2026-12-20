# Tasks

## 1. Protocol and server attachment boundary

- [x] 1.1 将 `packages/nexum-protocol/src/index.ts` 的 Prompt、历史摘要和附件读取类型扩展为有序通用附件数组；保持旧单图片字段可被旧 Client 调用，并在 `packages/nexum-protocol/test/model-contract.test.ts` 覆盖 15 个附件、混合 MIME、历史脱敏和旧形状兼容。验证：在 `packages/nexum-protocol` 运行 `bun test test/model-contract.test.ts` 与 `bun typecheck`。
- [x] 1.2 在 `packages/nexum-server/src/index.ts` 统一校验附件名称、MIME、Base64、15 个数量上限和 20 MiB 解码总大小，确保失败请求在 Coding Loop 和 message store 之前返回稳定 400；扩展多附件历史摘要和按 `attachmentIndex` 读取接口。验证：在 `packages/nexum-server` 运行 `bun test test/server.test.ts`，覆盖成功、超量、超大小、非法编码、混合类型和索引错误。
- [x] 1.3 因公开 Protocol/Server HttpApi 已变化，检查生成结果和 Client 类型；本仓库不存在 `packages/client`，因此 `bun run generate` 不适用，已在 `packages/nexum-client` 运行 `bun typecheck`，且未直接编辑生成文件。

Task 1 per-task audit：Protocol、Server、Core admission guard、Client export 和 `apis/nexum.md` 已与 OpenSpec 验收条件一致；`bun run check`、Protocol 4/4、Core 46/46、Server 附件聚焦 2/2、Client typecheck、OpenSpec strict validation 和 `git diff --check` 均通过。完整 Server 测试为 65 通过、1 个既有 `skill_catalog` 断言失败，与本任务无关。

## 2. Core history and model lowering

- [ ] 2.1 将 `packages/nexum-core/src/index.ts`、`packages/nexum-core/src/attachment-interpreter.ts` 和上下文估算改为处理有序图片/通用文件联合，保持 canonical history 的附件摘要与运行时原始内容分离；为 continue、重试和旧消息补充 Core 测试。验证：在 `packages/nexum-core` 运行 `bun test test/attachment-interpreter.test.ts test/model-adapter.test.ts test/coding-loop.test.ts test/context-token-standard.test.ts` 与 `bun typecheck`。
- [ ] 2.2 在 `packages/nexum-integrations/src/chat-completions.ts`、`packages/nexum-integrations/src/messages.ts` 和 `packages/nexum-integrations/src/model-adapters/responses.ts` 保持多图片按顺序 lowering，并对当前不支持的通用文件返回稳定能力错误；补充多个图片、混合附件和无本地路径泄露测试。验证：在 `packages/nexum-integrations` 运行相关 `bun test` 文件与 `bun typecheck`。

## 3. ChatSurface multi-attachment interaction

- [ ] 3.1 在 `packages/nexum-chat-surface/src/attachment-context.ts` 抽取统一附件批次解析与 15/20 MiB 边界，支持任意文件选择、已知文档文本化、图片媒体和未知二进制 Base64；补充 parser 单测，验证顺序、超限、失败和重试。
- [ ] 3.2 在 `packages/nexum-chat-surface/src/chat-surface.tsx` 将单附件状态、文件 input、剪贴板图片、Prompt 组装、发送失败恢复和历史投影改为数组；输入框显示全部附件、单项移除/重试、计数和总大小，且只在请求成功后清空。验证：在 `packages/nexum-chat-surface` 运行附件、文件上下文、历史投影测试和 `bun typecheck`。
- [ ] 3.3 更新 `packages/nexum-surface-adapter/src/index.ts`、相关样式和宿主适配，使多图片按索引懒加载、未知文件显示安全摘要；更新 `packages/nexum-chat-surface` 的交互契约测试，覆盖 16 个附件拒绝、混合批次、发送失败恢复、历史回放和重复提交保护。
- [ ] 3.4 使用 `frontend-interaction-guidelines` 审查上传、移除、重试、禁用、错误、键盘和可访问性状态，并更新公开 API 文档中受影响的附件字段。验证：运行受影响 package 的 focused tests/typecheck，并检查文档中的请求示例与实际类型一致。

## 4. Integration verification

- [ ] 4.1 运行根目录 `bun run check`，再从 `packages/client` 运行 `bun run generate` 后确认工作树中的生成产物与 Protocol/Server 契约一致；从各受影响 package 运行完整 `bun test`，记录通过结果和任何既有环境告警。
- [ ] 4.2 运行 `openspec validate multi-attachment-input --strict`，完成 plan-implementation consistency audit、code-review-spec、frontend-interaction-guidelines 和 per-task audit；确认所有验收场景均有测试或可观察证据。

## Workflow follow-up

- 在所有实现任务通过审计并合并回 `feature-model-pools` 后，归档 `multi-attachment-input` OpenSpec change。
- 最终确认集成分支干净、所有任务分支已合并，并保留本次 change 的最终审计记录。

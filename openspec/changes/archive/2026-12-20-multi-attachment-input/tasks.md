# Tasks

## 1. Protocol and server attachment boundary

- [x] 1.1 将 `packages/nexum-protocol/src/index.ts` 的 Prompt、历史摘要和附件读取类型扩展为有序通用附件数组；保持旧单图片字段可被旧 Client 调用，并在 `packages/nexum-protocol/test/model-contract.test.ts` 覆盖 15 个附件、混合 MIME、历史脱敏和旧形状兼容。验证：在 `packages/nexum-protocol` 运行 `bun test test/model-contract.test.ts` 与 `bun typecheck`。
- [x] 1.2 在 `packages/nexum-server/src/index.ts` 统一校验附件名称、MIME、Base64、15 个数量上限和 20 MiB 解码总大小，确保失败请求在 Coding Loop 和 message store 之前返回稳定 400；扩展多附件历史摘要和按 `attachmentIndex` 读取接口。验证：在 `packages/nexum-server` 运行 `bun test test/server.test.ts`，覆盖成功、超量、超大小、非法编码、混合类型和索引错误。
- [x] 1.3 因公开 Protocol/Server HttpApi 已变化，检查生成结果和 Client 类型；本仓库不存在 `packages/client`，因此 `bun run generate` 不适用，已在 `packages/nexum-client` 运行 `bun typecheck`，且未直接编辑生成文件。

Task 1 per-task audit：Protocol、Server、Core admission guard、Client export 和 `apis/nexum.md` 已与 OpenSpec 验收条件一致；`bun run check`、Protocol 4/4、Core 46/46、Server 附件聚焦 2/2、Client typecheck、OpenSpec strict validation 和 `git diff --check` 均通过。完整 Server 测试为 65 通过、1 个既有 `skill_catalog` 断言失败，与本任务无关。

## 2. Core history and model lowering

- [x] 2.1 完成 Core history/model lowering 与 Provider lowering（涵盖原 2.1/2.2）：Core 的 MessageStore 保留受边界限制的原始附件和安全摘要，continue、recovery、tool continuation、retry 均复用同一附件批次；Chat Completions、Messages、Responses 按顺序 lowering 图片，并对通用文件返回稳定 `multimodal_unsupported`。验证：Core 聚焦测试 78/78、Integrations 全量测试 84/84、根目录 `bun run check` 17/17 typecheck、受影响包 typecheck、OpenSpec strict validation 和 `git diff --check` 均通过。

Task 2 per-task audit：代码审查 PASS、OpenSpec 一致性审查 PASS；公共 history 仍只返回安全摘要，Provider 错误映射为 `NEXUM_MULTIMODAL_UNSUPPORTED` 并按能力拒绝记录 WARN。完整 Server 测试为 65 通过、1 个既有 `skill_catalog` 精确断言失败，与本任务 diff 无关。

## 3. ChatSurface multi-attachment interaction

- [x] 3.1 完成 ChatSurface 多附件交互（涵盖原 3.1–3.4）：统一解析任意类型附件，限制最多 15 个且原始总大小不超过 20 MiB；文件选择和多图粘贴保持顺序，支持文本化文档、图片媒体、未知二进制、单项移除/重试、数量/大小提示、只在请求成功后清空，以及发送失败恢复；历史按 `messageIndex + attachmentIndex` 懒加载图片，适配器透传索引并显示安全摘要。验证：ChatSurface 全量测试 166/166、附件/文件上下文/历史聚焦测试 72/72、Surface adapter 6/6、两包 typecheck、根目录 `bun run check` 17/17 和 `git diff --check` 均通过。

Task 3 per-task audit：frontend-interaction-guidelines 审查通过；代码审查最终 PASS，无 P1/P2 阻断。多图剪贴板、逐项移除/重试、失败保留输入、无文本纯附件发送、历史附件顺序、15 个/20 MiB 边界及附件计数/大小可观察提示均有测试或可观察证据。公开附件类型由既有 Protocol/Server 文档和前序任务同步，未直接编辑生成文件。

## 4. Integration verification

- [x] 4.1 完成最终集成验证（涵盖原 4.1–4.2）：根目录 `bun run check` 17/17 通过；`packages/nexum-chat-surface` 全量测试 166/166、`packages/nexum-surface-adapter` 全量测试 14/14 且均 typecheck 通过；`openspec validate multi-attachment-input --strict` 通过。仓库不存在 `packages/client`，因此 `bun run generate` 不适用；公开生成类型已在前序任务验证，未直接编辑生成文件。

Task 4 per-task audit：plan-implementation consistency、code-review-spec、frontend-interaction-guidelines 和本任务审计均完成；既有 PDF.js 字体/对象索引告警不影响结果。delta specs 已逐项检查，准备同步到对应 main specs 后归档。

## Workflow follow-up

- 在所有实现任务通过审计并合并回 `feature-model-pools` 后，归档 `multi-attachment-input` OpenSpec change。
- 最终确认集成分支干净、所有任务分支已合并，并保留本次 change 的最终审计记录。

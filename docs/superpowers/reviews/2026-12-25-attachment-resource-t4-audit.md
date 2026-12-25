# Attachment Resource T4 Audit

## Current task

完成 OpenSpec `attachment-resource-context` 的 4.1–4.3：多语言 README 交付、集成验证和最终审计。

## Gate

通过。目标 README 全量更新，文档链接/格式清单一致性检查通过，OpenSpec strict、文档验证、根 lint/typecheck 和差异卫生检查通过；允许标记 4.1–4.3 并提交、合并到 `develop`。

## Evidence

- 根目录 README 的 7 个语言版本，以及 Protocol、Client、Server、Core、Application、Integrations、Surface Adapter、ChatSurface 的 8×7 个语言版本，共 63 份目标 README 均包含附件章节和完整扩展名清单。
- 文档统一说明：文本/配置/源码/Markdown/CSV/DOC/DOCX/PDF、ZIP/TAR/TAR.GZ/TGZ；64 KiB 与 8,000 Token 内联阈值；Runtime 管理且与项目 workspace 分离的 Session 附件 workspace；约 8 MiB 可恢复分块、幂等、校验和与状态；有界搜索和文件/行范围读取；不支持 OCR、RAR、7z、加密归档和递归嵌套归档解析。
- README 一致性检查：章节数 63/63，格式清单数 63/63，旧的 512 KiB、10 MiB、10 MB 和表格旧限制描述为 0；`git diff --check` 通过。
- `bun run verify:docs` 通过：`nexum docs verification passed (16 modules)`。
- `bunx openspec validate attachment-resource-context --strict` 通过。
- 已将 attachment-context、chat-surface、multimodal-prompt 的 delta requirements 合并到主规格，并创建 `openspec/specs/attachment-resource/spec.md`；合并后再次通过 OpenSpec strict 校验。
- `bun run check` 通过：lint 通过，17/17 package typecheck 通过。首次运行因新 worktree 未安装依赖而缺少 `@mdgate/doc`，执行 `bun install --frozen-lockfile` 后以同一代码重跑通过；锁文件未修改。
- T3 任务审计已记录在 `docs/superpowers/reviews/2026-12-25-attachment-resource-t3-audit.md`；相关 Client、Surface Adapter、ChatSurface 聚焦测试均已通过。

## Review findings and disposition

- 文档内容使用协议层统一词汇，未把附件 workspace 混同为项目 workspace，也未承诺 OCR、RAR/7z 或自动全文上下文注入。
- README 只修改目标模块和根目录的多语言文件；没有引入新依赖、环境变量、二进制或生成文件，因此 project-hygiene 无需变更基线文件。
- T4 未新增代码或 HTTP route；REST API 契约继续由 T2 的 `apis/nexum.md` 文档和 Server 实现覆盖。

## Result

T4 审计通过，附件资源上下文 OpenSpec 的全部任务已完成。

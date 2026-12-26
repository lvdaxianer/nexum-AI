# Tasks

## 1. 基础文件工具与宿主边界

- [x] 1.1 为 `read`、`write`、`delete`、`list`、`search` 补充 Core/Application 的失败测试，验证默认目录移除 `edit` 定义但仍兼容执行 `edit`。
- [x] 1.2 扩展 Host Port、Sandbox 和本地 Host Adapter 的删除、目录列表、受限文本搜索能力，验证路径越界、删除 workspace 根目录、递归删除确认、结果数量和字节上限均被拒绝或截断。
- [x] 1.3 将五个基础工具接入 Application 默认 Registry，复用既有 Permission Policy、Session workspace 和 Host Adapter，验证执行目录与权限映射为 `read/list/search -> read`、`write/delete -> write`。

## 2. Function Calling 协议化工具组

- [x] 2.1 为 Function Calling 增加 `filesystem` Group 与 `FilesystemDataSourcePort`，验证工具 schema、session scope、group safety 和显式注册行为。
- [x] 2.2 删除 Function Calling 的 `git`、`web`、旧 `workspace` 公共模块、导出与发布 subpath，更新公开入口测试，验证这些 subpath 不再被导出且 `filesystem` subpath 可导入。
- [x] 2.3 更新 Test Function Calling 工具工厂，使测试默认注入所有保留 Group，验证默认 Group 清单包含 filesystem、attachment、dataset、document、browser、shell、orchestration 且不包含 git/web/workspace。

## 3. Session 级附件动态目录

- [x] 3.1 扩展 Core Tool Catalog Resolver 输入，把当前 Prompt 的 `NexumAttachmentResourceRef[]` 传递到 Application Session Tool Runtime，验证无附件时仍保持现有目录行为。
- [x] 3.2 实现按 Session 的 Group 可见性解析：通用 attachment Group 始终可见，ready CSV/JSON/文档分别显示对应 Group，pending/failed/unsupported 不显示专用 Group；验证 `allowedNames` 与目录过滤一致。
- [x] 3.3 在开发工作台启用动态附件过滤，同时保持测试安装器默认全量注入；验证同一 Runtime 的两个 Session 互不共享可见 Group 和执行权限。

## 4. 文档、发布入口与集成验证

- [x] 4.1 更新 `packages/nexum-function-calling/README.md` 与 `README.zh-CN.md`，说明 subpath、默认不注入、filesystem Group、附件动态注入，以及 Git/Web/Workspace 公共模块移除。
- [x] 4.2 更新包发布脚本、verify 脚本和相关测试中的公开入口清单，验证包元数据只声明保留模块并可通过 public-package 校验。
- [x] 4.3 从受影响 package 目录运行聚焦测试，再从仓库根目录运行 `bun run check`，记录并修复所有失败；验证 OpenSpec strict 校验通过。

## Workflow follow-up

- 按项目工作流完成代码审查、后端可靠性清单复核和 task closeout audit。
- 使用 Conventional Commit 提交，合并到 `develop`，确认合并后删除任务 worktree 与任务分支。

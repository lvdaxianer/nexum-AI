# Task 1 Audit — 作用域引用协议与精确解析

## Result

通过。实现与 OpenSpec `skill-scope-recovery` Task 1.1 一致，没有把失效 Session Registry 修复提前混入本任务。

## Evidence

- RED：`packages/nexum-core/test/skill-invocation.test.ts` 的同 ID Global/Session 作用域测试先因 Session 优先合并而失败。
- GREEN：Core 全量 `295 pass`，包含新增作用域解析测试；Core typecheck 通过。
- Server：结构化 Skill 引用转发/非法 namespace focused test `1 pass`；Server typecheck 通过。
- ChatSurface：全量 `120 pass`，包含同名 Global/Session 建议同时保留测试；ChatSurface typecheck 通过。
- Client：`packages/nexum-client` typecheck 通过，Client 全量 `35 pass`；确认该包直接 re-export Protocol，没有 `generate` 脚本或生成文件。
- Protocol：typecheck 通过，全量 `19 pass`。
- OpenSpec：`openspec validate skill-scope-recovery --strict` 通过。
- REST API 文档：`apis/nexum.md` 的 Prompt request contract 已记录 `namespace` 枚举、缺省兼容规则和示例；本任务没有新增路由。
- 代码质量：`git diff --check` 通过；无新增生产日志；没有新增依赖、凭据或生成物。

## Review

- 带 namespace 的引用按 `(namespace, id)` 解析；无 namespace 的旧引用保留当前 Session 优先行为。
- 建议列表同时显示两个作用域，管理面板仍只保留 Session 管理语义，避免重复操作按钮。
- Server 在 HTTP 边界拒绝未知 namespace，且不把原始输入异常向下游传播。

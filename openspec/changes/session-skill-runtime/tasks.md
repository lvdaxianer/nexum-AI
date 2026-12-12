# Tasks

## 1. Core contracts and metadata persistence

- [x] 1.1 扩展 `packages/nexum-core/src/skill-registry.ts` 定义 managed root、global/Session namespace、Skill metadata、Session-owned source 和 CRUD/reconcile 端口；保持 `sourceKind` 与 namespace/owner 分离，并为旧全局注册记录保留兼容形态。验证：`packages/nexum-core/test/skill-registry.test.ts` 和新增类型测试覆盖 global builtin、global registered、Session private、路径不泄漏和重复 ID 规则。
- [x] 1.2 扩展 `packages/nexum-persistence/src` 的 Skill metadata、Session Skill source/binding 和 Session Tool binding 接口及文件格式校验；实现文件、memory adapters 的原子写入、重复请求、版本/更新时间和安全字段复制。验证：在 `packages/nexum-persistence` 和 `packages/nexum-persistence-file` 目录运行对应 `bun test`，覆盖损坏文件、重复写入、并发替换和 Session 隔离。
- [x] 1.3 扩展 SQLite/Postgres composition 与 adapters，持久化 metadata、Session-owned source ownership、Skill binding 和 Tool binding 的删除/替换边界。验证：在 `packages/nexum-persistence-sqlite` 和 `packages/nexum-persistence-postgres` 运行持久化测试，确认重启恢复和 Session 删除级联不影响 global namespace。

## 2. Managed root and Skill source lifecycle

- [x] 2.1 修改 `packages/nexum-integrations/src/local-skill-source.ts` 支持 `<skillRoot>/.nexum/skills` 与 `<skillRoot>/.nexum/sessions/<sessionID>/skills`，实现 canonical path、目录越界、符号链接、文件大小和临时目录校验；提供 Session 安全复制、更新、删除和 digest 计算。验证：`packages/nexum-integrations/test/local-skill-source.test.ts` 覆盖跨 Session 路径和部分复制失败。
- [x] 2.2 重构 `packages/nexum-application/src/skill-registry.ts`，将扫描结果写入 metadata index；实现 global/Session list/get/register/update/refresh/remove/unregister 的幂等、冲突、sourceKind 和 metadata reconcile。验证：`packages/nexum-application/test/skill-registry.test.ts` 覆盖重启、旧注册迁移、重复添加、更新 digest、全局/Session 可见性和源目录不变性。
- [x] 2.3 为 metadata-only catalog 提供 Application resolver，确保 list/catalog 不读取未选中的 Skill 文件，激活时才使用 managed path 读取 `SKILL.md`。验证：新增 Application 测试使用计数型 source reader，证明 catalog 查询不触发 source read，activation 才触发一次目标读取。

## 3. Session Skill management and creation

- [x] 3.1 扩展 `packages/nexum-application/src/session-skill-runtime.ts`，支持 Session-owned source 的 add/list/get/update/refresh/remove、binding reconcile、初始 Skill 初始化和稳定错误映射；创建/更新操作统一执行 `skill.use` 并在失败时补偿清理。验证：`packages/nexum-application/test/session-skill-runtime.test.ts` 覆盖跨 Session 隔离、幂等添加、权限拒绝、失败回滚、digest 更新和 unavailable 状态。
- [x] 3.2 扩展 `NexumSessionCreateInput` 的 Application/Protocol 边界，在 `packages/nexum-application/src/index.ts` 的 `createSession` 中处理初始 private Skill；不让底层基础 Session Service 直接依赖 Skill Runtime。验证：创建 Session 集成测试证明成功时绑定存在，任一 Skill 失败时 Session、源目录和 binding 均不存在。
- [x] 3.3 扩展 `packages/nexum-server/src/index.ts`、Protocol schemas 和 Client contract，提供 global/Session Skill CRUD、refresh、查询和 Session 创建参数；所有 mutation 使用稳定错误码、trace ID、权限和幂等策略。验证：`packages/nexum-server/test/skill-api.test.ts` 覆盖成功、验证失败、未授权、重复请求、跨 Session 访问和删除失败恢复。

## 4. Skill catalog and invocation

- [x] 4.1 修改 `packages/nexum-core/src/skill-invocation.ts` 与 prompt pipeline，使当前模型请求接收 global metadata 加 Session-owned metadata；相同 ID 时 Session namespace 优先，未选中的 Skill 只暴露 description catalog，完整指令只在 activation 读取。验证：`packages/nexum-core/test/skill-invocation.test.ts` 覆盖 global/Session 合并、跨 Session 隔离、同 ID 覆盖、显式引用优先和无磁盘读取 catalog。
- [x] 4.2 更新 `packages/nexum-core/src/index.ts` 的 prompt/system-message 临时上下文处理，确保 Skill catalog 和完整 Skill instructions 不进入 canonical history，且 sourceID 去重、Session cancellation 和现有 activation events 保持兼容。验证：`packages/nexum-core/test/coding-loop.test.ts` 和 invocation tests 覆盖 history 不含 Skill 源文本以及取消后的终态事件。

## 5. Lazy Tool runtime and Session precedence

- [x] 5.1 修改 `packages/nexum-application/src/session-tool-runtime.ts`，从 metadata/activation declarations 解析当前 Session Tool，保持 Provider lazy load，并将 Session Skill definitions 覆盖同名 global definitions。验证：`packages/nexum-application/test/session-tool-runtime.test.ts` 覆盖未激活 Provider 不加载、Session 优先 catalog、执行路由优先 Session、其他 Session 仍使用 global Tool。
- [x] 5.2 修改 `packages/nexum-application/src/local-tools.ts` 和 Tool catalog composition，使 Runtime Tool、global Tool、Session Skill Tool 使用同一 namespace/priority/permission 规则；禁止 Session A 通过 crafted request 调用 Session B 的 Tool。验证：`packages/nexum-core/test/tools.test.ts` 与 Application integration tests 覆盖同名 Tool、DIX-only、跨 Session 请求和 Provider failure。
- [x] 5.3 更新 `packages/nexum-application/test/session-tool-runtime.integration.test.ts`，验证 Skill digest/declaration 从 `A/B/C` 变为 `A/D` 后下一次模型请求立即得到新 Tool 集合，并且 Provider 实例、连接和凭据不进入 persistence。验证：从 `packages/nexum-application` 运行该集成测试并检查 persisted JSON/SQLite payload。

## 6. Fork, delete and recovery

- [x] 6.1 扩展 `packages/nexum-server/src/index.ts` 的 Fork orchestration 和 `packages/nexum-core/src/subagent-coordinator.ts` 的 fork path，复制目标 Session 的 private Skill directory、metadata、Skill binding 和 Tool binding metadata；对目标 Session 重新执行 `skill.use`，不复制 Provider、事件、execution、Permission 或 Question。验证：`packages/nexum-server/test/session-api.test.ts`、Subagent tests 和新增 Fork Skill tests 覆盖内容等价、目录独立、权限重新检查和运行时状态为空。
- [x] 6.2 将 Fork 的所有复制步骤放入可恢复边界，任意 history、文件、metadata 或 binding 失败都清理目标 Session 和已创建目录，并保持源 Session 不变。验证：注入每个复制阶段失败的测试，确认返回 `NEXUM_SESSION_FORK_FAILED` 且无残留目录、metadata、binding。
- [x] 6.3 接入 Session delete cascade，删除 Session-owned Skill source、metadata、Skill binding 和 Tool binding，但保留 global Skill；补齐 file/SQLite/Postgres 的 atomicDelete 覆盖。验证：在各 Persistence adapter 和 Server API test 中删除含私有 Skill 的 Session，确认其他 Session/global records 保持不变。

## 7. Runtime Tool, client, docs and compatibility

- [x] 7.1 扩展 `packages/nexum-application/src/local-tools.ts` 的 `skill_registry` 与 Session Skill Tool，支持 global/Session CRUD、refresh、查询和稳定管理权限；禁止工具绕过 Application service 直接访问文件系统。验证：Application tool tests 覆盖只读操作、mutation permission、重复操作和跨 Session 拒绝。
- [x] 7.2 更新 Server/Protocol public schemas 和 `packages/nexum-client`，完成 API 类型、Session 创建参数、Fork 响应和 error code 的生成；仓库当前没有 `packages/nexum-client` 的 `generate` script，因此客户端源码作为现有 canonical surface 更新，未手工修改生成文件。验证：client/protocol typecheck 和 API contract tests 通过。
- [x] 7.3 更新 `docs/capabilities/skills.md`、`docs/zh-CN/capabilities/skills.md`、相关 API 文档和 Session Fork 文档，说明 managed root、metadata-only catalog、lazy Provider、Session Tool 优先和 Fork 复制边界。验证：运行 `bun run verify:docs` 和文档链接检查。
- [x] 7.4 统一 Skill 控制面注册参数为 `{ name, path }`，将 `name` 作为稳定唯一标识，并同步 REST、Client、CLI、Session 创建参数、Runtime Tool、README 与 API 文档；验证：Application Tool、Server API、Client contract 和文档校验通过。

## 8. Integrated verification and audit

- [x] 8.1 运行受影响包的 focused tests、`bun run check` 和 `bun run typecheck:tsc`；记录失败的既有基线与本次回归并修复本次变更引入的问题。验证：所有命令退出码为 0，或对无法修复的既有失败保留明确证据。
- [x] 8.2 执行 OpenSpec validate、代码审查、后端可靠性审查和计划一致性审计，逐条核对 proposal/spec/design/tasks 与实现、测试和文档。验证：`openspec validate session-skill-runtime --strict` 通过，审查无未处理的必须修复项。

## Workflow follow-up

- 完成每个实现任务的 RED/GREEN、独立审计和中文 Conventional Commit，并将任务分支合并回 `develop`。
- 全部任务完成后运行最终验证，归档 `session-skill-runtime` OpenSpec change，并确认 `develop` 包含所有合并提交。


# Session Skill Runtime Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 实现统一 managed root 下的全局/Session Skill 物理隔离、持久化 metadata catalog、完整 CRUD、惰性 Tool Provider、Session Tool 优先和 Fork 继承。

**Architecture:** 内置 Global Skill 使用 `global/builtin`，外部注册的 Global Skill 使用 `global/registered` 受控副本，Session Skill 使用 `sessions/<sessionID>/skills` 受控副本。Metadata index 负责轻量查询和模型 catalog；激活时才读取完整 Skill 文件，Tool Provider 只在当前 Session catalog 解析时惰性加载。REST、Runtime Tool、Session 创建和 Fork 统一调用 Application Skill service。

**Tech Stack:** Bun、TypeScript、Nexum Core/Application/Server、File/SQLite/Postgres Persistence、OpenSpec。

---

## 文件边界

- Core contracts：`packages/nexum-core/src/skill-registry.ts`、`packages/nexum-core/src/skill-invocation.ts`、`packages/nexum-core/src/index.ts`、`packages/nexum-core/src/subagent-coordinator.ts`
- Integration filesystem：`packages/nexum-integrations/src/local-skill-source.ts`
- Application orchestration：`packages/nexum-application/src/skill-registry.ts`、`session-skill-runtime.ts`、`session-tool-runtime.ts`、`local-tools.ts`、`index.ts`
- Persistence：`packages/nexum-persistence/src`、`packages/nexum-persistence-file`、`packages/nexum-persistence-sqlite`、`packages/nexum-persistence-postgres`
- Server/Protocol/Client：`packages/nexum-server/src/index.ts`、`packages/nexum-protocol`、`packages/nexum-client`
- Tests：对应包的现有 Skill、Session、Tool、Fork 测试文件；新增测试保持在所属包目录
- Docs：`docs/capabilities/skills.md`、`docs/zh-CN/capabilities/skills.md`、相关 `apis/` 文档

## Completion status

- 已完成：Core namespace/metadata contract、File/Memory/SQLite/Postgres metadata
  stores、Session controlled copy/update/delete、metadata-only catalog、REST
  and Runtime Tool CRUD、Session create initialization、Session Tool priority、
  HTTP/subagent Fork、delete cascade 和文档验证。
- Global/Session 外部注册源在注册/创建时都复制到 managed root；原始目录只作为
  导入源，后续激活不再依赖。Global 和 Session 注册都要求绝对路径的 managed root。
- Client codegen：当前仓库没有 `packages/nexum-client` 的 `generate` script；
  已尝试执行并记录为仓库基础设施缺口，现有 Client source 已完成同步。

## Task 1: Core contracts and metadata index

### 1.1 RED: Define the namespace and metadata contract

- [x] 在 `packages/nexum-core/test/skill-registry.test.ts` 先写失败测试，覆盖 global builtin、global registered、Session private 的 metadata、namespace 可见性、Tool declarations 防御复制和绝对路径不出现在公共摘要。
- [x] 运行：`cd packages/nexum-core && bun test test/skill-registry.test.ts`。
- [x] 预期：新增测试先失败，证明当前 contract 不支持 Session-owned metadata。

### 1.2 GREEN: Add Core ports and types

- [x] 修改 `packages/nexum-core/src/skill-registry.ts`，增加 metadata namespace/owner、managed source、metadata store、Session source CRUD 所需的最小端口；保持旧 global Registry 调用可兼容。
- [x] 将 `scope` 放在 Registry metadata，不写入 Skill `SKILL.md`；保持 `sourceKind` 仅表示 builtin/registered。
- [x] 修改 `packages/nexum-core/src/index.ts` 暴露新增类型，并为 Runtime Session create 输入增加初始 private Skill 字段的 Application-facing contract。
- [x] 运行：`cd packages/nexum-core && bun test test/skill-registry.test.ts test/session-skill-binding.test.ts && bun check`。
- [x] 预期：Core tests 与 typecheck 通过。

### 1.3 Implement metadata adapters

- [x] 修改 `packages/nexum-persistence/src/skill-registration-store.ts` 或新增 metadata store，保存 id/name/description/path/owner/digest/status/files/toolDeclarations，使用版本字段和原子临时文件替换。
- [x] 修改 `packages/nexum-persistence/src/session-skill-binding-store.ts`，支持 target Session 的 replace/delete 和 fork copy 所需的安全 metadata。
- [x] 扩展 file/memory adapter，并为 SQLite/Postgres 增加对应 record namespace/表结构，不存函数、连接或凭据。
- [x] 先写 persistence RED tests，再运行：`cd packages/nexum-persistence && bun test`、`cd packages/nexum-persistence-file && bun test`、`cd packages/nexum-persistence-sqlite && bun test`、`cd packages/nexum-persistence-postgres && bun test`。
- [x] 预期：覆盖损坏文件、重复写入、重启恢复、并发替换、Session 删除隔离。

## Task 2: Managed root and source lifecycle

### 2.1 RED: Test managed root boundaries

- [x] 在 `packages/nexum-integrations/test/local-skill-source.test.ts` 增加失败测试：`global/builtin`、`global/registered`、`sessions/a/skills` 可扫描，Session A 不能读取 B，路径穿越和 symlink escape 被拒绝，外部源复制不修改原目录。
- [x] 运行：`cd packages/nexum-integrations && bun test test/local-skill-source.test.ts`。

### 2.2 GREEN: Implement managed filesystem source

- [x] 修改 `packages/nexum-integrations/src/local-skill-source.ts`，接受单一 `skillRoot`，实现三段目录布局、canonical path、copy/update/remove、文件大小限制、符号链接拒绝和 digest。
- [x] 保持 `SKILL.md` frontmatter 解析结果与 `toolDeclarations` 规范化，源文件只在 scan/refresh/activation 时读取。
- [x] 运行：`cd packages/nexum-integrations && bun test test/local-skill-source.test.ts && bun check`。

### 2.3 Rebuild the Application Registry index

- [x] 修改 `packages/nexum-application/src/skill-registry.ts`，将扫描候选写入 metadata index，提供 global/Session list/get/register/update/refresh/unregister/remove，并保证同 namespace 的 idempotency 与 duplicate conflict。
- [x] 将旧 `skillRoots`/旧 registration records 映射到 `global/builtin` 或 `global/registered`，启动时回填 metadata。
- [x] 在 `packages/nexum-application/test/skill-registry.test.ts` 先写 RED，再验证 restart、refresh、digest、sourceKind、namespace visibility、partial failure rollback。
- [x] 运行：`cd packages/nexum-application && bun test test/skill-registry.test.ts && bun check`。

## Task 3: Session Skill service and catalog

### 3.1 Implement Session-owned Skill runtime

- [x] 修改 `packages/nexum-application/src/session-skill-runtime.ts`，实现 Session private source CRUD、metadata list/get、binding enable/disable/reconcile、initial setup 和 cleanup。
- [x] 每次 mutation 先执行路径/状态校验，再执行 `skill.use`；失败时清理已创建目录和 metadata。
- [x] 在 `packages/nexum-application/test/session-skill-runtime.test.ts` 覆盖：Session A/B 隔离、重复 add、权限拒绝、missing/invalid、digest 更新和失败补偿。
- [x] 运行：`cd packages/nexum-application && bun test test/session-skill-runtime.test.ts`。

### 3.2 Add metadata-only Skill catalog to invocation

- [x] 修改 `packages/nexum-core/src/skill-invocation.ts` 与 prompt pipeline：合并 global metadata 与当前 Session metadata，Session namespace 同 ID 优先；catalog 查询不读取未激活源。
- [x] 激活时根据 owner namespace 读取完整 `SKILL.md`，返回 declarations/digest，但不加载 Provider。
- [x] 在 `packages/nexum-core/test/skill-invocation.test.ts` 先写 RED，再验证 catalog/read separation、private source isolation、explicit/session dedupe、history 不存源文本。
- [x] 运行：`cd packages/nexum-core && bun test test/skill-invocation.test.ts test/coding-loop.test.ts`。

### 3.3 Add Session creation initialization

- [x] 修改 `packages/nexum-application/src/index.ts` 的 `createSession` facade，接收初始 private Skill IDs/source descriptors；基础 `NexumSessionService` 保持只创建 Session record。
- [x] 创建成功前完成 Skill setup；任一失败执行 Session、目录、metadata、binding 的补偿删除。
- [x] 在 Application runtime tests 写 RED/GREEN，验证成功初始化和 all-or-nothing failure。
- [x] 运行：`cd packages/nexum-application && bun test test/runtime.test.ts test/session-skill-runtime.test.ts`。

## Task 4: Lazy Session Tool with Session priority

### 4.1 RED: Prove priority and laziness

- [x] 在 `packages/nexum-application/test/session-tool-runtime.test.ts` 先增加失败测试：Session Tool shadows global same-name definition and execution; unselected Provider is not loaded; Session B cannot call A's binding.
- [x] 运行：`cd packages/nexum-application && bun test test/session-tool-runtime.test.ts`。

### 4.2 GREEN: Change catalog and execution precedence

- [x] 修改 `packages/nexum-application/src/session-tool-runtime.ts`，以 Session binding/name map 覆盖 global definition/name map；catalog 和 execute 使用同一优先级函数。
- [x] Provider 只从 metadata declarations 进入 `provider.load`，Persistence 仅保存 safe binding metadata。
- [x] 修改 `packages/nexum-application/src/local-tools.ts` 的 Runtime Tool composition，拒绝跨 Session crafted request。
- [x] 运行：`cd packages/nexum-application && bun test test/session-tool-runtime.test.ts test/session-tool-runtime.integration.test.ts test/subagent-tools.test.ts`。

### 4.3 Reconcile changed declarations

- [x] 保持 digest/revision reconcile：Skill `A/B/C` 更新为 `A/D` 后，下一次 request active `A/D`、移除 `B/C`。
- [x] 在 integration test 验证 Provider implementation/connection/credential 不进入 persistence。
- [x] 运行：`cd packages/nexum-application && bun test test/session-tool-runtime.integration.test.ts`。

## Task 5: Control surfaces and generated client

### 5.1 Add REST handlers and protocol schemas

- [x] 修改 `packages/nexum-server/src/index.ts`，为 global Skill 与 Session private Skill 提供 add/list/detail/update/refresh/delete，Session create 接受初始 Skill，所有 handler 调用 Application service。
- [x] 统一错误码、trace ID、权限和 idempotency response；不把绝对路径/异常文本放入响应。
- [x] 在 `packages/nexum-server/test/skill-api.test.ts` 写 RED/GREEN，覆盖 CRUD、重复请求、权限、跨 Session、刷新失败、删除失败和事件结果。
- [x] 运行：`cd packages/nexum-server && bun test test/skill-api.test.ts`。

### 5.2 Extend Runtime Tool surface

- [x] 扩展 `skill_registry` 与新增/扩展 Session Skill Tool，使其调用同一个 Application service；read-only 与 mutation 权限分开。
- [x] 在 Application tool tests 验证 tool/API 语义一致、路径不可越界、删除操作受保护。
- [x] 运行：`cd packages/nexum-application && bun test test/local-tools.test.ts test/skill-registry.test.ts`。

### 5.3 Generate client and update docs

- [x] 更新 Protocol/API schemas 和 `packages/nexum-client` 入口，运行 `cd packages/nexum-client && bun run generate`；不得直接编辑生成文件。
- [x] 更新中英文 Skill 文档、Session/Fork 文档和 API module docs，说明目录、metadata-only catalog、lazy Provider、Session priority 和 CRUD。
- [x] 运行：`bun run verify:docs`，再运行 `cd packages/nexum-client && bun check`。

## Task 6: Fork and deletion cascade

### 6.1 Fork private Skill state

- [x] 修改 `packages/nexum-server/src/index.ts` Fork request dependencies，复制 canonical history、Session private Skill directory、metadata、Skill binding 和 Tool binding metadata。
- [x] 修改 `packages/nexum-core/src/subagent-coordinator.ts` fork path，保持子代理 fork 的 Session Skill 继承一致。
- [x] Fork target 重新执行 `skill.use`，不复制 Provider/connection/pending permission/execution/event state。
- [x] 在 Server/Subagent tests 写 RED/GREEN，覆盖独立目录、同名 Session Tool、permission re-evaluation 和 source Session 不变。
- [x] 运行：`cd packages/nexum-server && bun test test/session-api.test.ts test/skill-api.test.ts`；`cd packages/nexum-core && bun test test/subagent-coordinator.test.ts`。

### 6.2 Atomic Fork rollback

- [x] 为 history save、Skill copy、metadata write、binding copy 的每个失败点增加测试，确保 target Session 和所有目标 artifacts 清理，source Session 保持可用。
- [x] 运行对应 Fork focused tests，确认返回稳定 `NEXUM_SESSION_FORK_FAILED`。

### 6.3 Session delete cleanup

- [x] 接入 Session delete cascade，删除 Session private root、metadata、Skill binding 和 Tool binding，不删除 global namespace。
- [x] 更新 file/SQLite/Postgres `atomicDelete` tests，覆盖重复 delete、部分清理失败和其他 Session 隔离。
- [x] 运行各 Persistence adapter tests 与 `packages/nexum-server/test/session-api.test.ts`。

## Task 7: Full verification and closure

- [x] 在变更工作树运行 `openspec validate session-skill-runtime --strict`，并核对 tasks/spec/design/proposal 一致性。
- [x] 在受影响包运行 focused tests；再从仓库根运行 `bun run check` 和 `bun run typecheck:tsc`，不从根运行测试。
- [x] 执行 code-review-spec、backend-reliability 和 verification-before-completion 审计，修复所有必须修复/应该修复项并重新验证。
- [x] 更新 OpenSpec task markers、提交中文 Conventional Commit、合并回 `develop`，确认 integration branch 包含全部提交。
- [x] 归档 OpenSpec change，运行最终验证并审计 global/Session CRUD、metadata-only catalog、lazy Provider、Session Tool priority、Fork 和 delete cascade 的每项证据。


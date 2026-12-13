# Skill 作用域与失效恢复 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让同名 Global/Session Skill 可被明确选择，并让被删除或损坏的 Session Skill 不再把 Coding Loop 变成通用失败。

**Architecture:** 在公共 Skill 引用上增加可选 namespace，并由 ChatSurface、Server、Core 保持该字段贯通；旧客户端无字段时继续使用现有 Session 优先规则。Application Registry 在 owned 查询与 Session reconcile 阶段收敛失效来源，Core 在最终读取边界把文件竞态转换成稳定 Skill 错误。

**Tech Stack:** Bun、TypeScript、Nexum Protocol/Core/Application/ChatSurface、OpenSpec。

---

## Task 1: 作用域引用协议与精确解析

**Task boundary and dispatch:**

- Module-oriented responsibility: Skill contract and explicit invocation path.
- Allowed files: `packages/nexum-protocol/src/index.ts`, `packages/nexum-core/src/skill-invocation.ts`, `packages/nexum-server/src/index.ts`, `packages/nexum-chat-surface/src/chat-surface.tsx`, their focused tests, and generated Client output from `bun run generate`.
- Out of scope: Registry refresh semantics, Session binding persistence, unrelated ChatSurface interaction behavior, and new API routes.
- Dependencies: existing `NexumSkillSummary.namespace`, existing `NexumSkillOwner`, and the current prompt admission validation.
- Dispatch decision: direct main-agent execution. These files form one public contract and overlap through the same reference type; splitting them would create merge-order and generated-output drift risk.
- Focused verification: `bun test test/skill-invocation.test.ts` from `packages/nexum-core`, the relevant Server and ChatSurface tests, and `bun run generate` from `packages/client`.
- Handoff evidence: a diff showing namespace propagation at every boundary, passing focused tests, and generated Client output synchronized with Protocol.

**Files:**

- Modify: `packages/nexum-protocol/src/index.ts` — 给 `NexumSkillReference` 增加可选 `namespace`。
- Modify: `packages/nexum-core/src/skill-invocation.ts` — 让显式引用按 namespace 查找并更新去重键。
- Modify: `packages/nexum-server/src/index.ts` — 校验并透传 namespace。
- Modify: `packages/nexum-chat-surface/src/chat-surface.tsx`、`packages/nexum-chat-surface/src/i18n.ts` — 保留同名作用域候选、显示作用域标签并从 Skill 摘要写入 namespace。
- Test: `packages/nexum-core/test/skill-invocation.test.ts`、`packages/nexum-server/test/server.test.ts`、`packages/nexum-chat-surface/test/skill-suggestions.test.ts`。
- Verify: 本仓库没有 `packages/client` 或 Client 生成脚本；`packages/nexum-client` 直接 re-export Protocol 类型，因此以其 typecheck/test 作为公共类型同步证据，不手改生成文件。

- [x] **Step 1: Write the failing Core test**

扩展 `registryFor` 测试夹具，使 `list()` 返回 Global 摘要、`listFor()` 返回 Session 摘要，并让 `get()` / `getFor()` 返回不同 digest 和文本。增加一个测试同时提交两个同 ID 引用：`namespace: "global"` 期望得到 Global 文本，`namespace: "session"` 期望得到 Session 文本；测试也断言无 namespace 引用仍按旧兼容规则解析。同步把 ChatSurface 建议测试改为断言同名两个作用域都保留。

- [x] **Step 2: Run the focused test and confirm RED**

运行：`cd packages/nexum-core && bun test test/skill-invocation.test.ts`。

预期：新增作用域断言失败，因为当前 `NexumSkillReference` 和 `findSkillSummary` 不读取 namespace，Session 摘要会覆盖 Global 摘要。

- [x] **Step 3: Implement the typed propagation and exact lookup**

在 Protocol/Core 类型中加入 `namespace?: "global" | "session"`；Server 的 `parseSkillReference` 只在字段缺省或值属于两个 namespace 时接受；ChatSurface 的 `selectSkill` 构造 `{ id, name, namespace: skill.namespace, mention }`。Core 对带 namespace 的引用在合并快照中查找完全匹配的摘要，对旧引用保留 Session 优先兼容分支；Global 使用 `registry.get`，Session 使用 `registry.getFor`。

- [x] **Step 4: Run Core and boundary tests**

运行：`cd packages/nexum-core && bun test test/skill-invocation.test.ts`；`cd packages/nexum-server && bun test test/skill-api.test.ts`；运行 ChatSurface 的对应测试。预期所有作用域、旧引用和非法请求断言通过。

- [x] **Step 5: Verify the Client contract**

本仓库不存在 `packages/client`，实际包为 `packages/nexum-client`，且其 `package.json` 没有 `generate` 脚本，源码直接从 `@nexum/protocol` re-export 类型。运行：`cd packages/nexum-client && bun run typecheck && bun test`；记录此前对不存在路径和脚本的尝试结果，不创建或手改生成文件。

## Task 2: 失效 Session Skill 的刷新与读取保护

**Task boundary and dispatch:**

- Module-oriented responsibility: owned Skill source reconciliation and final read error boundary.
- Allowed files: `packages/nexum-application/src/skill-registry.ts`, `packages/nexum-application/src/session-skill-runtime.ts`, `packages/nexum-core/src/skill-invocation.ts`, and their focused tests.
- Out of scope: changing the public namespace field, suggestion ordering, source deletion semantics, persistence schema, or unrelated run error mapping.
- Dependencies: Task 1's `NexumSkillNamespace` reference contract and the existing `refreshFor`, `listFor`, `getFor`, and `reconcileBinding` ports.
- Dispatch decision: direct main-agent execution. Registry refresh, Session binding state, and Core read errors must be changed and reviewed as one recovery chain; separate agents would overlap the shared tests and make failure semantics harder to audit.
- Focused verification: Registry and Session runtime tests from `packages/nexum-application`, Core Skill invocation tests from `packages/nexum-core`.
- Handoff evidence: deleted/invalid owned source becomes unavailable without blocking a normal Prompt, and a read race produces only `skill_not_ready`.

**Files:**

- Modify: `packages/nexum-application/src/skill-registry.ts` — invalid owned candidate 不返回可读取包。
- Modify: `packages/nexum-application/src/session-skill-runtime.ts` — 有 binding 的 reconcile 前刷新 Session 来源。
- Modify: `packages/nexum-core/src/skill-invocation.ts` — 读取 `SKILL.md` 的竞态错误归一化。
- Test: `packages/nexum-application/test/skill-registry.test.ts`、`packages/nexum-application/test/session-skill-runtime.test.ts`、`packages/nexum-core/test/skill-invocation.test.ts`。

- [x] **Step 1: Write the failing Registry and runtime tests**

在 Registry 测试中注册 Session Skill 后删除 managed 目录，直接调用 `getFor(owner, id)`，断言结果不是可读取包；在 runtime 测试中保留 enabled binding、令 `refreshFor` 清理来源，调用 `reconcile` 后断言 binding 为 unavailable，并确认未依赖该 Skill 的 Prompt 不会被阻断。

- [x] **Step 2: Run the focused tests and confirm RED**

运行：`cd packages/nexum-application && bun test test/skill-registry.test.ts test/session-skill-runtime.test.ts`。

预期：Registry 当前仍返回 invalid candidate 的 `read`，runtime 当前没有在 reconcile 前刷新，因此新增断言失败。

- [x] **Step 3: Implement Registry and runtime protection**

在 `getOwned` 完成 source.scan 后检查 `candidate.status === "ready"`，否则返回 `undefined`；在 `reconcile` 发现已有 binding 时先调用 Session owner 的 `refreshFor`，再读取 summaries 并按现有 `reconcileBinding` 更新状态。不要删除源目录，不要改变 Global list 的语义。

- [x] **Step 4: Run application tests and verify recovery**

运行：`cd packages/nexum-application && bun test test/skill-registry.test.ts test/session-skill-runtime.test.ts`。预期删除/invalid 来源被隔离，其他 Global/Session Skill 仍可用，binding 状态稳定为 unavailable。

- [x] **Step 5: Write the failing Core read-race test**

在 Core invocation 测试夹具中提供 ready 摘要和 `read()` 抛出普通 `Error("Skill 文件不存在")` 的包，调用显式引用并断言 Promise 以 `NexumSkillInvocationError`、`code: "skill_not_ready"` 拒绝，错误消息不包含文件系统原文。

- [x] **Step 6: Implement and verify stable read errors**

在 Core 激活边界捕获 `skill.read("SKILL.md")` 的失败并抛出 `NexumSkillInvocationError("skill_not_ready", "Skill 不可读取: ${skillID}", skillID)`；保留 permission 和 not-found 错误的现有路径。运行：`cd packages/nexum-core && bun test test/skill-invocation.test.ts`，预期新增和既有错误测试全部通过。

## Broader verification and handoff

- [x] Run `openspec validate skill-scope-recovery --strict` from the task worktree and fix every validation issue.
- [x] Run `bun run check` from the repository root in the task worktree.
- [x] Run the affected package tests from package directories, then inspect the full diff with `git diff --check` and the code-review-spec checklist.
- [x] Confirm `packages/nexum-client` re-exports the updated Protocol type, no generated Client files exist for this contract, and no generated file was edited manually.

# Full Access Permission Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让“完全访问”模式对所有工具请求免除 Permission Broker 的逐次询问，同时保留明确 deny 和底层执行边界。

**Architecture:** 复用现有的全局 `* / * / allow` 策略作为完全访问标记。Core 在危险资源精确匹配保护之前识别该标记，但仍先执行 deny 判定；普通 action-specific 宽规则继续保持 fail-closed。通过 Core policy 与 Permission Broker 两层回归测试锁定行为。

**Tech Stack:** TypeScript、Bun test、OpenSpec。

---

### Task 1: 完全访问策略回归

**Files:**
- Modify: `packages/nexum-core/test/permission-policy.test.ts`
- Modify: `packages/nexum-core/test/permission.test.ts`
- Modify: `packages/nexum-core/src/permission-policy.ts`

- [ ] **Step 1: Write the failing policy tests**

  增加三个行为断言：全局 `* / * / allow` 放行 `rm -rf /`；全局 `* / * / allow` 放行外部绝对路径；同时存在 deny 时返回 deny。

- [ ] **Step 2: Run the focused test and confirm RED**

  Run: `bun test packages/nexum-core/test/permission-policy.test.ts`

  Expected: the new full-access dangerous/external assertions fail with the现有“危险操作只能由精确匹配的允许规则放行”结果, while the deny assertion remains passing.

- [ ] **Step 3: Implement the minimal policy change**

  在 `evaluateNexumPermissionPolicy` 的 deny 判定之后识别 `action === "*"`、`resource === "*"`、`effect === "allow"`、`scope === "global"` 的规则，并直接返回该规则的 allow decision；不要改变 session deny precedence 或普通 action-specific allow 的危险操作保护。

- [ ] **Step 4: Run focused tests and Permission Broker regression**

  Run: `bun test packages/nexum-core/test/permission-policy.test.ts packages/nexum-core/test/permission.test.ts`

  Expected: all focused policy and broker tests pass, including the existing normal-mode broad allow tests.

- [ ] **Step 5: Run broader verification and review**

  Run: `openspec validate full-access-permissions --strict` and `bun run check`. The focused permission tests and lint must pass; if the repository-wide typecheck is blocked by an unrelated baseline dependency error, record the exact error and verify it is outside this diff.

  Review the full diff against the OpenSpec requirements and the authorization/reliability checklists; record any findings and fix them before marking the task complete.

- [ ] **Step 6: Commit the atomic task**

  Stage only the OpenSpec plan/specs, implementation, and focused tests. Commit with a Chinese full-style message and footer `Refs: OpenSpec full-access-permissions task 1.1-2.2`.

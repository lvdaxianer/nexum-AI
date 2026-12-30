# Dedupe Terminal Status Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 修复同一次 ChatSurface 运行显示两条“运行完成”提示的问题。

**Architecture:** 在 `projectChatEventChanges` 中为 run-level 和 Session-level 终态事件复用一个稳定的 `runID` 条目身份。后到终态事件通过现有 upsert 路径更新条目，`settleRunItems` 继续负责收敛运行内容，不改变协议或后端事件发布。

**Tech Stack:** TypeScript、SolidJS、Bun test、OpenSpec。

---

### Task 1: 终态投影去重

**Files:**
- Modify: `packages/nexum-chat-surface/src/chat-surface.tsx`
- Test: `packages/nexum-chat-surface/test/chat-projection.test.ts`

- [ ] **Step 1: Write the failing tests**

  在现有 ChatSurface 投影测试中加入：`run.settled → session.completed`、`session.completed → run.settled`、失败、取消、同一事件重放、不同 runID 六组断言。每组都检查终态 status item 数量和结果状态。

- [ ] **Step 2: Run focused tests and confirm RED**

  Run: `bun test test/chat-projection.test.ts`

  Expected: 新增的正反顺序测试在当前实现中发现两个不同 ID 的终态项，失败数量断言。

- [ ] **Step 3: Implement the minimal projection fix**

  将 `run.settled` 和四类 Session 终态事件统一通过 `run:<runID>:terminal` 查找/更新。后到事件更新 status、title、content、localTime、eventType；不同 `runID` 仍创建独立条目。

- [ ] **Step 4: Run focused tests and typecheck**

  Run: `bun test test/chat-projection.test.ts` and `bun typecheck` from `packages/nexum-chat-surface`.

  Expected: focused tests and package typecheck pass.

- [ ] **Step 5: Run review and verification gates**

  Run: `openspec validate dedupe-terminal-status --strict` and `bun run lint`. Review the diff against the design and frontend interaction checklist; fix any findings before marking the task complete.

- [ ] **Step 6: Commit the atomic task**

  Stage only the design, OpenSpec artifacts, plan, implementation, and focused tests. Commit with a Chinese full-style bug-fix message and footer `Refs: OpenSpec dedupe-terminal-status task 1.1-2.2`.

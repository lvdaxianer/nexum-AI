# Runtime Phase Observability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让活动 Session 通过 `run.phase` SSE 事件和 state activity 快照持续暴露当前执行阶段，使用户切回会话后立即看到可信进度。

**Architecture:** Core 在已有 Coding Loop 生命周期边界发布稳定 phase 事件；Server 从 EventHub 最新 phase 和 Execution 状态派生安全 activity 快照；ChatSurface 在 Session 切换时先显示本地恢复反馈，再应用 state activity 和有序 SSE phase 更新。Protocol 只传稳定枚举，所有用户可见标签由 ChatSurface 多语言文案表负责。

**Tech Stack:** Bun、TypeScript、Nexum Protocol、SSE/EventHub、SolidJS ChatSurface、Bun test、OpenSpec。

---

### Task 1: Extend the public protocol contract

**Files:**
- Modify: `packages/nexum-protocol/src/index.ts`
- Modify: `packages/nexum-client/src/index.ts` only through generation
- Test: `packages/nexum-protocol/test/protocol.test.ts`

- [ ] **Step 1: Write the failing contract test**

Add assertions that `NEXUM_EVENT_TYPES` contains `run.phase`, the phase enum contains every supported phase, and `NexumSessionState.activity` accepts `executionID`, `phase`, `updatedAt`, and optional `step`.

- [ ] **Step 2: Run the protocol test and verify it fails**

Run `bun test test/protocol.test.ts` from `packages/nexum-protocol`. Expected: failure because `run.phase` and the activity contract are absent.

- [ ] **Step 3: Implement the minimal protocol types**

Add `NEXUM_RUN_PHASES`, `NexumRunPhase`, `NexumRunPhaseEventData`, and `NexumRunActivity` next to the existing runtime event types; add `run.phase` to `NEXUM_EVENT_TYPES`; add optional `activity?: NexumRunActivity` to `NexumSessionState`.

- [ ] **Step 4: Regenerate the client and rerun the focused test**

Run `bun run generate` from `packages/nexum-client`, then `bun test test/protocol.test.ts` from `packages/nexum-protocol`. Expected: PASS.

- [ ] **Step 5: Commit**

Run `git add packages/nexum-protocol packages/nexum-client` and commit with `feat(protocol): expose runtime phase activity`.

### Task 2: Publish phases from Core

**Files:**
- Modify: `packages/nexum-core/src/index.ts`
- Test: `packages/nexum-core/test/coding-loop.test.ts`

- [ ] **Step 1: Write the failing phase-order test**

Use the existing real Coding Loop fixture and collect EventSink events. Assert a model step includes `preparing`, `waiting_model`, and `settling`; a reasoning/text response includes `streaming_reasoning`/`streaming_text`; and a tool path includes `waiting_tool` and `running_tool` before `tool.result`.

- [ ] **Step 2: Run the focused Core test and verify it fails**

Run `bun test test/coding-loop.test.ts` from `packages/nexum-core`. Expected: the new phase assertions fail while existing lifecycle assertions remain green.

- [ ] **Step 3: Implement one phase publisher**

Add a local publisher that emits `run.phase` with `executionID`, `phase`, and optional step. Keep the data safe and make the publisher fail-open for observability errors. Call it at the existing step/model/tool/retry/settlement boundaries without changing control flow.

- [ ] **Step 4: Verify Core phase ordering**

Run the focused test again and then `bun test test/run-lifecycle.test.ts test/coding-loop.test.ts` from `packages/nexum-core`. Expected: PASS with phase events ordered before their corresponding business events.

- [ ] **Step 5: Commit**

Run `git add packages/nexum-core` and commit with `feat(core): publish runtime phase events`.

### Task 3: Return current activity from Server state

**Files:**
- Modify: `packages/nexum-server/src/index.ts`
- Test: `packages/nexum-server/test/protocol-v1.test.ts`

- [ ] **Step 1: Write the failing Server state test**

Publish a `run.phase` event for a running execution, request `/state`, and assert the response contains the same `activity`. Add idle/terminal assertions that no active activity is returned.

- [ ] **Step 2: Run the focused Server test and verify it fails**

Run `bun test test/protocol-v1.test.ts` from `packages/nexum-server`. Expected: activity assertions fail because state has no activity field.

- [ ] **Step 3: Implement safe activity derivation**

Read the latest bounded EventHub history for the Session, find the latest `run.phase` for an execution that is still active, validate the phase against the protocol enum, and include it in `NexumSessionState`. Do not expose raw event data or alter Session status.

- [ ] **Step 4: Verify running, idle, and terminal state**

Run `bun test test/protocol-v1.test.ts test/transport-recovery-api.test.ts` from `packages/nexum-server`. Expected: PASS.

- [ ] **Step 5: Commit**

Run `git add packages/nexum-server` and commit with `feat(server): restore current runtime activity`.

### Task 4: Project activity and immediate recovery feedback in ChatSurface

**Files:**
- Modify: `packages/nexum-chat-surface/src/chat-surface.tsx`
- Modify: `packages/nexum-chat-surface/src/i18n.ts`
- Modify: `packages/nexum-chat-surface/src/styles.css` only if the existing status styles cannot express the state
- Test: `packages/nexum-chat-surface/test/chat-projection.test.ts`
- Test: `packages/nexum-chat-surface/test/event-recovery.test.ts`

- [ ] **Step 1: Write failing projection tests**

Assert that a state activity snapshot and a `run.phase` event produce the expected localized status, that an unknown phase does not erase a known phase, and that Session change starts with an immediate recovery status before asynchronous loading resolves.

- [ ] **Step 2: Run the focused ChatSurface tests and verify they fail**

Run `bun test test/chat-projection.test.ts test/event-recovery.test.ts` from `packages/nexum-chat-surface`. Expected: the new projection assertions fail.

- [ ] **Step 3: Implement activity projection**

Add a typed phase signal, local recovery copy, phase-to-copy mapping for zh-CN/en-US/ja-JP, state application, and `run.phase` event handling. Preserve existing permission/question precedence and terminal behavior.

- [ ] **Step 4: Verify reconnect and unknown-phase behavior**

Run the two focused tests again. Expected: PASS, with existing event ordering and recovery tests unchanged.

- [ ] **Step 5: Commit**

Run `git add packages/nexum-chat-surface` and commit with `feat(chat-surface): show runtime phase during recovery`.

### Task 5: Synchronize multilingual documentation

**Files:**
- Modify: `docs/capabilities/events.md`
- Modify: `docs/capabilities/events.zh-CN.md`
- Modify: `docs/capabilities/events.zh-TW.md`
- Modify: `docs/capabilities/events.ja-JP.md`
- Modify: `docs/capabilities/events.ko-KR.md`
- Modify: `docs/capabilities/events.es.md`
- Modify: `docs/capabilities/events.pt-BR.md`
- Modify: related session/runtime module docs if their event/state contract tables omit the new phase

- [ ] **Step 1: Add the same phase contract to every locale**

Document the `run.phase` data shape, all phase values, state activity snapshot, and the reconnect rule that clients show recovery immediately and then apply the snapshot before waiting for a new model chunk.

- [ ] **Step 2: Check locale parity**

Run a script or `rg` comparison to confirm every locale contains `run.phase`, `activity`, and the complete phase list, with translated prose and unchanged protocol identifiers.

- [ ] **Step 3: Commit**

Run `git add docs` and commit with `docs(events): document runtime phase observability`.

### Task 6: Full verification and audit

**Files:**
- Modify: `openspec/changes/runtime-phase-observability/tasks.md`
- Create: `docs/superpowers/audits/2026-12-27-runtime-phase-observability-t1-audit.md`

- [ ] **Step 1: Run package-focused verification**

Run the affected package test commands from their package directories, plus `bun run generate` from `packages/nexum-client` if the protocol changed.

- [ ] **Step 2: Run repository verification**

Run `bun run check` from the repository root and `openspec validate runtime-phase-observability --strict` from the worktree.

- [ ] **Step 3: Run implementation verification**

Use `openspec instructions verify --change runtime-phase-observability --json` and record completeness, correctness, and coherence findings in the audit file.

- [ ] **Step 4: Mark tasks and audit**

Mark every completed OpenSpec task, resolve all critical review findings, and document test commands and results in the audit file before integration.

- [ ] **Step 5: Commit**

Commit the final task markers and audit with `chore(runtime): close phase observability task`.

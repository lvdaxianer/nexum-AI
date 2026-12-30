# Goal Completion Boundary Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent ordinary questions from entering an endless GoalRun continuation loop and freeze task timing at every non-continuable terminal state.

**Architecture:** Keep Goal mode as the permission/autonomy policy. Add an admission-level boundary in Core so only persistent Goals or existing orchestration plans with acceptance criteria enter the supervisor; plain questions finish normally. Keep timer lifecycle in ChatSurface and convert non-continuable recovery events to a final timing snapshot.

**Tech Stack:** TypeScript, Bun test, Nexum Core, Nexum ChatSurface, OpenSpec.

---

### Task 1: Core completion boundary

**Files:**
- Modify: `packages/nexum-core/src/index.ts`
- Modify: `packages/nexum-core/src/goal-run.ts` if provisional criteria helper needs a named boundary
- Test: `packages/nexum-core/test/goal-supervisor-runtime.test.ts`
- Test: `packages/nexum-core/test/goal-admission.test.ts`

- [ ] Write a failing test for Goal mode factual Question without a persistent Goal: the model emits an answer, the Session completes, only one model call occurs, and no `goal.decision` or recovery continuation is appended.
- [ ] Run `cd packages/nexum-core && bun test test/goal-supervisor-runtime.test.ts test/goal-admission.test.ts` and confirm the new test fails because an empty GoalRun is currently supervised.
- [ ] Add the smallest admission boundary that distinguishes a persistent Goal or orchestration plan with criteria from a plain Question; do not use model prose as verification evidence.
- [ ] Preserve existing strict behavior for active persistent Goals, explicit criteria, pending orchestration, and verifier failures.
- [ ] Re-run the focused Core tests and confirm all pass.

### Task 2: Timer terminal-state convergence

**Files:**
- Modify: `packages/nexum-chat-surface/src/runtime-phase.ts`
- Test: `packages/nexum-chat-surface/test/task-timing.test.ts`

- [ ] Write a failing test for a `run.settled` non-continuable failure/recovery event and assert the timing becomes `final` with a fixed `taskElapsedMs`.
- [ ] Run `cd packages/nexum-chat-surface && bun test test/task-timing.test.ts` and confirm the timer remains dynamic before the fix.
- [ ] Convert only non-continuable outcomes to a final timing snapshot in the runtime-phase mapping; keep recoverable waiting dynamic.
- [ ] Re-run the focused ChatSurface timing tests and confirm all pass.

### Task 3: Verification and documentation gates

**Files:**
- Modify: `openspec/changes/goal-completion-boundary/tasks.md`
- Modify: `openspec/specs/goal-mode/spec.md` via OpenSpec sync
- Modify: `openspec/specs/task-duration/spec.md` via OpenSpec sync

- [ ] Run `openspec validate --change goal-completion-boundary`.
- [ ] Run the affected package tests and `bun run check` from the repository root.
- [ ] Review the diff against the design and the two delta specs; fix any gaps.
- [ ] Mark completed OpenSpec tasks, commit with a conventional message, merge into `develop`, verify ancestry, and perform the worktree closure checks.

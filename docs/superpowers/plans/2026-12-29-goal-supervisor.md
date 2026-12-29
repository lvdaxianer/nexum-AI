# Goal Supervisor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Goal mode continue the same user objective until a supervisor accepts verification evidence, instead of treating one model response as final completion.

**Architecture:** Add a deterministic Goal Supervisor at the Coding Loop terminal boundary. A GoalRun is created from the admitted user prompt, receives frozen criteria from explicit Goal data or structured planning, and records decisions/evidence as durable execution-journal facts. The model executes and proposes progress; Runtime collects facts; verifiers produce evidence; only the Supervisor may authorize `session.completed`.

**Tech Stack:** Bun, TypeScript, `@nexum/core`, execution journal persistence, requirement-orchestration plugin, SolidJS ChatSurface, Bun tests.

---

## Scope and invariants

- Preserve normal-mode behavior.
- Do not use model text as completion evidence.
- Reuse the original admitted prompt and execution identity for every continuation.
- Make continuation admission idempotent across duplicate events and process recovery.
- Keep Goal mode permission/question automation unchanged.
- Do not add a second concurrent execution loop for the same Session.

## Planned file map

- `packages/nexum-core/src/goal-run.ts`: GoalRun facts, criteria/evidence provenance, and replay types.
- `packages/nexum-core/src/goal-supervisor.ts`: deterministic observation and decision policy.
- `packages/nexum-core/src/index.ts`: terminal-gate and recovery integration; journal fact exports.
- `packages/nexum-core/test/goal-supervisor.test.ts`: decision and no-progress tests.
- `packages/nexum-core/test/run-lifecycle.test.ts`: terminal blocking and automatic continuation tests.
- `packages/nexum-core/test/execution-recovery.test.ts`: recovery identity and duplicate-admission tests.
- `packages/nexum-application/src/index.ts`: supervisor composition and orchestration/child observations.
- `packages/nexum-application/src/orchestration-executor.ts`: expose durable orchestration facts needed by the supervisor.
- `packages/nexum-application/test/runtime.test.ts`: end-to-end goal-mode continuation and recovery tests.
- `packages/nexum-core/src/goal-verification.ts`: route explicit Goal verification through the Supervisor decision.
- `packages/nexum-builtin-plugins/src/requirement-orchestration/index.ts`: preserve and expose planner criteria as frozen inputs.
- `packages/nexum-builtin-plugins/test/requirement-orchestration.test.ts`: criteria provenance and persistence tests.
- `packages/nexum-chat-surface/src/chat-status.ts`: map supervisor states to user-visible runtime states.
- `packages/nexum-chat-surface/src/chat-surface.tsx`: show phase completion versus goal completion and recovery states.
- `packages/nexum-chat-surface/src/i18n.ts`: localized supervisor status text.
- `packages/nexum-chat-surface/test/chat-projection.test.ts`: projection tests for continuing/checking/attention states.
- `packages/nexum-chat-surface/test/task-timing.test.ts`: one task timer across automatic continuations.
- `openspec/changes/goal-supervisor/`: durable proposal, design, delta spec, and task checklist.

## Tasks

### Task 1: Define the GoalRun and Supervisor decision contract

Files: `packages/nexum-core/src/goal-run.ts`, `packages/nexum-core/src/goal-supervisor.ts`, `packages/nexum-core/src/index.ts`, `packages/nexum-core/test/goal-supervisor.test.ts`.

- [ ] Write failing tests proving that an admitted prompt becomes the immutable objective, incomplete criteria produce `continue`, verified evidence produces `completed`, and unchanged observation increments `noProgressCount`.
- [ ] Run `cd packages/nexum-core && bun test test/goal-supervisor.test.ts`; confirm RED is caused by missing Supervisor behavior.
- [ ] Add the minimal types for objective/criteria/evidence provenance, observation snapshots, and `GoalDecision`.
- [ ] Implement deterministic decision precedence: cancel/block, pending work, incomplete verification, recoverable failure, verified completion, no-progress attention.
- [ ] Run the focused test again and confirm GREEN.
- [ ] Review the diff against `code-review-spec` and keep comments/JSDoc in Chinese where added.

### Task 2: Persist and replay GoalRun decisions through the execution journal

Files: `packages/nexum-core/src/index.ts`, `packages/nexum-persistence/src/execution-journal-store.ts`, `packages/nexum-persistence-sqlite/src/execution-journal-store.ts`, `packages/nexum-persistence-postgres/src/execution-journal-store.ts`, corresponding persistence tests.

- [ ] Write failing tests proving `goal.started`, `goal.criteria.frozen`, `goal.decision`, and `goal.evidence.recorded` facts replay to the same GoalRun after a new Runtime instance is created.
- [ ] Run the affected persistence tests and verify RED.
- [ ] Extend the journal fact union and validation with the minimal goal facts; keep the journal append idempotent by `journalID`.
- [ ] Implement GoalRun replay from journal facts without persisting derivable aggregate state as duplicated events.
- [ ] Add Session deletion cleanup coverage for goal facts.
- [ ] Run `cd packages/nexum-persistence && bun test` and the SQLite/Postgres package tests relevant to execution journals.

### Task 3: Create GoalRun at prompt admission and freeze criteria

Files: `packages/nexum-core/src/index.ts`, `packages/nexum-application/src/index.ts`, `packages/nexum-builtin-plugins/src/requirement-orchestration/index.ts`, `packages/nexum-builtin-plugins/test/requirement-orchestration.test.ts`.

- [ ] Write failing tests proving goal mode records the original user prompt, does not replace it with a model summary, and retries the same prompt without creating a second GoalRun.
- [ ] Run focused Core/Application/plugin tests and verify RED.
- [ ] Use explicit Goal criteria first, orchestration acceptance criteria second, and planner-generated provisional criteria only when neither exists.
- [ ] Persist criteria provenance and never treat planner output as verification evidence.
- [ ] Preserve the existing requirement-orchestration plan and attach its task/delegation IDs to the GoalRun observation.
- [ ] Run focused tests and confirm GREEN.

### Task 4: Gate terminal completion and schedule automatic continuation

Files: `packages/nexum-core/src/index.ts`, `packages/nexum-core/src/goal-verification.ts`, `packages/nexum-core/test/run-lifecycle.test.ts`, `packages/nexum-core/test/execution-recovery.test.ts`, `packages/nexum-application/src/index.ts`, `packages/nexum-application/test/runtime.test.ts`.

- [ ] Write failing tests where the model emits a completed response while T5–T8-style criteria remain incomplete; assert no `session.completed` event is published and a continuation is admitted automatically.
- [ ] Add tests for verified completion, cancellation, unrecoverable failure, duplicate wakeups, restart recovery, and no-progress `needs_attention`.
- [ ] Run focused tests and verify RED.
- [ ] Invoke GoalSupervisor from the existing `beforeTerminal` boundary.
- [ ] On `continue`/`recover`, publish caller-safe recovery state, persist the decision, and call the existing `scheduleGoalRecovery`/`continueStart` path with the same GoalRun identity.
- [ ] On `completed`, require non-empty verification evidence before publishing the terminal Session event.
- [ ] Ensure `withSubagentDrain` and orchestration settlement use the Supervisor decision instead of independently closing or completing the parent.
- [ ] Run focused Core and Application tests and confirm GREEN.

### Task 5: Project orchestration and verification evidence

Files: `packages/nexum-application/src/orchestration-executor.ts`, `packages/nexum-application/src/subagent-runtime.ts`, `packages/nexum-core/src/goal-verification.ts`, related tests.

- [ ] Write failing tests for pending delegation, completed delegation with evidence, failed delegation, and parent synthesis after all children settle.
- [ ] Run the focused tests and verify RED.
- [ ] Map durable worker settlement, child status, deliverables, test results, and workspace evidence into Supervisor observations.
- [ ] Keep parent and child GoalRun identities separate while preserving parent wakeup identity.
- [ ] Distinguish recoverable child failure from blocked parent completion.
- [ ] Run the Application orchestration and subagent test suites.

### Task 6: Expose reliable long-running status in ChatSurface

Files: `packages/nexum-chat-surface/src/chat-status.ts`, `packages/nexum-chat-surface/src/chat-surface.tsx`, `packages/nexum-chat-surface/src/i18n.ts`, related tests.

- [ ] Write failing projection tests proving `recovery_waiting`/Supervisor continuation is not rendered as final completion and does not offer a manual Continue action for Goal mode.
- [ ] Run focused ChatSurface tests and verify RED.
- [ ] Add semantic states for checking, continuing, recovering, needs attention, and verified completion.
- [ ] Keep the original task timer running across automatic continuations.
- [ ] Preserve actionable retry/cancel context for attention and blocked states.
- [ ] Verify keyboard, screen-reader status announcement, slow-network, repeated-event, refresh, and reconnect behavior.
- [ ] Run `cd packages/nexum-chat-surface && bun test` and `bun typecheck`.

### Task 7: Update specifications and complete verification gates

Files: `openspec/changes/goal-supervisor/`, `openspec/specs/goal-mode/spec.md`, relevant README/API docs, review evidence.

- [ ] Write the OpenSpec proposal, design, delta spec, and task checklist; validate with `openspec validate goal-supervisor --strict`.
- [ ] Update the goal-mode contract to state that ordinary model completion is only a checkpoint and Supervisor approval is required for Session completion.
- [ ] Run Core, Application, Persistence, Builtin Plugin, and ChatSurface focused tests.
- [ ] Run `bun run check` from the repository root and package-level `bun run typecheck:tsc` where applicable.
- [ ] Run OpenSpec verification, plan-implementation consistency audit, `code-review-spec`, backend reliability review, frontend interaction review, project-hygiene secret/artifact check, and per-task audit.
- [ ] Mark each OpenSpec task immediately after its audit passes and create the required atomic commit using `commit --style=full`.

## Acceptance scenarios

1. Goal mode with an incomplete structured task never publishes `session.completed` after the first model response.
2. The same Session is automatically resumed with the original prompt and frozen criteria.
3. Pending child work blocks parent completion until every required child has a terminal evidence-bearing result.
4. A configured verifier returning `passed` with evidence allows exactly one completed terminal event.
5. A verifier returning `incomplete` keeps the GoalRun active and schedules continuation.
6. Cancellation and unrecoverable failure stop continuation and expose a caller-safe terminal state.
7. Process restart replays the active GoalRun and resumes it without duplicate GoalRun or duplicate continuation.
8. Repeated identical observations eventually enter `needs_attention` instead of looping forever.
9. Normal mode remains unchanged.
10. ChatSurface distinguishes “阶段完成/继续推进” from “目标已验收完成”.

## Verification commands

- `cd packages/nexum-core && bun test test/goal-supervisor.test.ts test/run-lifecycle.test.ts test/execution-recovery.test.ts`
- `cd packages/nexum-application && bun test test/runtime.test.ts test/orchestration-executor.test.ts`
- `cd packages/nexum-builtin-plugins && bun test test/requirement-orchestration.test.ts`
- `cd packages/nexum-chat-surface && bun test test/chat-projection.test.ts test/task-timing.test.ts && bun typecheck`
- `openspec validate goal-supervisor --strict`
- `bun run check`

## Risks and assumptions

- Planner-generated criteria are provisional obligations, not completion evidence.
- Generic tasks without a reliable verifier may remain `needs_attention`; the Runtime must not invent success.
- Automatic continuation is bounded by durable no-progress detection and existing recovery limits.
- This change modifies Goal mode behavior but preserves the public permission and Question safety boundaries.

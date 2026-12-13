# Skill scope recovery Task 2 audit

Date: 2026-12-13
Task: 2. 失效 Session Skill 的刷新与读取保护
Branch: `fixes/✅BUG-214-T2--修复技能失效`

## Scope

- Registry owned lookup rejects a scanned Session Skill whose source is no longer ready.
- Session binding reconciliation refreshes owned sources before deriving binding status.
- Core converts a `SKILL.md` read race into the stable `skill_not_ready` error.
- No public Protocol, Server `HttpApi`, persistence schema, source deletion behavior, or unrelated run-error mapping was changed.

## RED/GREEN evidence

The three new regression tests were first run against the pre-change code and failed for the intended reasons:

- stale `getFor` returned an invalid candidate with a `read` function;
- `reconcile` did not call `refreshFor`, so the binding stayed enabled;
- a read failure escaped as the raw `Error("Skill 文件不存在")`.

After the implementation, the focused tests passed:

- `packages/nexum-application/test/skill-registry.test.ts`: 1 new test passed;
- `packages/nexum-application/test/session-skill-runtime.test.ts`: 1 new test passed;
- `packages/nexum-core/test/skill-invocation.test.ts`: 1 new test passed;
- full `packages/nexum-application`: 116 passed, 0 failed;
- Core Skill invocation suite: 11 passed, 0 failed;
- `packages/nexum-core` typecheck: passed;
- `packages/nexum-server/test/skill-api.test.ts`: 12 passed, 0 failed;
- repository `bun run check`: passed (lint and 16 package typechecks);
- `openspec validate skill-scope-recovery --strict`: passed;
- `git diff --check`: passed.

The full Core suite reported one reproducible failure in the pre-existing
`test/subagent-coordinator.test.ts` case `allows five parallel one-shot children with the default capacity`.
Its stack is confined to `subagent-coordinator.ts` and no file in that subsystem is changed by this task.
The changed Core Skill suite and package typecheck pass independently.

## Code review

- Registry and runtime changes form one recovery chain: refresh first, derive unavailable binding state second, and only then attempt final package lookup.
- The final `read(SKILL.md)` boundary catches only the file-read operation and emits a stable domain error without exposing filesystem text.
- Existing permission, not-found, and explicit namespace resolution paths remain unchanged.
- No generated client file was edited; the public contract remains covered by Task 1 evidence.

Result: no blocking findings.

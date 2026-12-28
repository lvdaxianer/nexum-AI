# Design

## Context

See `proposal.md` for the motivation. Core already invokes one `NexumLoopHookPort` at `prompt.received` and resolves the dynamic Tool catalog afterwards. Application currently builds that port only from Plugin Hooks plus orchestration handling, while Craft passes a host Hook through an untyped extra option.

## Goals / Non-Goals

**Goals:**

- Make the host Hook a typed `NexumRuntimeOptions` capability.
- Preserve existing orchestration validation/submission and Plugin Hook behavior.
- Combine Plugin and host runtime messages deterministically.
- Prove the complete prompt-to-tool-catalog behavior with a real Application test.
- Produce locally verified source changes ready to merge; publishing is out of scope for this task.

**Non-Goals:**

- Do not modify the share Tool implementation or make it permanently visible.
- Do not change the Core Loop Hook protocol or HTTP API.
- Do not introduce a feature flag for this compatibility fix.
- Do not alter Plugin Hook priority, activation, or failure isolation.

## Decisions

### 1. Compose at the Application Runtime boundary

Add `loopHooks?: NexumLoopHookPort` to `NexumRuntimeOptions` and keep the single Core-facing Hook port in `createEmbeddedRuntime`. This preserves the existing dependency direction and avoids making Core know about host-versus-Plugin ownership.

Alternative rejected: register the host Hook as a fake Plugin. That would incorrectly couple product state to Plugin activation and would make the host gate subject to Plugin permission/activation semantics.

### 2. Run the host Hook before the Plugin Hook and merge messages explicitly

The composed `run` calls the host Hook first, then the Plugin Runtime Hook. The returned object keeps Plugin fields as the base and lets defined host fields override them, while `runtimeMessages` is explicitly concatenated as Plugin messages followed by host messages. The existing orchestration context is still attached before Plugin processing, and orchestration plan validation/submission remains in the Application layer.

Alternative rejected: merge only one result or let array spread overwrite `runtimeMessages`; either loses one extension's runtime context.

### 3. Test through the Application catalog boundary

The regression test will use a real embedded Runtime and a resolver whose visibility depends on host Hook state. It will invoke the exposed combined Hook for `prompt.received`, then resolve the Session catalog and assert the gated Tool appears only after an explicit share request. This catches the original integration failure rather than testing the gate in isolation.

## Risks / Trade-offs

- [Hook ordering] Host logic now runs before Plugin logic and can affect shared external state → document and test the deterministic order; keep message order explicit.
- [Host Hook failure] A rejected host Hook is handled by Core's existing loop-hook isolation path → no new authorization bypass is introduced, and the share resolver remains fail-closed when its decision is absent.
- [Release follow-up] The fix is not visible to an installed Craft package until a later release is published and installed → leave Craft dependency and process state unchanged in this task.

## Migration Plan

1. Add the typed option and composition regression test in the task worktree.
2. Run focused tests, package checks, and the local package build.
3. Merge the verified source change into `develop`.

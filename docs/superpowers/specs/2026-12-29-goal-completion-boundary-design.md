# Goal Completion Boundary Design

## Decision

Goal mode is an execution policy, not proof that every Prompt is a persistent Goal. The runtime uses an explicit persistent Goal when one exists; otherwise it classifies the admitted Prompt once as an information Question, executable objective, or ambiguous request. Only an executable objective with provisional criteria enters the automatic GoalRun supervisor. Ambiguous requests fail closed to the current answer and do not trigger an unbounded continuation loop.

The classifier is an admission hint, not verification evidence. Verification evidence continues to come from the configured verifier, tool results, tests, health checks, files, and child settlement facts. For a plain Question, the requested deliverable is the answer itself, so the lack of a business verifier is not an incomplete Goal.

## State Flow

```text
Prompt admission
  ├─ active persistent Goal     -> supervised GoalRun
  ├─ executable objective       -> provisional criteria + supervised GoalRun
  ├─ information Question       -> normal run -> terminal answer
  └─ ambiguous                  -> normal run -> terminal answer

Terminal event
  ├─ completed / failed / cancelled / timeout -> freeze timer
  ├─ recovery with continuation                -> keep timer dynamic
  └─ recovery without continuation             -> freeze timer
```

## Safety Boundaries

- No keyword-only heuristic is used as final acceptance.
- A missing verifier cannot create an automatic retry loop for a plain Question.
- Existing persistent Goals, explicit criteria, pending children, and failed verification retain strict supervision.
- Task elapsed time is derived from the first terminal event and cannot be overwritten by a later stale waiting snapshot.

## Verification

- Core regression tests exercise a goal-mode factual Question with no persistent Goal and assert one model call, no `goal.decision`, and a completed Session.
- Existing supervised Goal tests continue to assert continuation until verification passes and stopping on unrecoverable failure.
- ChatSurface timing tests assert that non-continuable failure freezes elapsed time and that recoverable waiting still ticks.

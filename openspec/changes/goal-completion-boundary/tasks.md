# Tasks

## Core completion boundary

- [x] Add a regression test proving a plain Question in Goal mode completes without supervisor continuation.
- [x] Implement the admission-level distinction between supervised objectives and plain Questions.
- [x] Preserve strict continuation for persistent Goals and incomplete executable objectives.

## Timer terminal-state convergence

- [x] Add a regression test proving non-continuable outcomes freeze task timing.
- [x] Freeze timing on completed, failed, cancelled, timeout, and non-continuable recovery outcomes.
- [x] Preserve dynamic timing for recoverable waiting.

## Verification

- [x] Validate the OpenSpec change.
- [x] Run focused tests and repository checks.
- [ ] Review, commit, merge to `develop`, and close the task worktree.

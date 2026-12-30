# Tasks

## 1. Root cause and regression

- [x] 1.1 Reproduce the recovery-state reconciliation boundary and add a failing status decision test

## 2. Implementation

- [x] 2.1 Allow local `recovering` to adopt `idle`, `running`, or terminal Session snapshots
- [x] 2.2 Keep ordinary running-state reconciliation protection unchanged

## 3. Verification and delivery

- [x] 3.1 Run the affected ChatSurface status/runtime/task tests and build the package
- [ ] 3.2 Run OpenSpec validation, review the diff, commit, merge to `develop`, and archive the change

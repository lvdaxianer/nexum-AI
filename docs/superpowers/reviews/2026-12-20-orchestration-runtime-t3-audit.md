# Orchestration Runtime T3 Audit

## Task boundary

T3 covers durable plan/delegation lifecycle state, child receipt recovery, workspace integration/cleanup adapters, Runtime restart recovery, and Session deletion cleanup. It does not change the underlying Git/filesystem workspace providers or introduce automatic merge into the parent branch.

## Implementation evidence

- `NexumOrchestrationStore` is the snapshot source of truth with atomic `planID + fingerprint` claims.
- File and memory stores are available through the default persistence composition; File writes use temp-file plus rename with mode `0600`.
- SQLite and PostgreSQL persist orchestration snapshots in the `orchestration` namespace and execution journal events in the `execution-journal` namespace.
- Executor recovery hydrates snapshots, reattaches collectors for child receipts, retries interrupted running delegations with the stable idempotency key, and single-flights concurrent recovery calls.
- Workspace changes remain owned by `NexumSubagentCoordinator`; the executor only validates the delegation and records the resulting workspace lifecycle projection.
- Session deletion cancels active orchestration observers, removes the snapshot/journal records, and prevents late child results from recreating the deleted plan.
- SQLite atomic Session deletion also removes session-bound workspace attempt/workspace records before the lifecycle snapshot can be reloaded.
- Journal writes are best-effort audit events; snapshot state is authoritative for recovery, so journal failure does not turn an already-started child into a failed submit.

## Verification

- Application package tests: 172 passed, 0 failed.
- Orchestration executor focused tests: 17 passed, 0 failed.
- Persistence package tests: 76 passed, 0 failed.
- SQLite persistence/orchestration tests: 16 passed, 0 failed.
- Core, Application, Persistence, SQLite, and PostgreSQL typechecks passed.
- Root `bun run check`: 17/17 package typechecks and lint passed after synchronizing Protocol journal event types.
- OpenSpec strict validation: passed.
- `git diff --check`: passed.
- Browser verification: the live workbench showed `Plugin 推理 · requirement-orchestration` returning `shouldDecompose=true`, followed by Runtime starting `notif-backend` and `notif-frontend`; the UI reported `子代理已启动 / 2 运行中`.

## Review disposition

Two independent reviews identified recovery, workspace persistence, deletion, and database journal gaps. The blocking findings were fixed and regression tests were added for workspace restart state, Session deletion, interrupted receipt retry, late child results, and concurrent recovery. Remaining cross-runtime CAS/lease hardening is outside this T3 snapshot contract; the executor relies on process-local Session ownership and Coordinator idempotency as required by the current runtime model.

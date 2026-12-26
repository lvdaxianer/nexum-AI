# Spec Delta

## ADDED Requirements

### Requirement: Interaction snapshots SHALL distinguish replyable and recovery-required requests

The interaction snapshot used by browser refresh and transport recovery SHALL preserve a stable request identity and SHALL distinguish `pending` requests that can still be replied to from records that require runtime recovery.

#### Scenario: Snapshot contains a live pending interaction

- **WHEN** the runtime is still waiting for a Permission or Question reply
- **THEN** the snapshot returns the stable request ID with status `pending` and enough safe request data for the client to render the reply controls

#### Scenario: Snapshot contains an interaction without a live waiter

- **WHEN** a persisted interaction cannot be resumed by the current runtime
- **THEN** the snapshot returns its recovery status and the client can distinguish it from a replyable pending interaction

#### Scenario: Reply uses the restored request identity

- **WHEN** a client replies to a `pending` interaction after browser refresh
- **THEN** the runtime routes the reply using the same request ID and preserves its existing idempotent result behavior

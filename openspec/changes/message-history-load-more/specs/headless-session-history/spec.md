# Spec Delta

## ADDED Requirements

### Requirement: History pagination SHALL support explicit continuation controls

The existing bounded history response SHALL provide enough information for a client to expose an explicit continuation control without fetching unbounded history. Clients SHALL use `hasMore`, `nextBefore`, and `snapshotID` to request the adjacent older page and SHALL treat snapshot-expiry errors as a fresh-history recovery.

#### Scenario: Continue from a history page

- **WHEN** a client receives `hasMore: true` and a `nextBefore` cursor
- **THEN** it can request the immediately older page with the same snapshot and a bounded limit without repeating the current page

#### Scenario: Stop at the oldest message

- **WHEN** a history response reports `hasMore: false`
- **THEN** the client does not expose another continuation action

#### Scenario: Recover an expired continuation

- **WHEN** a continuation request returns the stable history snapshot-expired error
- **THEN** the client discards the stale cursor and reloads the latest bounded history page without losing the already rendered conversation

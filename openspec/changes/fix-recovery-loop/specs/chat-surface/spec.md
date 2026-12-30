# Spec Delta

## ADDED Requirements

### Requirement: ChatSurface SHALL reconcile recovery snapshots

When ChatSurface is locally in `recovering`, it SHALL accept the latest Session snapshot even when the backend Session status is `idle` or `running`, then derive the visible status and controls from that snapshot. Ordinary non-recovering states SHALL retain the existing terminal-state protection.

#### Scenario: Recovery settles to idle

- **WHEN** a recovery notice has put ChatSurface into `recovering` and the next Session snapshot is `idle`
- **THEN** ChatSurface leaves the recovery state and reflects the idle Session instead of remaining in `recovering`

#### Scenario: Recovery resumes a run

- **WHEN** a recovery notice has put ChatSurface into `recovering` and the next Session snapshot is `running`
- **THEN** ChatSurface adopts the running snapshot and renders the active runtime state

#### Scenario: Ordinary running state is protected

- **WHEN** ChatSurface is `running` and a reconciliation snapshot reports `idle`
- **THEN** the reconciliation does not overwrite the active local state unless an explicit terminal event or normal state application handles it

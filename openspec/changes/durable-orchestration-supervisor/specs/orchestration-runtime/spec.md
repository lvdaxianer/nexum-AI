# Spec Delta

## ADDED Requirements

### Requirement: Orchestration completion SHALL be gated by the Run barrier

Runtime SHALL NOT map completion of the parent Coding Loop step or model response directly to orchestration completion. Parent execution MAY finish a turn while the associated Run remains waiting, recovering or cancelling.

#### Scenario: Parent loop returns while child dispatches are active

- **WHEN** parent Coding Loop returns `completed` but an associated delegation is still running
- **THEN** Runtime SHALL keep the orchestration Run non-terminal
- **AND** SHALL expose the parent as waiting for orchestration rather than completed

### Requirement: Plan recovery SHALL enqueue a parent continuation

When a persisted delegation settles or requires recovery, Runtime SHALL create an idempotent continuation event for the parent execution before attempting to resume the parent. A failed delivery SHALL remain retryable.

#### Scenario: Settlement occurs during a parent terminal boundary

- **WHEN** a child settles while the parent is between executions
- **THEN** Runtime SHALL persist one continuation event keyed by Run and child settlement
- **AND** a later recovery SHALL deliver it at most once to a joined parent execution


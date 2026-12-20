# Spec Delta

## ADDED Requirements

### Requirement: Orchestration cancellation SHALL unblock plan observation

The orchestration executor SHALL settle active delegation observers when a plan or parent Session is cancelled, and SHALL persist the final plan state without requiring a child runner to finish its upstream cleanup first.

#### Scenario: Cancel a plan with a thinking child

- **WHEN** an active delegation has not produced a result and its child is cancelled
- **THEN** the delegation SHALL become cancelled or failed with a stable failure code
- **AND** the plan SHALL become cancelled or failed when no active delegation remains
- **AND** the observer SHALL not keep the parent request pending indefinitely

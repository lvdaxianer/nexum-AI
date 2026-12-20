# Spec Delta

## ADDED Requirements

### Requirement: Subagent cancellation SHALL settle without waiting for the runner

The subagent coordinator SHALL persist a terminal cancellation state and notify the parent without indefinitely awaiting a runner cancellation promise.

#### Scenario: Cancel a running child with a slow runner

- **WHEN** a caller cancels a running child and the child runner does not resolve cancellation immediately
- **THEN** the coordinator SHALL return a cancelled child result through its local bounded path
- **AND** SHALL release the child from the active catalog state
- **AND** SHALL continue runner cleanup best-effort

#### Scenario: Parent cancellation closes active children

- **WHEN** a parent Session is cancelled while direct children are running or waiting for a response
- **THEN** every active child SHALL reach a terminal cancelled or inactive state
- **AND** the parent cancellation request SHALL not wait indefinitely for child model cleanup

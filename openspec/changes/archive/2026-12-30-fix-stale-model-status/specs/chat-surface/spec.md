# Spec Delta

## MODIFIED Requirements

### Requirement: ChatSurface SHALL reconcile terminal run items

When a terminal event for a run is projected, ChatSurface SHALL reconcile transient thinking, streaming assistant/reasoning and running model-attempt items belonging to that run into the same completed, failed, cancelled or waiting status. A `recovery_waiting` result SHALL mean that this run has stopped and is waiting for supervisor recovery or child work; it SHALL NOT leave any run-owned item in a running or streaming status. It SHALL NOT change already terminal tool, permission or question results, and repeated terminal events SHALL be idempotent.

#### Scenario: Complete a streamed response

- **WHEN** `run.settled` reports `completed` after assistant text has streamed
- **THEN** the Agent item and model-attempt item for that run no longer render `输出中` or `执行中`, and one completed run result remains discoverable

#### Scenario: Fail or cancel a run

- **WHEN** `run.settled` reports `failed` or `cancelled`
- **THEN** the run-owned transient items render the matching terminal status and the existing failure or cancellation result remains visible

#### Scenario: Wait for supervisor recovery

- **WHEN** `run.settled` reports `recovery_waiting` after the current model step has stopped
- **THEN** the run-owned model attempt, retry, reasoning and assistant items render a waiting status, no run-owned item remains running or streaming, and the separate recovery notice remains visible

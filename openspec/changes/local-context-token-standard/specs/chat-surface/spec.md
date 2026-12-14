# Spec Delta

## ADDED Requirements

### Requirement: ChatSurface SHALL show compression activity using the existing thinking surface

ChatSurface SHALL reuse the existing live thinking/activity line when Core publishes context compaction events; it SHALL show a recognizable compression state instead of leaving the transcript or composer blank.

#### Scenario: Compression starts while a run is active

- **WHEN** the current Session receives `context.compaction.started`
- **THEN** the existing thinking surface shows `压缩中` with its existing animation treatment
- **AND** the composer remains in the current running state without allowing duplicate submission

#### Scenario: Compression completes before model continuation

- **WHEN** the current Session receives `context.compaction.completed` and the model run continues
- **THEN** the existing surface returns to the current thinking/reply state
- **AND** it does not create a second custom animation component or duplicate live activity row

#### Scenario: Compression fails

- **WHEN** the current Session receives `context.compaction.failed`
- **THEN** the existing error/retry state is shown
- **AND** the UI does not remain blank or claim that the model is still thinking indefinitely

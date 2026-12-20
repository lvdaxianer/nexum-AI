# Spec Delta

## ADDED Requirements

### Requirement: 页面 SHALL steer an active Coding Task

页面 SHALL allow the user to submit a non-empty follow-up message while a Session is running. The follow-up SHALL be admitted as a steer for the active Session execution and SHALL not start a second concurrent execution.

#### Scenario: Submit a direction change during execution

- **WHEN** the selected Session is running and the user submits a non-empty follow-up message
- **THEN** the page accepts the input and calls the Session steer operation
- **AND** the current execution remains the only active execution for that Session

#### Scenario: Show steer admission feedback

- **WHEN** the steer request is accepted
- **THEN** the page clears the submitted draft and shows that the direction change was accepted for the current task
- **AND** the subsequent Prompt lifecycle state is recoverable from the existing Session state or event stream

#### Scenario: Recover from steer failure

- **WHEN** the steer request fails or the transport is unavailable
- **THEN** the page preserves the follow-up draft and its supported attachments
- **AND** restores an actionable composer state without marking the Session completed, failed or cancelled

#### Scenario: Do not steer while an interaction is pending

- **WHEN** the selected Session is awaiting Permission or Question input
- **THEN** the page keeps the composer submission unavailable until the pending interaction is resolved or the run is cancelled

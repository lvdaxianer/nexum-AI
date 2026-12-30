# Spec Delta

## MODIFIED Requirements

### Requirement: Goal completion SHALL require verification evidence

Goal SHALL preserve a frozen objective and success criteria for its execution. When an Agent declares completion, Runtime SHALL run the configured verification boundary before marking the Goal completed. Failed or incomplete verification SHALL keep the Goal active or move it to a caller-safe blocked/failed state, include a safe summary of unmet criteria, and SHALL make the Agent continue when recovery is possible. Model text alone SHALL never mark the Goal completed. For a plain Question with no supervised Goal, the answer itself is the requested terminal deliverable and SHALL not be blocked by the absence of a business verifier.

#### Scenario: Verification fails

- **WHEN** Agent declares completion but one or more required criteria fail verification
- **THEN** Goal remains active or enters blocked/failed according to recoverability
- **AND** the terminal data contains a caller-safe summary of unmet criteria
- **AND** a recoverable Goal receives a continuation instruction

#### Scenario: Verification passes

- **WHEN** Agent declares completion and every required criterion passes verification
- **THEN** Runtime records passed verification evidence
- **AND** Goal is allowed to enter completed
- **AND** the Session may publish its completed terminal state

#### Scenario: No explicit criteria are supplied

- **WHEN** Goal mode starts without explicit success criteria
- **THEN** Runtime derives a provisional minimum completion checklist from the persistent Goal objective and applicable project rules
- **AND** records that the checklist was inferred
- **AND** it does not claim externally verified business completion unless the available verifier passes

#### Scenario: Model completion is only a checkpoint

- **WHEN** the Agent emits a normal completed response while the GoalRun has pending criteria, pending child work, or missing required evidence
- **THEN** Runtime records a checkpoint and keeps the GoalRun active
- **AND** Runtime does not publish `session.completed`
- **AND** Runtime automatically continues the same GoalRun when continuation is safe

### Requirement: Goal mode SHALL supervise each admitted user objective

When Goal mode is enabled for an admitted user Prompt, Runtime SHALL create or adopt exactly one durable GoalRun for that Prompt only when the Prompt has an explicit persistent Goal or an existing orchestration plan with a non-empty acceptance criteria set. A plain information Question SHALL be allowed to complete after its answer is emitted when there is no pending tool, child, orchestration, or interaction work. When these structured facts are absent, Runtime SHALL default to a terminal answer rather than automatic continuation. The GoalRun SHALL freeze the original user objective, criteria provenance, progress observations, verification evidence, last Supervisor decision, and no-progress count. Duplicate admission or recovery events SHALL reuse the same GoalRun identity.

#### Scenario: Create a GoalRun from the original Prompt

- **WHEN** Goal mode admits a new user Prompt
- **THEN** GoalRun objective equals the original user message stored at admission
- **AND** model summaries cannot replace the objective

#### Scenario: Freeze criteria with provenance

- **WHEN** explicit criteria, orchestration acceptance criteria, or planner criteria are available
- **THEN** Runtime persists the selected criteria and their source
- **AND** planner criteria are obligations to verify, not verification evidence

#### Scenario: Continue an incomplete GoalRun

- **WHEN** Supervisor observes incomplete criteria, unfinished orchestration, or active child work
- **THEN** Supervisor returns a continuation decision
- **AND** Runtime resumes the same Session with the same GoalRun identity and original objective

#### Scenario: Prevent duplicate GoalRun and continuation

- **WHEN** the same admission, settlement, or recovery event is delivered more than once
- **THEN** Runtime does not create a second GoalRun
- **AND** Runtime does not start a second concurrent continuation for the Session

#### Scenario: Stop on cancellation or unrecoverable failure

- **WHEN** the user cancels the GoalRun or verification reports an unrecoverable failure
- **THEN** Supervisor returns a caller-safe terminal decision
- **AND** Runtime does not schedule another automatic continuation

#### Scenario: Recover an active GoalRun after restart

- **WHEN** Runtime restarts while a GoalRun is active or waiting for recovery
- **THEN** Runtime replays the durable GoalRun facts
- **AND** resumes the original task without creating a new objective or user Prompt

#### Scenario: Plain question completes after the answer

- **WHEN** Goal mode is enabled and the user asks for a factual status or address without creating a persistent Goal
- **THEN** Runtime may use tools to gather the answer
- **AND** Runtime publishes a normal completed terminal state after the answer is emitted
- **AND** Runtime does not schedule a GoalRun continuation

#### Scenario: Orchestrated executable objective remains supervised

- **WHEN** Goal mode is enabled and the admitted Prompt receives an orchestration plan with non-empty acceptance criteria
- **THEN** Runtime creates one GoalRun with the original Prompt as objective
- **AND** Runtime continues while criteria, required children, or verification evidence remain incomplete

#### Scenario: Missing structured objective boundary fails closed to a terminal answer

- **WHEN** the runtime has no persistent Goal and no non-empty orchestration acceptance criteria
- **THEN** Runtime does not schedule automatic continuation solely because Goal mode is enabled
- **AND** the user can submit a new instruction if more work is required

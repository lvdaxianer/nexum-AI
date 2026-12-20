# Spec Delta

## ADDED Requirements

### Requirement: ChatSurface SHALL allow safe steering while a Session is running

ChatSurface SHALL keep the composer editable while the current Session is running and SHALL submit a non-empty running-state message as a steer of the active execution. The composer SHALL remain blocked while a Permission or Question is awaiting a decision.

#### Scenario: Edit and steer during a running Session

- **WHEN** the current Session status is `running` and the user enters non-empty text
- **THEN** the composer accepts typing, paste, Skill selection and supported attachments
- **AND** submitting the text calls the steer operation for the same Session instead of starting a concurrent execution

#### Scenario: Keep ordinary submission for an idle Session

- **WHEN** the current Session is idle or terminal and the user submits non-empty text
- **THEN** ChatSurface calls the ordinary Prompt operation with the existing message, Skill and attachment semantics

#### Scenario: Prevent duplicate admission without freezing the run

- **WHEN** a Prompt or steer admission request is still pending
- **THEN** the initiating send control is busy and a second equivalent request is not sent
- **AND** the composer is not disabled merely because the background Session remains running

#### Scenario: Restore a failed running steer

- **WHEN** a running steer request fails
- **THEN** ChatSurface restores the submitted text, selected Skills and attachment when available
- **AND** displays an actionable error without adding a false user message or changing the Session to a terminal state

#### Scenario: Respect pending interactions

- **WHEN** the Session is awaiting Permission or Question input
- **THEN** ChatSurface disables ordinary composer submission until the pending interaction reaches a terminal result or the run is cancelled

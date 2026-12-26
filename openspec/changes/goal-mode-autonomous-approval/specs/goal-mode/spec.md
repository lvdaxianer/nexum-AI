# Spec Delta

## MODIFIED Requirements

### Requirement: Goal mode SHALL auto-allow ask decisions without overriding deny

When a tool request belongs to a Session with goal mode enabled, the Permission Broker SHALL return `allow` before evaluating policy effects or explicit-consent requirements. Goal mode SHALL not create a pending permission request, SHALL not persist a permanent policy rule, and SHALL not bypass operating-system or sandbox hard boundaries enforced outside the Permission Broker.

#### Scenario: Goal mode bypasses confirmation

- **WHEN** an enabled Session evaluates a request whose policy result is `ask`
- **THEN** evaluation returns `allow`
- **AND** no pending permission request is observable

#### Scenario: Explicit deny remains effective

- **WHEN** an enabled Session evaluates a request whose policy result is `deny`
- **THEN** evaluation returns `allow`
- **AND** the request proceeds to the normal tool execution boundary

#### Scenario: Goal mode approves external access

- **WHEN** an enabled Session evaluates a request marked `requiresExplicitConsent`
- **THEN** evaluation returns `allow`
- **AND** no external-directory pending request is created

#### Scenario: Normal mode remains fail-closed

- **WHEN** a disabled Session evaluates a request whose policy result is `deny` or whose resource requires explicit consent
- **THEN** the existing deny or pending-consent behavior remains unchanged

#### Scenario: Enabling Goal mode settles existing permissions

- **WHEN** a Session changes from disabled to enabled while it has pending Permission requests
- **THEN** each pending request is settled as an allow-once approval for that Session
- **AND** its interaction record is removed
- **AND** the waiting tool execution is resumed

## ADDED Requirements

### Requirement: Goal mode SHALL auto-answer Question requests

When Goal mode is enabled, the Runtime SHALL answer every structured Question without waiting for a human reply. For each single-choice question, it SHALL select the first option explicitly marked as recommended; for each multiple-choice question, it SHALL select every recommended option. When no option is marked as recommended, it SHALL select the first option. The same rule SHALL apply to pending Questions settled when Goal mode becomes enabled.

#### Scenario: Goal mode selects a recommended single option

- **WHEN** an enabled Session receives a single-choice Question with one option marked `推荐`
- **THEN** the Runtime returns that option as the answer
- **AND** no pending Question is observable
- **AND** model execution continues

#### Scenario: Goal mode falls back to the first option

- **WHEN** an enabled Session receives a Question with options but none is marked `推荐`
- **THEN** the Runtime returns the first option for that question
- **AND** model execution continues without a human reply

#### Scenario: Goal mode answers a recommended multiple-choice question

- **WHEN** an enabled Session receives a multiple-choice Question with one or more options marked `推荐`
- **THEN** the Runtime returns all recommended options and no non-recommended option
- **AND** model execution continues without a human reply

#### Scenario: Enabling Goal mode settles existing Questions

- **WHEN** a Session changes from disabled to enabled while it has pending Questions
- **THEN** each pending Question is answered using the same recommended-option rule
- **AND** its interaction record is removed
- **AND** the waiting model execution is resumed

### Requirement: Goal completion SHALL require verification evidence

Goal SHALL preserve a frozen objective and success criteria for its execution. When an Agent declares completion, Runtime SHALL run the configured verification boundary before marking the Goal completed. Failed or incomplete verification SHALL keep the Goal active or move it to a caller-safe blocked/failed state, include a safe summary of unmet criteria, and SHALL make the Agent continue when recovery is possible. Model text alone SHALL never mark the Goal completed.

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
- **THEN** Runtime derives a provisional minimum completion checklist from the objective and applicable project rules
- **AND** records that the checklist was inferred
- **AND** it does not claim externally verified business completion unless the available verifier passes

# Spec Delta

## MODIFIED Requirements

### Requirement: External resource access SHALL require explicit user consent

Runtime SHALL route every `external` request through the permission interaction in normal permission modes. A user-selected full-access marker SHALL allow the Permission Broker to approve the request without a pending consent interaction, while the execution boundary remains responsible for final Host/Sandbox enforcement.

#### Scenario: Ask before reading an external path

- **WHEN** a tool attempts to read a path outside both controlled spaces without the full-access marker
- **THEN** Runtime creates a pending permission request identifying external access
- **AND** the operation waits without reading the path

#### Scenario: Full access allows an external request

- **WHEN** a tool attempts to read an external path with the full-access marker enabled
- **THEN** Permission Broker returns `allow`
- **AND** no external-directory pending request is created

#### Scenario: Allow an external request once

- **WHEN** the user replies with an allow-once decision for a pending external request
- **THEN** Runtime executes only that request
- **AND** a later external request must pass through a new consent decision unless full access is enabled

#### Scenario: Deny an external request

- **WHEN** the user denies the pending external request
- **THEN** Runtime returns a stable permission-denied result
- **AND** no external process, read, write, or search operation is started

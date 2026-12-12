# Spec Delta

## ADDED Requirements

### Requirement: Session creation SHALL initialize private Skill state

Session creation SHALL accept an optional private Skill initialization list and SHALL complete the Session record, private Skill sources, metadata, bindings, and initial permissions as one caller-visible operation.

#### Scenario: Create with initial Skills
- **WHEN** a caller creates Session A with valid private Skill IDs or packages
- **THEN** the response includes the new Session ID
- **AND** Session A's Skill list and next model request include the initialized private Skills

#### Scenario: Reject partial initialization
- **WHEN** any requested private Skill is invalid, unauthorized, conflicting, or cannot be persisted
- **THEN** the API returns a stable validation, permission, conflict, or storage error
- **AND** no partial Session or private Skill state remains

### Requirement: Session deletion SHALL remove private Skill state

When a Session is deleted successfully, the service SHALL remove its private Skill directory, metadata, Skill bindings, and Session Tool binding metadata without deleting global Skill sources or another Session's private state.

#### Scenario: Delete a Session with private Skills
- **WHEN** Session A is deleted after its active work is settled
- **THEN** A's private Skill directory and all derived records are removed
- **AND** the global Skill catalog and Session B remain unchanged

#### Scenario: Delete cleanup failure
- **WHEN** private Skill cleanup fails during Session deletion
- **THEN** the service returns a stable recoverable error or records the cleanup for retry
- **AND** it does not report deletion success while Session-owned files remain untracked


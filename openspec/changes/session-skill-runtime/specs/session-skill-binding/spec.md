# Spec Delta

## ADDED Requirements

### Requirement: Session bindings SHALL target Session-owned sources

Session Skill bindings SHALL identify the owning Session Skill source and SHALL not make a global Skill source private merely by creating a binding; global visibility and Session ownership SHALL remain separate.

#### Scenario: Bind a private Skill
- **WHEN** Session A enables a ready private Skill owned by Session A
- **THEN** the binding stores Session A, Skill ID, digest, status, and update time
- **AND** Session B cannot use or list that binding

#### Scenario: Global Skill remains global
- **WHEN** a global Skill is visible to all Sessions
- **THEN** its availability does not depend on a Session binding
- **AND** disabling a redundant Session selection does not unregister or delete the global source

### Requirement: Session binding reconciliation SHALL use metadata first

Before a Session request, reconciliation SHALL compare the persisted binding with the metadata index and SHALL update status and digest without reading unrelated Skill sources; full source reads SHALL occur only when the Skill is activated.

#### Scenario: Digest changes
- **WHEN** a private Skill's metadata digest changes
- **THEN** the binding is updated to the new digest before injection
- **AND** the next Tool catalog uses the new declarations

#### Scenario: Source is deleted
- **WHEN** a private Skill source or metadata record is removed
- **THEN** its binding becomes unavailable or is removed according to the binding contract
- **AND** no other Session binding changes

### Requirement: Session creation and Fork SHALL preserve binding ownership

When a Session is created with initial private Skills or forked from a source Session, the Runtime SHALL create target-owned bindings and SHALL not reuse the source Session ID or mutable binding objects.

#### Scenario: Fork private bindings
- **WHEN** Session A is forked to Session B
- **THEN** Session B receives equivalent private Skill bindings with `sessionID` set to B
- **AND** later enable/disable operations on B do not change A

#### Scenario: Fork binding reconcile
- **WHEN** a forked Skill is unavailable or has a changed digest
- **THEN** Session B reconciles it independently
- **AND** the Fork does not copy active Provider instances or pending permissions


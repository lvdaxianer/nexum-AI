# Spec Delta

## ADDED Requirements

### Requirement: Fork SHALL copy Session-owned Skill state

Fork SHALL copy the source Session's private Skill directory, metadata records, Skill bindings, and Session Tool binding metadata into the target Session namespace with a new Session ID.

#### Scenario: Fork a Session with private Skills
- **WHEN** Session A has private Skills and is forked to Session B
- **THEN** B receives equivalent private Skill packages and metadata under `.nexum/sessions/session-b/skills`
- **AND** B can build its own Skill catalog without reading A's directory

#### Scenario: Global Skill sources are shared
- **WHEN** Session A is forked
- **THEN** global builtin and registered Skill sources are not copied
- **AND** both Sessions resolve global metadata from the shared global namespace

### Requirement: Fork SHALL isolate copied Skill state

The target Session's copied Skill files, metadata, bindings, and Tool revisions SHALL be independently mutable after Fork; a later update, refresh, delete, or binding change in one Session SHALL not affect the other.

#### Scenario: Update only the target Skill
- **WHEN** Session B updates a copied private Skill
- **THEN** Session A retains its original source, digest, declarations, and bindings
- **AND** B's catalog reflects only B's update

### Requirement: Fork Skill copy SHALL be atomic

If copying a private Skill source, metadata, or binding fails, Fork SHALL remove all target artifacts created by that request and return a stable `NEXUM_SESSION_FORK_FAILED` response without altering the source Session.

#### Scenario: Private Skill copy fails
- **WHEN** a source Skill cannot be copied or validated during Fork
- **THEN** the target Session, copied directories, metadata, and bindings are removed
- **AND** the source Session remains fully usable


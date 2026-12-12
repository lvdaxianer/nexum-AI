# Spec Delta

## ADDED Requirements

### Requirement: Headless API SHALL expose global and Session Skill CRUD

The Headless API SHALL expose list, detail, add, update, refresh, and delete operations for global Skills and Session-owned Skills using stable resource paths, safe summaries, caller-safe errors, and trace IDs.

#### Scenario: Manage a global Skill
- **WHEN** an authorized caller adds, queries, updates, refreshes, or deletes a global Skill
- **THEN** the operation changes only the global namespace and returns the current safe metadata
- **AND** Session-owned Skill sources remain unchanged

#### Scenario: Manage a Session Skill
- **WHEN** an authorized caller adds, queries, updates, refreshes, or deletes a Skill under Session A
- **THEN** the operation changes only Session A's private namespace
- **AND** Session B cannot query or mutate that Skill

#### Scenario: Retry a mutating request
- **WHEN** a caller retries an add, update, refresh, or delete request with the same resource and idempotency identity
- **THEN** the API returns the existing final result or a stable in-progress/conflict result
- **AND** it does not duplicate or partially repeat the filesystem operation

### Requirement: Runtime Skill management tools SHALL share the control service

The Runtime SHALL expose read and mutation operations for global and Session Skill management through tools that use the same validation, authorization, idempotency, and error mapping as the Headless API.

#### Scenario: Agent manages a global Skill
- **WHEN** the Agent invokes a read or mutation operation for the global Skill namespace
- **THEN** the Runtime applies the `skill.manage` boundary and returns a safe metadata result
- **AND** the Agent cannot bypass registry or path validation through shell access

#### Scenario: Agent manages a Session Skill
- **WHEN** the Agent invokes a Session Skill operation with Session A
- **THEN** the tool verifies ownership of Session A and applies the same Session path isolation as the API
- **AND** a request for Session B's Skill is rejected without filesystem access

### Requirement: Session creation SHALL accept initial private Skills

The Session creation surface SHALL accept a list of initial Session Skill IDs or managed Skill sources, validate each against the target Session namespace, apply `skill.use`, and persist bindings before reporting creation success.

#### Scenario: Create a Session with private Skills
- **WHEN** a caller creates Session A with valid initial Session Skill IDs
- **THEN** the Session is created with those private Skill bindings
- **AND** its next model request can reconstruct the corresponding Skill descriptions and instructions

#### Scenario: Initial Skill setup fails
- **WHEN** an initial Skill is missing, invalid, unauthorized, or cannot be persisted
- **THEN** Session creation returns a stable error
- **AND** no partially created Session, binding, or private Skill source remains

### Requirement: Skill control events SHALL identify safe ownership

After a successful global or Session Skill mutation, the Runtime SHALL publish a safe update event containing the namespace, Skill ID, Session ID when applicable, status, digest or revision, and change type without absolute paths or source contents.

#### Scenario: Session catalog refreshes after update
- **WHEN** Session A's private Skill is updated successfully
- **THEN** connected consumers can refresh only Session A's metadata catalog
- **AND** global and other Session catalogs do not receive the private source


# Spec Delta

## MODIFIED Requirements

### Requirement: Delete built-in Skill sources safely

The registry SHALL provide a separate destructive operation for deleting a built-in Skill directory, restricted to a configured root's direct child and never applicable to an external source. If the target controlled directory is already absent, the operation SHALL treat the source as already deleted, remove the stale registration, and complete successfully. Filesystem errors for an existing target SHALL remain failures and SHALL preserve the registration.

#### Scenario: Delete a built-in Skill

- **GIVEN** a Skill was discovered under a configured root and the target is a real direct-child directory
- **WHEN** the caller requests source deletion
- **THEN** the Skill directory and its files are deleted
- **AND** the Skill no longer appears in the available registry

#### Scenario: Clean up an already-missing built-in Skill

- **GIVEN** a built-in Skill registration exists but its controlled direct-child directory has already been removed
- **WHEN** the caller requests source deletion
- **THEN** the operation succeeds idempotently
- **AND** the stale registration and derived metadata are removed
- **AND** the Skill no longer appears in the available registry

#### Scenario: Preserve registration after a real deletion failure

- **GIVEN** a built-in Skill target exists as a real direct-child directory but recursive deletion fails
- **WHEN** the caller requests source deletion
- **THEN** the operation returns a stable source-remove-failed error
- **AND** the registration remains available for retry

#### Scenario: Reject deletion outside a configured root

- **GIVEN** a Skill was explicitly registered outside configured roots
- **WHEN** the caller requests source deletion
- **THEN** the registry returns a stable source-not-removable error
- **AND** the external directory remains unchanged

#### Scenario: Reject deletion of a root or symlink

- **GIVEN** the target is a configured root itself or a symbolic-link Skill path
- **WHEN** the caller requests source deletion
- **THEN** the registry rejects the operation with a safe path error
- **AND** no file or directory is deleted

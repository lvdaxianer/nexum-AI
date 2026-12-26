# Spec Delta

## MODIFIED Requirements

### Requirement: Attachment resources SHALL be isolated from Project Workspace

Runtime SHALL store uploaded originals, extracted entries, parsed text, and indexes in a Session-scoped file-space unless the caller explicitly requests materialization into the Project Workspace. Attachment tools SHALL address these resources by `attachmentID`, not by a host filesystem path.

#### Scenario: Store an uploaded archive

- **WHEN** a client uploads an archive without requesting project import
- **THEN** Runtime stores it under the Session attachment workspace and does not create or overwrite a file in the Project Workspace

#### Scenario: Materialize an attachment explicitly

- **WHEN** an authorized caller requests import into the Project Workspace
- **THEN** Runtime validates the destination and copies only the selected safe content after the required permission boundary

#### Scenario: Prevent host-path fallback

- **WHEN** a model requests an attachment that is ready in file-space
- **THEN** the attachment resolver reads it by Session and `attachmentID`
- **AND** it does not search the host filesystem for a same-named file or return a host path

### Requirement: Attachment resources SHALL provide bounded content retrieval

Runtime SHALL allow a Session to search and read only its own ready attachment resources; retrieval SHALL return bounded snippets with source metadata rather than unbounded full-file content. The retrieval contract SHALL not expose the physical file-space path.

#### Scenario: Search an indexed archive

- **WHEN** the model searches a ready archive for a configuration key
- **THEN** Runtime returns matching snippets with the inner path, line range, and attachment identifier

#### Scenario: Read an exact range

- **WHEN** the model requests a valid file and line range from a ready resource
- **THEN** Runtime returns only that bounded range with its source path and range metadata
- **AND** the source metadata identifies the attachment rather than the server's absolute path

#### Scenario: Reject a foreign attachment

- **WHEN** a Session requests a ready attachment belonging to another Session
- **THEN** Runtime returns a stable not-found or access-denied result
- **AND** no attachment content is returned

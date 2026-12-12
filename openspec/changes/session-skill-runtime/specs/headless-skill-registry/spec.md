# Spec Delta

## MODIFIED Requirements

### Requirement: Discover configured Skill roots during service startup

The registry SHALL install configured builtin Skills and discover all global Skills from `<skillRoot>/.nexum/skills`, restore their `sourceKind` from metadata, and restore each Session's private Skills from `<skillRoot>/.nexum/sessions/<sessionID>/skills`. It SHALL preserve source ownership and Session ownership in metadata without exposing host absolute paths.

#### Scenario: Start with global and Session directories

- **GIVEN** the managed root contains valid Skills under `.nexum/skills` and `.nexum/sessions/session-a/skills`, and metadata contains source ownership
- **WHEN** the service starts
- **THEN** global builtin and registered Skills are available to all Sessions
- **AND** Session A can see its private Skill
- **AND** Session B cannot see Session A's private Skill

#### Scenario: Start with multiple built-in Skills

- **GIVEN** ten valid builtin source entries are configured
- **WHEN** the service starts with no persisted global metadata
- **THEN** all ten Skills appear in the global registry with safe summaries and builtin ownership
- **AND** restarting the service restores their managed origin and builtin ownership

#### Scenario: Start after a prior discovery

- **GIVEN** the registry has persisted global and Session metadata during an earlier startup
- **WHEN** the service starts again with the same managed root and persistence data
- **THEN** it restores source and Session ownership before serving catalog queries
- **AND** it does not convert Session Skills into global Skills

#### Scenario: Add a Skill after startup

- **GIVEN** a caller adds a new global or Session Skill after the service has started
- **WHEN** the add operation completes successfully
- **THEN** the new source and metadata are available through the corresponding catalog
- **AND** unrelated catalogs are unchanged

#### Scenario: Add a directory after startup

- **GIVEN** a new Skill directory is added under the configured global builtin directory after the service has started
- **WHEN** no explicit add or refresh request is sent for the new address
- **THEN** the new Skill is not required to appear in the current registry
- **AND** the owning product can make it available by calling the corresponding add or refresh operation

## ADDED Requirements

### Requirement: Use a stable name and source path for registration

The registry SHALL accept `{ name, path }` for Global registration and update. `name` SHALL be the stable Skill identifier and SHALL match the Skill frontmatter name. Session registration SHALL accept `{ name, path }` to copy a source or `{ name }` to copy an existing Global Skill. Delete, detail, refresh, unregister, and Runtime Tool operations SHALL use `name` rather than the source path as the resource identifier.

#### Scenario: Reject a mismatched registration name

- **WHEN** a caller registers `{ "name": "requested-name", "path": "/source/actual-name" }` and the source declares `actual-name`
- **THEN** the registry SHALL reject the request
- **AND** SHALL NOT persist a partial registration

#### Scenario: Expose the same contract through Runtime Tool

- **WHEN** an Agent invokes `skill_registry` with `operation: "register"`, `name`, and `path`
- **THEN** the Runtime SHALL call the same Application registration service as REST
- **AND** duplicate, validation, permission, and cleanup behavior SHALL be identical

### Requirement: Registry SHALL use a caller-configured managed root

The Runtime SHALL accept a configured absolute `skillRoot` and SHALL create or use only the fixed `.nexum/skills` and `.nexum/sessions/<sessionID>/skills` subdirectories beneath that root for managed Skill sources. Registered Global source paths remain internal metadata and are not returned to callers.

#### Scenario: Use a custom root
- **WHEN** the Runtime is created with a custom Skill root
- **THEN** all managed global and Session Skill operations use that root
- **AND** the default working-directory root is not used for those operations

#### Scenario: Reject an escaping path
- **WHEN** a source path resolves outside the configured managed root or through a symbolic link escape
- **THEN** the registry rejects the operation before reading or modifying files
- **AND** the response contains a stable path error and trace ID

### Requirement: Registry SHALL materialize Session-owned sources

When a caller registers an external local Skill source for a Session, the registry SHALL validate it and materialize a managed copy under the Session directory before recording it as available; removing the managed copy SHALL NOT modify the original external source.

#### Scenario: Import a Session Skill
- **WHEN** a valid external Skill is registered for Session A
- **THEN** the registry copies it into `.nexum/sessions/session-a/skills`
- **AND** it is not visible to Session B


# Delta for headless-skill-registry

## ADDED Requirements

### Requirement: Use one managed Skill root with a home-directory default

The Runtime SHALL use one explicit `skillRoot` for managed Skill storage. When
the caller omits `skillRoot`, the Runtime SHALL use the current user's home
directory. When supplied, `skillRoot` SHALL be an absolute path. The Runtime
MUST NOT discover Skills from arbitrary configured `roots` or `skillRoots`.

#### Scenario: Omitted Skill root

- **WHEN** a Runtime is created without `skillRoot`
- **THEN** its managed Global directory is `<home>/.nexum/skills`
- **AND** its managed Session directory is `<home>/.nexum/sessions/<session_id>/skills`

#### Scenario: Explicit Skill root

- **WHEN** a Runtime is created with an absolute `skillRoot`
- **THEN** all Global and Session Skill copies are placed below that root
- **AND** no source directory outside the managed layout is treated as discovered

#### Scenario: Relative Skill root

- **WHEN** a caller supplies a relative `skillRoot`
- **THEN** Runtime creation rejects it with a stable managed-root configuration error

#### Scenario: Builtins are explicit

- **WHEN** the Runtime starts with `builtins: [{ name, path }]`
- **THEN** each valid builtin source is copied into `<skillRoot>/.nexum/skills/<name>`
- **AND** its metadata is marked `sourceKind: builtin`
- **AND** a directory merely present in the process working directory is not discovered

### Requirement: Keep source input separate from managed storage

The registration `path` SHALL mean the caller-provided source directory only.
The Registry SHALL copy that source into the managed Global or Session directory
and SHALL use the managed copy for later refresh, activation, deletion, and fork.

#### Scenario: Register a Session Skill

- **WHEN** a caller registers `{ name, path }` for Session `S`
- **THEN** the source is copied to `<skillRoot>/.nexum/sessions/S/skills/<name>`
- **AND** the source path is not used as the Session's runtime Skill location

#### Scenario: Fork a Session Skill

- **WHEN** Session `S1` is forked to `S2`
- **THEN** the Skill copy is placed under `<skillRoot>/.nexum/sessions/S2/skills/<name>`
- **AND** `S1` and `S2` can be removed independently

## MODIFIED Requirements

### Requirement: Enforce configured roots and duplicate policy

The registry SHALL use one managed `skillRoot` and fixed `.nexum` subdirectories
for Global and Session Skill copies. It SHALL accept explicitly registered local
Skill directories, reject path traversal and symlink escape, and report duplicate
Skill IDs as conflicts instead of silently choosing one. It MUST NOT discover
Skills from arbitrary configured `roots` or `skillRoots`.

#### Scenario: Unregistered address is not read

- **GIVEN** a local Skill directory is outside the managed root and has not been registered
- **WHEN** a refresh or activation request references its address or ID
- **THEN** the registry does not read the directory as an available Skill
- **AND** the caller receives a stable not-found or not-registered diagnostic

#### Scenario: Registered address is validated safely

- **GIVEN** a registration request points to a local directory
- **WHEN** the address is validated
- **THEN** the registry reads only ordinary files under that directory
- **AND** path traversal and symlink escape are rejected before activation

#### Scenario: Path escape is rejected

- **GIVEN** a registration request contains path traversal or resolves through a symlink outside the registered Skill directory
- **WHEN** the request is validated
- **THEN** the server returns a caller-safe path error with a trace ID
- **AND** no file outside the registered directory is read

#### Scenario: Duplicate ID is visible

- **GIVEN** two explicitly registered addresses expose the same Skill ID
- **WHEN** the registry refreshes
- **THEN** the Skill status is `conflict`
- **AND** the Session resolver refuses activation until one registration is removed or explicitly resolved

### Requirement: Discover configured Skill roots during service startup

The registry SHALL install only explicitly declared `builtins: [{ name, path }]`
into `<skillRoot>/.nexum/skills` during startup. It SHALL not scan the process
working directory or arbitrary project roots. Global and Session managed
directories remain the only runtime discovery locations.

#### Scenario: Start with multiple built-in Skills

- **GIVEN** the Runtime starts with ten valid `builtins` entries
- **WHEN** the service initializes
- **THEN** all ten Skills appear in the registry with safe summaries and builtin ownership
- **AND** each managed copy is placed below `<skillRoot>/.nexum/skills`

#### Scenario: Start after a prior discovery

- **GIVEN** the registry installed built-in Skills during an earlier startup
- **WHEN** the service starts again with the same managed root
- **THEN** unchanged valid Skills remain available from the managed directory
- **AND** a project directory outside the managed root is not treated as a builtin source

#### Scenario: Add a directory after startup

- **GIVEN** a new Skill directory is added under a project directory after the service has started
- **WHEN** no explicit builtin or registration request is sent for the new address
- **THEN** the new Skill is not required to appear in the current registry
- **AND** the owning product can make it available by calling the explicit register operation

### Requirement: Persist registered Skill sources

The registry SHALL persist each registered Skill's stable identity and safe
metadata, including its managed path, and restore the managed copy on startup
without requiring the original source directory to remain available. The
caller-provided source path is used only during registration or update.

#### Scenario: Registration survives restart

- **GIVEN** a valid local Skill directory is registered and copied into managed storage
- **WHEN** Nexum stops and starts with the same data directory and managed root
- **THEN** the managed registration metadata is restored
- **AND** the registry refreshes the same ready Skill without requiring the original source directory

#### Scenario: One broken source does not block others

- **GIVEN** persisted metadata contains one valid managed copy and one invalid managed copy
- **WHEN** Nexum restores and refreshes the registry
- **THEN** the valid managed Skill remains available
- **AND** the broken Skill is reported as invalid with a safe diagnostic

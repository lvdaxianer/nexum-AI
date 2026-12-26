# Spec Delta

## MODIFIED Requirements

### Requirement: Tools SHALL use abstract capability Ports

Prebuilt attachment, dataset, document, filesystem, Browser, Shell and Orchestration Tools SHALL not directly access concrete storage, network, UI or Agent implementations.

#### Scenario: Tool implementation uses an abstract Port

- **WHEN** a prebuilt Tool performs an attachment, dataset, document, filesystem, Browser, Shell or Orchestration operation
- **THEN** it calls the matching abstract capability Port
- **AND** it does not depend on a concrete host implementation

### Requirement: Package imports SHALL not inject tools

Importing or installing a Function Calling module SHALL not mutate any Runtime catalog; only explicit host registration or an explicit default/dynamic host resolver may expose a Tool to a Session。

#### Scenario: Package import leaves the catalog empty

- **WHEN** a host imports or installs a Function Calling module without registering it
- **THEN** the Runtime catalog remains empty
- **AND** no Tool is exposed to any Session

## ADDED Requirements

### Requirement: Public prebuilt groups SHALL avoid duplicate host capabilities

The public Function Calling package SHALL expose protocolized attachment, dataset, document, filesystem, Browser, Shell and Orchestration groups, and SHALL NOT expose Git, Web or the legacy prefixed Workspace groups as prebuilt public modules。

#### Scenario: Removed duplicate module cannot be imported

- **WHEN** a release package is inspected for Function Calling subpaths
- **THEN** Git, Web and legacy Workspace subpaths are absent
- **AND** the filesystem subpath is present

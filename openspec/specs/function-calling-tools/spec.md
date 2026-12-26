# function-calling-tools Specification

## Purpose

提供与 Agent 实现、模型供应商、UI 和传输解耦的协议化 Function Calling Tool、Tool Group、Registry 与抽象 capability Port。

## Requirements

### Requirement: Tool contracts SHALL be protocol serializable

Tool definitions, Groups, Invocations, Results, stable errors and source citations SHALL contain only protocol-serializable values.

#### Scenario: Tool messages cross a protocol boundary

- **WHEN** a host serializes a Tool definition, Group, Invocation or Result
- **THEN** the value contains only protocol-supported JSON data, stable errors and source citations

### Requirement: Registry SHALL be explicit and composable

Registry SHALL start empty, accept one Tool or one Tool Group in explicit registration order, reject duplicate identifiers, enforce Session scope and expose only registered definitions.

#### Scenario: Host explicitly registers a Session Tool

- **WHEN** a host creates a Registry and registers one Tool or Tool Group for a Session
- **THEN** only that Session exposes the registered definitions in registration order
- **AND** duplicate identifiers are rejected

### Requirement: Built-in groups SHALL declare safety

Read-only groups SHALL contain only readonly Tools. Write and execute groups SHALL declare required capabilities and SHALL return a stable configuration error when their Port or authorization is unavailable.

#### Scenario: Safety group declares capability requirements

- **WHEN** a host registers a read-only, write or execute group
- **THEN** the group exposes its safety level and required capabilities
- **AND** an unavailable Port or authorization returns the stable configuration error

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

### Requirement: Public prebuilt groups SHALL avoid duplicate host capabilities

The public Function Calling package SHALL expose protocolized attachment, dataset, document, filesystem, Browser, Shell and Orchestration groups, and SHALL NOT expose Git, Web or the legacy prefixed Workspace groups as prebuilt public modules。

#### Scenario: Removed duplicate module cannot be imported

- **WHEN** a release package is inspected for Function Calling subpaths
- **THEN** Git, Web and legacy Workspace subpaths are absent
- **AND** the filesystem subpath is present

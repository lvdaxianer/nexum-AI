# Spec Delta

## ADDED Requirements

### Requirement: Prebuilt Tools SHALL use the common Function Calling contract

Application SHALL expose prebuilt local Tools, MCP Tools and plugin Tools through the same model-facing definition and execution result shape while retaining source identity.

#### Scenario: Resolve a prebuilt CSV Tool
- **WHEN** a host registers a prebuilt CSV Tool Group for a Session
- **THEN** the model catalog contains the common Tool definition and execution routes through the abstract Tool port

#### Scenario: Resolve a mixed catalog
- **WHEN** a Session receives a prebuilt attachment Tool and an MCP Tool
- **THEN** both definitions are available through one catalog and their source identities remain distinguishable

### Requirement: Explicit Tool Group injection SHALL remain Session-scoped

A host SHALL be able to inject one Tool or one Tool Group for a Session, and the resulting definitions and execution bindings SHALL NOT become visible to another Session.

#### Scenario: Inject a CSV Group into one Session
- **WHEN** the host injects `dataset.csv` into Session A
- **THEN** Session A can resolve and execute the CSV Tools while Session B cannot see or call them

#### Scenario: Inject one Tool from a Group
- **WHEN** the host injects only `csv_inspect`
- **THEN** the catalog excludes the other CSV Tools even though the package exports the complete Group

### Requirement: Prebuilt Tool packages SHALL not change the default catalog

Installing or importing the prebuilt Tool package SHALL not automatically add its Tools to a Session catalog; only explicit Runtime registration or an existing explicit workflow catalog may do so.

#### Scenario: Package is installed without registration
- **WHEN** the host installs the Function Calling package but does not register a Tool
- **THEN** the model catalog remains unchanged

#### Scenario: Explicit catalog controls visibility
- **WHEN** a workflow catalog contains only `attachment_read`
- **THEN** no CSV, Shell, write, or other unlisted Tool is visible or executable

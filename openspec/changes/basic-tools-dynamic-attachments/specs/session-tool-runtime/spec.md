# Spec Delta

## MODIFIED Requirements

### Requirement: Model Tool catalogs SHALL be resolved per Session

Before each model request, the Runtime SHALL resolve the current Session or workflow Tool catalog and SHALL pass only the resulting definitions to the model. The Runtime SHALL merge default filesystem Tools with explicitly registered Tools, resolve attachment-driven dynamic Groups before the model call, deduplicate conflicting names deterministically, and keep the resolved catalog isolated per Session/run。

#### Scenario: Registry summary activates a workflow Provider

- **WHEN** a ready Skill summary returned by the Registry declares `dx_create_dip` for Provider `dix`
- **AND** a Session resolves its catalog without an overriding explicit declaration list
- **THEN** the Runtime loads Provider `dix`
- **AND** the resulting catalog contains `dx_create_dip`
- **AND** the Provider list is not empty

#### Scenario: Global and Session tools are merged

- **WHEN** the Runtime has three global Tools and the Session has two active Skill Tools, without an explicit catalog
- **THEN** the model request contains all five available Tool definitions

#### Scenario: Removed tools disappear from the next request

- **WHEN** a Skill revision removes a Tool from its declaration
- **THEN** the next model request for the Session does not contain the removed Tool

#### Scenario: Explicit catalog does not inherit defaults

- **WHEN** a workflow injects an explicit catalog containing only two DIX Tool definitions
- **THEN** the next model request contains only those declared definitions and no default Host Tool

#### Scenario: Default and dynamic tools are merged

- **WHEN** a Session resolves its catalog with the default filesystem Tools and a ready CSV attachment
- **THEN** the model request contains the basic filesystem definitions and `dataset.csv` definitions
- **AND** another Session without that attachment does not receive `dataset.csv`

#### Scenario: Removed attachment capability disappears from the next request

- **WHEN** a CSV attachment is removed or its parser status changes from ready to failed
- **THEN** the next model request does not contain the `dataset.csv` definitions
- **AND** the current in-flight model request is not mutated

#### Scenario: Dynamic resolution is isolated by Session

- **WHEN** Session A has a ready PDF and Session B has a ready CSV
- **THEN** Session A receives only the document Group and Session B receives only the CSV Group
- **AND** neither Session can execute the other Session's dynamic Tool

### Requirement: Function Calling registrations SHALL be explicit and Session-scoped

Application SHALL accept protocol-serializable Function Calling Tools and Tool Groups through explicit Session registration or an explicit Session-scoped default/dynamic resolver. A newly created Runtime or an imported Function Calling module SHALL NOT mutate the default catalog without that host configuration。

#### Scenario: Register one Function Calling Tool

- **WHEN** a host registers one Tool for Session A
- **THEN** Session A's next resolved catalog contains that Tool
- **AND** Session B's catalog does not contain it

#### Scenario: Register a Tool Group

- **WHEN** a host registers a prebuilt Tool Group for a Session
- **THEN** all definitions in that Group use the common model-facing definition and execution result shape
- **AND** the Tool implementations execute through abstract capability Ports

#### Scenario: Import without registration

- **WHEN** a host imports `nexum-ai/function-calling/csv` without registering its Group
- **THEN** no CSV Tool is added to any Session catalog
- **AND** an unregistered call returns a stable unavailable result without executing a Port

#### Scenario: Dynamic resolver registers only the current Session groups

- **WHEN** a host resolver returns a CSV Group for Session A during catalog resolution
- **THEN** Session A's next catalog contains that Group
- **AND** Session B's catalog does not contain it unless its resolver also returns the Group

## ADDED Requirements

### Requirement: Attachment-driven Groups SHALL degrade safely

The Runtime SHALL inject a specialized attachment Group only after the corresponding parser reports ready; pending, unsupported and failed attachments SHALL retain generic attachment access without exposing an unavailable specialized Tool。

#### Scenario: Parser is still pending

- **WHEN** a Session uploads a PDF whose parser status is pending
- **THEN** the catalog contains generic attachment tools but no document tools
- **AND** the next catalog resolution may add document tools after the parser becomes ready

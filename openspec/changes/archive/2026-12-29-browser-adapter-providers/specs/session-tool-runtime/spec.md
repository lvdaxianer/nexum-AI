# Spec Delta

## MODIFIED Requirements

### Requirement: Model Tool catalogs SHALL be resolved per Session

Before each model request, the Runtime SHALL resolve the current Session or workflow Tool catalog and SHALL pass only the resulting definitions to the model. The Runtime SHALL merge configured Browser Tools only when Browser is enabled for that Session, resolve Browser Adapter capabilities before registration, preserve explicit Passthrough scope, deduplicate conflicting names deterministically, and keep the resolved catalog isolated per Session/run.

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

#### Scenario: Browser is not configured
- **WHEN** a Session has no enabled Browser Adapter
- **THEN** its model catalog contains no Nexum Browser Tools
- **AND** no Browser Adapter or Browser MCP connection is loaded for catalog resolution

#### Scenario: Normalized Browser Tools use the selected Adapter
- **WHEN** a Session enables Normalized Mode with one selected Browser Adapter
- **THEN** its model catalog contains only the Nexum Browser Tools supported by that Adapter
- **AND** execution routes through that Adapter without invoking another configured Adapter

#### Scenario: Passthrough Browser Tools are explicitly scoped
- **WHEN** a Session enables Passthrough Mode for one connected MCP Server
- **THEN** its model catalog contains that Server's raw MCP Tools
- **AND** another Session without that scope does not receive or execute those raw Tools

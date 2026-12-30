# session-tool-runtime Specification

## Purpose

为 Nexum 提供由 Skill 声明、按 Session 隔离、在运行时懒加载并可恢复的 Tool 能力，使模型能够在每次请求中使用全局 Tool 与当前 Session Tool 的合并目录。

## Requirements

### Requirement: Skill SHALL declare session tools

Skill SHALL be able to declare one or more Tool Provider IDs and Tool names in its `SKILL.md` frontmatter. The declaration SHALL be validated before activation.

#### Scenario: Skill declares multiple tools

- **WHEN** a ready Skill declares one Provider with three Tool names
- **THEN** the Skill summary and activation result contain the normalized Provider and Tool references

#### Scenario: Invalid declaration is rejected

- **WHEN** a Skill declares an empty Provider or a non-array Tool name list
- **THEN** the Skill is marked invalid and SHALL NOT be activated

### Requirement: Session tools SHALL be isolated

The Runtime SHALL expose a Session Tool only to the Session whose active Skill binding or explicit workflow catalog declares it. A Tool binding from one Session SHALL NOT affect another Session. A workflow declaring DIX-only SHALL NOT expose or execute default Host Tools such as shell, read, write or edit.

#### Scenario: Two Sessions use different Skills

- **WHEN** Session A activates a Skill that declares `dx_create_dip` and Session B does not
- **THEN** the model Tool catalog for Session A contains `dx_create_dip`
- **AND** the model Tool catalog for Session B does not contain it

#### Scenario: Cross-session execution is rejected

- **WHEN** a Tool request for Session B names a Tool bound only to Session A
- **THEN** execution fails with a stable unavailable Tool result

#### Scenario: DIX-only catalog hides Host Tools

- **WHEN** a workflow declares DIX-only and explicitly injects `dx_create_dip`
- **THEN** shell, read, write and edit are absent from the model catalog
- **AND** a crafted request for any absent Host Tool is rejected without execution

### Requirement: Model Tool catalogs SHALL be resolved per Session

Before each model request, the Runtime SHALL resolve the current Session or workflow Tool catalog and SHALL pass only the resulting definitions to the model. The Runtime SHALL merge default filesystem Tools with explicitly registered Tools, resolve attachment-driven dynamic Groups before the model call, merge configured Browser Tools only when Browser is enabled for that Session, resolve Browser Adapter capabilities before registration, preserve explicit Passthrough scope, deduplicate conflicting names deterministically, and keep the resolved catalog isolated per Session/run。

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

### Requirement: Session Tool bindings SHALL be durable through an abstract Port

The Runtime SHALL persist Session Tool binding metadata through a replaceable Persistence Port. The Port SHALL store Skill identity, Provider identity, Tool names, Skill digest, revision, and status, but SHALL NOT store executable functions, connection objects, or credentials.

#### Scenario: File adapter restores bindings

- **WHEN** a File Persistence Runtime stores an active Session Tool binding, stops, and starts with the same data directory
- **THEN** the binding metadata is available to the new Runtime

#### Scenario: SQLite is replaceable

- **WHEN** a caller provides a non-SQLite Session Tool Binding Port
- **THEN** Core and Application use that Port without changing their Session Tool behavior

### Requirement: Skill changes SHALL reconcile automatically

Before a restored Session is used for a new model request, the Runtime SHALL compare the persisted Skill digest and Tool declaration with the current Skill. Newly declared Tools SHALL become active, removed Tools SHALL become unavailable, and the Runtime SHALL persist a new binding revision.

#### Scenario: Skill adds and removes tools

- **WHEN** a persisted binding contains `A`, `B`, `C` and the current Skill declares `A`, `D`
- **THEN** `A` remains active, `B` and `C` become unavailable, and `D` becomes active for the next model request

#### Scenario: Historical revision remains auditable

- **WHEN** automatic reconciliation creates a new binding revision
- **THEN** the previous revision remains available through the event or audit history

### Requirement: Providers SHALL be lazy and generic

The Runtime SHALL load a Provider only when a declared Session Tool is resolved, and the Provider contract SHALL support local, MCP, HTTP, and other Tool implementations without making Core depend on a specific adapter.

#### Scenario: Unused Provider is not loaded

- **WHEN** a Skill is registered but no Session activates it
- **THEN** its Provider loader is not called

#### Scenario: Provider returns a generic Tool binding

- **WHEN** a local, MCP, or HTTP Provider loads a declared Tool
- **THEN** it returns the same Tool definition and execution contract used by the Session Tool Runtime

### Requirement: Tool lifecycle SHALL be observable

The Runtime SHALL publish Session-scoped Tool activation, reconciliation, catalog resolution, request, result, failure and release events without exposing credentials or executable implementation details. Catalog events SHALL include catalog version, declared Tool IDs, workflowId and traceId.

#### Scenario: Reconciliation is observable

- **WHEN** a Skill revision adds one Tool and removes two Tools
- **THEN** the Session event history contains the revision and safe added/removed Tool names

#### Scenario: Provider failure is safe

- **WHEN** a Provider cannot load a declared Tool
- **THEN** the Runtime publishes a safe failure event and does not include the unavailable Tool in the next model catalog

#### Scenario: Catalog resolution is auditable

- **WHEN** an explicit workflow catalog is resolved for a run
- **THEN** the event includes its version, Tool IDs, workflowId and traceId without executable code or credentials

### Requirement: Session Tool Catalog SHALL filter MCP tools by registration scope

The Runtime SHALL include connected Global MCP Tools for every Session and SHALL include
connected Session MCP Tools only for their owning Session when resolving a model Tool
catalog.

#### Scenario: Global and Session MCP Tools are merged for the owner

- **WHEN** Runtime has one connected Global MCP Tool and one connected Session MCP Tool owned by Session A
- **THEN** Session A's model catalog contains both Tool definitions
- **AND** Session B's model catalog contains only the Global Tool definition

#### Scenario: Disconnected MCP Tools are absent

- **WHEN** an MCP server is pending, retrying, failed, awaiting authorization or disabled
- **THEN** its Tools are absent from the model catalog until the server is connected again

### Requirement: MCP Tools and local Functions SHALL share a Function Calling shape

The Application Tool Registry SHALL expose MCP Tools, local Functions, built-in Tools and
Plugin Tools through the same model-facing Tool definition and execution port, while
retaining a source identity that can be used for status, permissions and diagnostics.

#### Scenario: A connected remote MCP Tool becomes a model Tool

- **WHEN** a remote HTTP MCP server reports a Tool through `tools/list`
- **THEN** the Runtime exposes its name, description and input schema as a Function Calling definition
- **AND** execution routes the call through the MCP server's `tools/call` operation

#### Scenario: A connected local MCP Tool becomes a model Tool

- **WHEN** a local stdio MCP server reports a Tool through `tools/list`
- **THEN** the Runtime exposes it with the same Function Calling definition shape
- **AND** execution routes the call through the local MCP transport

#### Scenario: A local Function remains distinguishable from MCP

- **WHEN** an Application registers a local JavaScript Function
- **THEN** the model can call it through the common Tool execution port
- **AND** its source identity is local Function rather than MCP

### Requirement: Scoped MCP Tool execution SHALL enforce Session ownership

The Runtime SHALL reject a Tool request when its MCP binding belongs to another Session or
is no longer visible in the requesting Session's resolved catalog.

#### Scenario: Session B cannot call Session A's MCP Tool

- **WHEN** Session B submits the name of an MCP Tool registered for Session A
- **THEN** the Runtime returns a stable unavailable or permission failure
- **AND** it does not call the underlying MCP server

#### Scenario: Closing a Session invalidates its MCP bindings

- **WHEN** Session A closes after owning a Session-scoped MCP Tool
- **THEN** later calls using that binding fail without invoking the released transport

### Requirement: Tool status summaries SHALL separate MCP servers from model Tools

Runtime-facing status views SHALL report MCP server count and connection state separately
from the number of model-visible Function Calling Tools, because one MCP server can expose
zero, one or many Tools.

#### Scenario: One MCP server exposes multiple Tools

- **WHEN** two MCP servers are registered and only one is connected with three Tools
- **THEN** the status view reports two MCP servers and three connected MCP Tools separately

#### Scenario: A local Function does not increase MCP server count

- **WHEN** an Application registers a local Function without registering an MCP server
- **THEN** the model Tool catalog includes the Function
- **AND** the MCP server count remains unchanged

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

### Requirement: Attachment-driven Groups SHALL degrade safely

The Runtime SHALL inject a specialized attachment Group only after the corresponding parser reports ready; pending, unsupported and failed attachments SHALL retain generic attachment access without exposing an unavailable specialized Tool。

#### Scenario: Parser is still pending

- **WHEN** a Session uploads a PDF whose parser status is pending
- **THEN** the catalog contains generic attachment tools but no document tools
- **AND** the next catalog resolution may add document tools after the parser becomes ready

### Requirement: Passthrough MCP tools SHALL preserve their source identity

Session Tool Catalog SHALL expose Passthrough tools with the `mcp__<server>__<tool>` namespace and SHALL retain the registered MCP Server and Scope as the execution source.

#### Scenario: Global Passthrough is visible to authorized Sessions
- **WHEN** a connected Global MCP Server is selected for Passthrough
- **THEN** each visible Session receives its raw namespaced tool definitions
- **AND** execution calls the registered Server with the caller Session ID

#### Scenario: Session Passthrough is isolated
- **WHEN** Session A selects a Session-scoped MCP Server for Passthrough
- **THEN** Session A can discover and call its raw tools
- **AND** Session B cannot discover or execute those tools

### Requirement: Normalized and Passthrough catalogs SHALL remain separate

The resolved catalog SHALL not silently expose both a selected Normalized Browser tool and the same Server's raw MCP tools through one Browser selection.

#### Scenario: Normalized mode hides provider names
- **WHEN** a Session selects Normalized mode for an MCP-backed Browser Adapter
- **THEN** the Browser catalog contains supported `browser_*` tools
- **AND** provider-specific `mcp__*` tools are absent from that Browser selection

#### Scenario: Passthrough mode keeps raw names
- **WHEN** a Session selects Passthrough mode
- **THEN** the catalog contains only the selected raw MCP definitions for that Browser binding
- **AND** Runtime does not synthesize `browser_*` aliases

### Requirement: Tool conflicts SHALL be rejected deterministically

The catalog resolver SHALL reject or deterministically isolate a name conflict between Builtin, Normalized Browser, Passthrough MCP and local Function tools without silently replacing an existing definition.

#### Scenario: Raw MCP name conflicts with a Builtin
- **WHEN** a Passthrough MCP tool would use a reserved Builtin name
- **THEN** the catalog returns a stable conflict result
- **AND** the Builtin binding remains unchanged

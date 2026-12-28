# tool-resolver-chain Specification

## Purpose
为 Runtime 提供面向协议和抽象的动态 Tool 发现机制，使应用能够根据当前 Session 的附件与能力元信息按需贡献 CSV、PDF、XLSX 或自定义工具，同时保持模型上下文、工具执行和 Session 隔离边界清晰。

## Requirements

### Requirement: Tool Resolver SHALL use a generic context contract

Core SHALL provide a protocol-serializable Resolve Context and Resolver contract. The context SHALL include Session identity and normalized attachment name, extension, MIME, size and lifecycle status; it MAY carry scalar metadata, parser capabilities and permissions supplied by the host context, and SHALL exclude raw file content, absolute paths and credentials from default mappings.

#### Scenario: Resolver receives attachment metadata

- **WHEN** a Session has a ready CSV attachment and the Runtime resolves its catalog
- **THEN** each registered Resolver receives the Session identity and normalized attachment metadata with a dot-prefixed `extension` such as `.csv` and scalar counts or error codes in `metadata`
- **AND** the Resolver can decide whether to contribute a Tool without reading the full file

### Requirement: Resolver Chain SHALL resolve an isolated catalog before each model request

Runtime SHALL execute all registered Resolvers for the requesting Session before each model request, merge contributions deterministically, deduplicate stable Tool names, and expose only the resulting catalog to that Session. Resolver-contributed bindings SHALL NOT be filtered by the Group visibility resolver used for pre-registered Function Calling Groups.

#### Scenario: A matching resolver contributes a tool

- **WHEN** a CSV Resolver matches one ready CSV attachment and another Resolver does not match
- **THEN** the model catalog contains the CSV Tool and excludes the non-matching Resolver's Tool
- **AND** another Session's catalog is unchanged

#### Scenario: Resolver order is deterministic

- **WHEN** multiple Resolvers contribute the same Tool name
- **THEN** Runtime applies the documented priority and registration order
- **AND** the resulting catalog contains at most one definition for that name

### Requirement: Tool Contributions SHALL bind definitions to executors

Each returned Tool Contribution SHALL contain a model-facing Tool Definition and a usable execution binding. Core's Resolver Chain SHALL omit contributions whose `definition.name` or `execute` function is missing or invalid and report `invalid_contribution` in its resolution failures.

#### Scenario: Model-visible tool has an executor

- **WHEN** a Resolver contributes a CSV query Tool with a usable data source
- **THEN** the model receives its serializable definition
- **AND** a call from the same Session is dispatched to the bound abstract data source

#### Scenario: Missing executor is not exposed

- **WHEN** a Resolver returns a Tool definition without a callable `execute` function or valid name
- **THEN** Core omits that Tool from `bindings` and `definitions` and records an `invalid_contribution` failure

#### Scenario: Function Calling factory without a data source is not exposed

- **WHEN** a host creates a prebuilt Function Calling Resolver (`createAttachmentToolResolver`, `createCsvToolResolver`, `createJsonToolResolver`, `createDocumentToolResolver`, `createPdfToolResolver` or `createSpreadsheetToolResolver`) without a configured `dataSource`
- **THEN** the Resolver returns an empty contribution list even when attachment metadata matches
- **AND** the model never sees a Tool that would only fail with a missing-data-source error

### Requirement: Function Calling Resolver Factories SHALL be explicit and subpath-exported

Function Calling SHALL export CSV, Document/PDF and Spreadsheet/XLSX Resolver Factories through stable subpaths (`function-calling/csv`, `function-calling/document`, `function-calling/spreadsheet`), alongside Attachment and JSON factories. Importing a subpath or constructing a factory SHALL not mutate a Runtime catalog; only explicit Runtime registration SHALL make the Resolver eligible for catalog resolution.

#### Scenario: Consumer registers a CSV Resolver

- **WHEN** an application imports `@nexum/function-calling/csv` and registers `createCsvToolResolver({ dataSource })`
- **THEN** the Resolver participates in future Session catalog resolution
- **AND** importing the module alone exposes no CSV Tool

#### Scenario: Consumer defines a custom Resolver

- **WHEN** an application registers a custom Resolver with the Runtime
- **THEN** the custom Resolver receives the same Core context contract and can contribute protocol-compatible Tools
- **AND** Core does not require a CSV, PDF or XLSX-specific branch

### Requirement: Host global built-in Tool names SHALL take precedence over Function Calling collisions

When a Function Calling Group or Resolver contributes a Tool whose name already exists in the host's global built-in definitions, the Session catalog SHALL retain the host global definition and route calls to the host global Tool port. Skill-scoped Session Tools keep their existing precedence over host global Tools.

#### Scenario: Attachment Resolver does not change built-in attachment_read schema

- **WHEN** the host provides built-in `attachment_search` and `attachment_read` global definitions and registers `createAttachmentToolResolver({ dataSource })`
- **THEN** the model always sees the host built-in `attachment_search` and `attachment_read` schemas whether or not a ready attachment exists
- **AND** non-colliding Resolver Tools such as `attachment_list` and `attachment_status` still appear when matched

### Requirement: Host Loop Hooks SHALL run before dynamic Tool resolution
Before a model request resolves the Session Tool catalog, Application Runtime SHALL execute the configured host Loop Hook for the prompt lifecycle phase so host-owned resolver gates can observe the current Prompt.

#### Scenario: Host prompt gate enables a Session Tool
- **WHEN** a host Hook marks Session A as explicitly requesting a capability during `prompt.received`
- **THEN** the next catalog resolution for Session A may include the gated Tool
- **AND** a Session without the explicit request does not receive that Tool

#### Scenario: Host prompt gate does not leak across Sessions
- **WHEN** a host Hook marks Session A as explicitly requesting a capability
- **THEN** Session B's catalog remains governed by Session B's own Hook state

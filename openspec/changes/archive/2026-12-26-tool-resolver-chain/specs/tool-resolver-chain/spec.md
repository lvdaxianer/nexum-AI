# Spec Delta

## Purpose

为 Runtime 提供面向协议和抽象的动态 Tool 发现机制，使应用能够根据当前 Session 的附件与能力元信息按需贡献 CSV、PDF、XLSX 或自定义工具，同时保持模型上下文、工具执行和 Session 隔离边界清晰。

## ADDED Requirements

### Requirement: Tool Resolver SHALL use a generic context contract

Core SHALL provide a protocol-serializable Resolve Context and Resolver contract. The context SHALL include Session identity, attachment name, normalized extension, MIME, size, lifecycle status, parser capabilities, permissions and safe scalar metadata, while excluding raw file content, absolute paths, credentials and parser instances.

#### Scenario: Resolver receives attachment metadata

- **WHEN** a Session has a ready CSV attachment and the Runtime resolves its catalog
- **THEN** each registered Resolver receives the Session identity and normalized attachment metadata
- **AND** the Resolver can decide whether to contribute a Tool without reading the full file

### Requirement: Resolver Chain SHALL resolve an isolated catalog before each model request

Runtime SHALL execute all registered Resolvers for the requesting Session before each model request, merge contributions deterministically, deduplicate stable Tool names, and expose only the resulting catalog to that Session.

#### Scenario: A matching resolver contributes a tool

- **WHEN** a CSV Resolver matches one ready CSV attachment and another Resolver does not match
- **THEN** the model catalog contains the CSV Tool and excludes the non-matching Resolver's Tool
- **AND** another Session's catalog is unchanged

#### Scenario: Resolver order is deterministic

- **WHEN** multiple Resolvers contribute the same Tool name
- **THEN** Runtime applies the documented priority and registration order
- **AND** the resulting catalog contains at most one definition for that name

### Requirement: Tool Contributions SHALL bind definitions to executors

Each returned Tool Contribution SHALL contain a model-facing Tool Definition and its execution implementation or stable execution binding. Runtime SHALL reject or omit a contribution that cannot be executed through the current Session registry.

#### Scenario: Model-visible tool has an executor

- **WHEN** a Resolver contributes a CSV query Tool
- **THEN** the model receives its serializable definition
- **AND** a call from the same Session is dispatched to the bound abstract data source

#### Scenario: Missing executor is not exposed

- **WHEN** a Resolver returns a Tool definition without a usable executor
- **THEN** Runtime does not expose that Tool in the model catalog
- **AND** it returns a stable configuration failure through the resolver result or diagnostics boundary

### Requirement: Function Calling Resolver Factories SHALL be explicit and subpath-exported

Function Calling SHALL export CSV, Document/PDF and Spreadsheet/XLSX Resolver Factories through stable subpaths. Importing a subpath or constructing a factory SHALL not mutate a Runtime catalog; only explicit Runtime registration SHALL make the Resolver eligible for catalog resolution.

#### Scenario: Consumer registers a CSV Resolver

- **WHEN** an application imports `@nexum/function-calling/csv` and registers `createCsvToolResolver({ dataSource })`
- **THEN** the Resolver participates in future Session catalog resolution
- **AND** importing the module alone exposes no CSV Tool

#### Scenario: Consumer defines a custom Resolver

- **WHEN** an application registers a custom Resolver with the Runtime
- **THEN** the custom Resolver receives the same Core context contract and can contribute protocol-compatible Tools
- **AND** Core does not require a CSV, PDF or XLSX-specific branch

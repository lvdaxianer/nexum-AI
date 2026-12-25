# Spec Delta

## Purpose

为 Nexum 提供与 Agent 实现解耦、可通过协议传输并可按 Tool 或 Tool Group 显式注入的预制 Function Calling 能力，保证工具目录、权限和执行结果具有稳定边界。

## ADDED Requirements

### Requirement: Tool contracts SHALL be protocol serializable

Function Calling SHALL define serializable Tool definitions, Tool Groups, invocations, results, errors and source citations without depending on a concrete Agent, model provider, UI or transport.

#### Scenario: Serialize a Tool definition
- **WHEN** a host registers a Tool with its identifier, version, schemas and safety level
- **THEN** the resulting catalog contains only JSON-serializable protocol fields

#### Scenario: Serialize a failed invocation
- **WHEN** a Tool execution fails with a caller-safe error
- **THEN** the result contains a stable status and structured error without stack traces, credentials or implementation objects

### Requirement: Tool modules SHALL be public through stable subpaths

The published Nexum package SHALL build and expose every built-in Function Calling module through documented `nexum-ai/function-calling/...` subpaths with compiled JavaScript and matching declarations.

#### Scenario: Import a CSV module
- **WHEN** a consumer imports `nexum-ai/function-calling/csv`
- **THEN** the package resolves the compiled CSV Tool Group and its declarations without accessing workspace source files

#### Scenario: Import the registry contract
- **WHEN** a consumer imports `nexum-ai/function-calling`
- **THEN** the package resolves the public Tool, Group and Registry contract without requiring a concrete Agent runtime

### Requirement: Tool registration SHALL be explicit and composable

The registry SHALL accept individual Tools and complete Tool Groups, reject conflicting identifiers, and expose only explicitly registered definitions to the Agent catalog.

#### Scenario: Register one Tool
- **WHEN** a host registers only `csv_inspect`
- **THEN** the catalog contains `csv_inspect` and excludes the other CSV Tools

#### Scenario: Register multiple Groups
- **WHEN** a host registers `attachment.readonly` and `dataset.csv`
- **THEN** the catalog contains the union of both Groups with deterministic ordering and no duplicate identifiers

#### Scenario: Reject a conflicting Tool
- **WHEN** a host registers a Tool identifier already owned by another registered Tool
- **THEN** registration fails with a stable conflict error and the existing Tool remains unchanged

### Requirement: Runtime SHALL not inject Function Calling Tools by default

A newly created registry or Session Tool catalog SHALL contain no Function Calling Tool unless the host explicitly registers the Tool or Group for that scope.

#### Scenario: Empty default catalog
- **WHEN** a host creates a Runtime without registering Function Calling Tools
- **THEN** the model catalog contains no Function Calling Tool

#### Scenario: Unregistered execution is rejected
- **WHEN** a Session invokes a Tool that is not in its resolved catalog
- **THEN** execution returns a stable unavailable result and does not call an executor

### Requirement: Tool execution SHALL depend on abstract capability ports

Prebuilt Tools SHALL receive abstract capability ports and SHALL not access concrete filesystems, databases, HTTP clients, Agent loops, UI state or model SDKs directly.

#### Scenario: Bind CSV to different data sources
- **WHEN** the host supplies a CSV data source backed by an attachment or another storage adapter
- **THEN** the same CSV Tool definitions execute through that source without changing the Tool catalog

#### Scenario: Missing capability port
- **WHEN** a host registers a Tool Group whose required capability port is unavailable
- **THEN** the Tool is unavailable with a stable configuration error and is not executed

### Requirement: Built-in Tool Groups SHALL declare safety levels

Each built-in Tool Group SHALL declare whether it is `readonly`, `write` or `execute`; write and execute Groups SHALL require explicit host authorization and SHALL not be enabled by a read-only Group.

#### Scenario: Register a read-only Group
- **WHEN** a host registers `attachment.readonly`
- **THEN** attachment search and bounded read Tools may appear, but no write or execute Tool is added

#### Scenario: Attempt implicit Shell activation
- **WHEN** a host registers a CSV or attachment Group without an explicit Shell authorization
- **THEN** Shell Tools remain absent from the catalog and cannot execute

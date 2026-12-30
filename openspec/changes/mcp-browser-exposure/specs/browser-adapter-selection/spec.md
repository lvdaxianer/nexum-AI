# Spec Delta

## ADDED Requirements

### Requirement: MCP Registry SHALL be the sole MCP registration source

Browser Passthrough and MCP-backed Browser Adapter SHALL reference the existing MCP registration, connection, credential and scope lifecycle instead of creating a second MCP registry.

#### Scenario: Passthrough references a registered Server
- **WHEN** a Session selects Passthrough for a connected MCP Server
- **THEN** Runtime resolves tools through the existing MCP Registry
- **AND** execution uses the existing MCP Tool call path

#### Scenario: Normalized MCP Adapter references a registered Server
- **WHEN** a Session selects a Normalized Adapter backed by an MCP Server
- **THEN** the Adapter receives the existing MCP capability and selected Server reference
- **AND** Runtime does not create a duplicate MCP connection

### Requirement: Browser selection SHALL distinguish Passthrough from Normalized

Runtime SHALL require an explicit Browser selection mode and SHALL never infer a Normalized Browser mapping from an MCP tool name or input schema.

#### Scenario: Passthrough exposes raw tools
- **WHEN** the selected mode is `passthrough`
- **THEN** the model receives the selected Server's `mcp__<server>__<tool>` definitions
- **AND** the model does not receive generated `browser_*` definitions from that selection

#### Scenario: Normalized exposes Browser Contract tools
- **WHEN** the selected mode is `normalized` with an Adapter ID
- **THEN** the model receives only Browser Contract tools supported by that Adapter
- **AND** raw provider tool names remain behind the Adapter boundary

### Requirement: Browser selection SHALL not fallback across providers

Runtime SHALL return a stable unavailable or unsupported result when the explicitly selected Server or Adapter cannot satisfy a request, and SHALL not invoke another provider automatically.

#### Scenario: Selected MCP Server is unavailable
- **WHEN** the selected Passthrough or Normalized MCP Server is disconnected
- **THEN** Runtime returns a stable unavailable result
- **AND** no other MCP Server or Browser Adapter receives the request

#### Scenario: Selected Adapter lacks a capability
- **WHEN** a Normalized request requires a capability absent from the selected Adapter
- **THEN** Runtime returns `browser_unsupported_capability`
- **AND** no alternate Adapter receives the request

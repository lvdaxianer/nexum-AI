# Spec Delta

## ADDED Requirements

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

#### Scenario: Similar Browser tools use separate namespaces
- **WHEN** a Normalized Browser tool and a raw MCP tool represent similar behavior
- **THEN** the Normalized tool keeps the `browser_*` name
- **AND** the raw tool keeps its `mcp__*` name without implicit substitution

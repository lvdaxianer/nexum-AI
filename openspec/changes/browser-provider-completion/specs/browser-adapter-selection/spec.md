# Spec Delta

## ADDED Requirements

### Requirement: Standard Browser Providers SHALL be selectable by Adapter ID

Runtime SHALL expose Chrome DevTools, browser-use MCP and Browserbase through independent stable Adapter IDs when their integrations are configured.

#### Scenario: Chrome DevTools is selected
- **WHEN** the user selects Adapter `chrome-devtools` in Normalized Mode
- **THEN** Browser actions use the configured CDP transport
- **AND** Runtime does not start a local browser fallback

#### Scenario: browser-use MCP is selected
- **WHEN** the user selects Adapter `browser-use` in Normalized Mode
- **THEN** mapped Browser actions execute through the selected MCP Server
- **AND** raw provider tool names remain behind the Adapter boundary

#### Scenario: Browserbase is selected
- **WHEN** the user selects Adapter `browserbase` in Normalized Mode
- **THEN** Runtime creates and closes a Browserbase-owned remote Browser Session
- **AND** credentials are resolved by reference rather than Adapter configuration plaintext

### Requirement: Unknown MCP tools SHALL require explicit Passthrough

Runtime SHALL NOT infer a Normalized Browser mapping for an unknown MCP tool; an unmapped MCP Server SHALL be usable only through explicitly scoped Passthrough.

#### Scenario: Unmapped MCP is used through Passthrough
- **WHEN** the user selects Passthrough for an MCP Server and scope
- **THEN** the Server's raw tools are exposed with their MCP namespace
- **AND** execution follows existing MCP ownership and Permission checks

#### Scenario: Unmapped MCP is not silently normalized
- **WHEN** an MCP Server has no registered Browser Adapter mapping
- **THEN** its raw tools are absent from Normalized Browser definitions
- **AND** Runtime does not call an alternative Adapter automatically

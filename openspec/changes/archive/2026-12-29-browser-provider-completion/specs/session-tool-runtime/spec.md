# Spec Delta

## ADDED Requirements

### Requirement: Browser control tools SHALL be capability filtered per Session

Runtime SHALL expose Browser Console, Network, request and login tools only when the selected Adapter declares the corresponding capability for the current Session.

#### Scenario: Unsupported diagnostics are absent
- **WHEN** a selected Adapter does not declare Network capability
- **THEN** `browser_network_requests` is absent from that Session's catalog
- **AND** a crafted call returns `browser_unsupported_capability` without reaching the Backend

#### Scenario: Browser request uses the selected Adapter
- **WHEN** a Session calls `browser_request` with a current authorized Page
- **THEN** execution routes to the selected Adapter's Backend
- **AND** another registered Adapter does not receive the request

### Requirement: Browser Passthrough SHALL remain Session-scoped

Raw MCP Browser tools SHALL be included only for the explicitly selected Server and scope, and SHALL remain distinguishable from Normalized Browser tools.

#### Scenario: Session scope is isolated
- **WHEN** Session A enables Passthrough for a Session-scoped MCP Server
- **THEN** Session A can discover and call that Server's raw tools
- **AND** Session B cannot discover or call them

#### Scenario: Normalized and Passthrough namespaces remain separate
- **WHEN** a Normalized Adapter and Passthrough Server expose similarly named tools
- **THEN** Normalized tools use the Nexum Browser namespace
- **AND** raw MCP tools keep their `mcp__<server>__<tool>` identity

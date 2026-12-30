# browser-adapter-selection Specification

## Purpose

为 Nexum 提供用户可配置、可选择且能力透明的 Browser Adapter 机制，使普通 Agent 能通过统一 Browser Tools 使用不同的浏览器 MCP，同时允许用户显式使用尚未完成语义适配的 MCP 原始 Tools。

## Requirements

### Requirement: Browser capability SHALL be opt-in

Runtime SHALL only initialize Browser Adapter resources and register Browser Tools when Browser is explicitly enabled in the effective configuration.

#### Scenario: Browser is not configured
- **WHEN** an Agent starts without an enabled Browser configuration
- **THEN** Runtime does not connect a Browser MCP or start a browser process
- **AND** the Agent Tool Catalog does not contain Nexum Browser Tools

#### Scenario: Browser is enabled
- **WHEN** an Agent starts with a valid Browser Adapter configuration
- **THEN** Runtime initializes only the selected Adapter resources
- **AND** the next Agent Tool Catalog contains the tools allowed by that Adapter

### Requirement: Users SHALL control the active Browser Adapter

Runtime SHALL allow the user to select an enabled Browser Adapter by stable ID, and SHALL NOT silently replace the selected Adapter during a Session.

#### Scenario: User selects an Adapter
- **WHEN** a Session is configured with Adapter `playwright-mcp`
- **THEN** Browser actions are routed through that Adapter
- **AND** another configured Adapter is not invoked for the same action

#### Scenario: Selected Adapter becomes unavailable
- **WHEN** the selected Adapter cannot connect or becomes unavailable
- **THEN** Runtime returns a stable unavailable result
- **AND** Runtime does not silently switch to a different Adapter

### Requirement: Normalized Mode SHALL expose only Nexum Browser Tools

In Normalized Mode, Runtime SHALL expose the Nexum Browser Contract to the model and SHALL keep Provider-specific MCP tool names and argument shapes behind the Adapter boundary.

#### Scenario: Playwright MCP is selected in Normalized Mode
- **WHEN** the selected Adapter maps Playwright MCP tools to the Browser Contract
- **THEN** the model receives Nexum Browser Tool definitions
- **AND** the model does not receive raw Playwright MCP tool definitions

### Requirement: Passthrough Mode SHALL be explicitly enabled

Runtime SHALL expose raw Tools from a configured MCP Server only when the user explicitly enables Passthrough Mode for that Server and Session scope.

#### Scenario: Passthrough is disabled
- **WHEN** an MCP Server is connected but Passthrough Mode is disabled
- **THEN** its raw MCP Tools are not added to the Browser Tool Catalog
- **AND** the Server remains available to a Normalized Adapter if one is configured

#### Scenario: Passthrough is enabled
- **WHEN** the user enables Passthrough Mode for a connected MCP Server
- **THEN** the Server's current raw Tool definitions are added to the Session Tool Catalog
- **AND** execution routes through the existing MCP registration scope and permission checks

### Requirement: Adapter capabilities SHALL determine Browser Tool exposure

Runtime SHALL discover the selected Adapter capabilities and SHALL expose only Browser Tools backed by those capabilities.

#### Scenario: Adapter lacks Network observation
- **WHEN** the selected Adapter does not advertise `browser.network`
- **THEN** Network inspection Tools are absent or return `browser_unsupported_capability` according to the configured Tool policy
- **AND** navigation and interaction Tools remain available when supported

### Requirement: Browser selection SHALL not fallback across providers

Runtime SHALL return a stable unavailable or unsupported result when the explicitly selected Server or Adapter cannot satisfy a request, and SHALL not invoke another provider automatically.

#### Scenario: Fallback is not allowed
- **WHEN** a Browser action fails because the selected Adapter lacks the required capability
- **THEN** Runtime returns `browser_unsupported_capability`
- **AND** no other Adapter receives the action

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

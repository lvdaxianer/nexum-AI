# Spec Delta

## ADDED Requirements

### Requirement: Browser Runtime SHALL initialize only the selected source

Browser Runtime SHALL initialize the explicitly selected Native Adapter or MCP-backed Adapter, and SHALL not connect or start any unselected Browser provider.

#### Scenario: Browser is not configured
- **WHEN** a Runtime starts without Browser selection
- **THEN** no Browser Adapter or Browser MCP resource is initialized
- **AND** no Browser Contract tool is advertised

#### Scenario: One Browser source is selected
- **WHEN** a Session selects one Browser source
- **THEN** only that source is initialized for the Session
- **AND** other registered Browser sources are not invoked

### Requirement: MCP-backed Browser Runtime SHALL use existing MCP lifecycle

An MCP-backed Browser Adapter SHALL use the selected MCP Server, scope and credential boundary from the existing MCP Runtime, and SHALL release only resources owned by the Browser binding.

#### Scenario: Session-scoped MCP Browser closes
- **WHEN** the owner Session is deleted
- **THEN** its Browser binding releases pages and Browser-owned state
- **AND** the existing Session-scoped MCP lifecycle removes its MCP registration according to MCP policy

#### Scenario: Browser binding closes
- **WHEN** the Browser Runtime closes while the MCP Server is still shared
- **THEN** it closes only Browser-owned resources
- **AND** it does not remove an unrelated Global MCP registration

### Requirement: Browser credentials SHALL remain reference-based

Browser selection and Adapter inputs SHALL contain credential references only; raw passwords, tokens, cookies and authorization headers SHALL not enter Browser tools, events or model-visible results.

#### Scenario: Adapter login uses a credential reference
- **WHEN** an authorized Session requests Browser login with `credentialRef`
- **THEN** the selected integration resolves the credential inside its boundary
- **AND** the model-visible request and result contain no credential value

#### Scenario: Raw credential input is rejected
- **WHEN** a Browser selection or tool input contains a password, Cookie or Authorization value
- **THEN** Runtime returns a stable validation error
- **AND** the selected backend or MCP Server receives no request

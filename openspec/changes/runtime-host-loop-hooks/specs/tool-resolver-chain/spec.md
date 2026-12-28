# Spec Delta

## ADDED Requirements

### Requirement: Host Loop Hooks SHALL run before dynamic Tool resolution
Before a model request resolves the Session Tool catalog, Application Runtime SHALL execute the configured host Loop Hook for the prompt lifecycle phase so host-owned resolver gates can observe the current Prompt.

#### Scenario: Host prompt gate enables a Session Tool
- **WHEN** a host Hook marks Session A as explicitly requesting a capability during `prompt.received`
- **THEN** the next catalog resolution for Session A may include the gated Tool
- **AND** a Session without the explicit request does not receive that Tool

#### Scenario: Host prompt gate does not leak across Sessions
- **WHEN** a host Hook marks Session A as explicitly requesting a capability
- **THEN** Session B's catalog remains governed by Session B's own Hook state


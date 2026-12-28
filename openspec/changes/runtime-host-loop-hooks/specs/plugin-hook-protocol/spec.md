# Spec Delta

## ADDED Requirements

### Requirement: Runtime SHALL compose host and Plugin Loop Hooks
Application Runtime SHALL accept an optional host Loop Hook and execute it together with the active Plugin Loop Hooks for the same lifecycle input. The combined result SHALL preserve Plugin and host runtime messages in deterministic order.

#### Scenario: Host and Plugin hooks both return runtime messages
- **WHEN** a lifecycle phase is executed with a host Hook and an active Plugin Hook
- **THEN** both Hooks are invoked for that phase
- **AND** the returned runtime messages contain Plugin messages first and host messages second

#### Scenario: Host Hook is omitted
- **WHEN** a lifecycle phase is executed without a host Hook
- **THEN** active Plugin Hooks retain their existing behavior and result


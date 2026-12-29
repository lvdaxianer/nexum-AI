# Spec Delta

## MODIFIED Requirements

### Requirement: Browser sessions SHALL be isolated and capability-aware

每个 Browser Session MUST 绑定 Workspace，并可选绑定 owner Session；Runtime MUST 只暴露当前选中 Backend 或 Adapter 实际支持的 Browser 能力。

#### Scenario: Session ownership is enforced
- **WHEN** Session B tries to observe or act on a Browser Session owned by Session A
- **THEN** the request fails with a stable ownership error
- **AND** the browser backend receives no action

#### Scenario: Backend capabilities are advertised
- **WHEN** a Runtime starts with a headless backend
- **THEN** its capability advertisement includes only supported browser operations
- **AND** the Runtime does not advertise headed-only controls

#### Scenario: Selected Adapter capabilities are advertised
- **WHEN** a Runtime starts with a configured Browser Adapter
- **THEN** its Browser Session capability advertisement is derived from that selected Adapter
- **AND** a capability unsupported by the selected Adapter is not presented as available

#### Scenario: Browser is optional
- **WHEN** a Runtime starts without an enabled Browser Adapter
- **THEN** no Browser Session is created and no Browser Tool is advertised
- **AND** existing non-Browser Agent behavior remains unchanged

# test-workbench-runtime Specification

## Purpose

Test Workbench 使用一个统一配置的本地 API 端点，让后端与 UI 访问同一个 Runtime，从而在自定义端口下仍然能够看到 Plugin 等运行时能力。

## Requirements

### Requirement: Test Workbench SHALL align UI and API endpoints

Test Workbench SHALL derive the local backend endpoint from one configuration value and SHALL use that endpoint both for the Nexum Server listener and the Vite UI client.

#### Scenario: Default endpoint alignment

- **WHEN** the Workbench API port is not configured
- **THEN** the Nexum Server listens on port `4097` and the UI client targets `http://127.0.0.1:4097`

#### Scenario: Custom endpoint alignment

- **WHEN** the Workbench API port is configured as `4099`
- **THEN** the Nexum Server listens on port `4099` and the UI client targets `http://127.0.0.1:4099`

### Requirement: Test Workbench SHALL preserve configured runtime capabilities

Changing the Workbench API port SHALL only change the local transport endpoint; it SHALL NOT omit the Plugin Registry or automatic Plugin configuration from the Runtime.

#### Scenario: Plugin visibility on a custom port

- **WHEN** the Workbench starts with a custom API port
- **THEN** the Plugin list endpoint on that port includes the registered `requirement-orchestration` Plugin

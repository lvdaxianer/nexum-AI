# Spec Delta

## Purpose

为 Test Workbench 提供一致且可验证的本地运行入口，使 UI 与后端 Server 始终连接到同一个配置的 Runtime，从而确保已注册的 Plugin、MCP 和其他运行时能力不会因启动配置漂移而消失。

## ADDED Requirements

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

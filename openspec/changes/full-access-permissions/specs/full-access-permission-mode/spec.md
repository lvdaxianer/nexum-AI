# Spec Delta

## Purpose

为用户提供与“完全访问”名称一致的权限模式，使用户明确选择该模式后，Runtime 不再为工具执行创建逐次权限询问，同时保留明确拒绝和更底层执行边界。

## ADDED Requirements

### Requirement: Full access SHALL allow every Permission Broker request

When the global policy contains the full-access marker `action = "*"`, `resource = "*"`, and `effect = "allow"`, the Permission Broker SHALL return `allow` for every matching tool request, including external resources, dangerous Shell commands, and requests marked `requiresExplicitConsent`.

#### Scenario: Full access allows an external path

- **WHEN** a Session with the full-access marker requests `/tmp/outside.txt` with `requiresExplicitConsent`
- **THEN** Permission Broker returns `allow`
- **AND** no pending permission request is created

#### Scenario: Full access allows a dangerous Shell command

- **WHEN** a Session with the full-access marker requests a destructive Shell command
- **THEN** Permission Broker returns `allow`
- **AND** the request is not downgraded to `ask` solely because it is dangerous

### Requirement: Explicit deny SHALL remain stronger than full access

When a matching deny rule exists, the Permission Broker SHALL return `deny` before applying the full-access marker.

#### Scenario: Full access does not override an explicit deny

- **WHEN** a full-access marker and a matching deny rule both apply to a request
- **THEN** Permission Broker returns `deny`
- **AND** no pending permission request is created

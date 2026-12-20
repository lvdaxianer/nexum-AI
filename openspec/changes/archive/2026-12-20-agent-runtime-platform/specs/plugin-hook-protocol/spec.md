# Spec Delta

## ADDED Requirements

### Requirement: Capability activation SHALL emit auditable lifecycle facts

Skill、Plugin 和 MCP 的发现、trust 变化、激活请求、批准、拒绝和失败 SHALL 产生带稳定 capability identity 的安全事件。

#### Scenario: Capability activation is rejected
- **WHEN** capability 因 trust 或 permission policy 被拒绝
- **THEN** Runtime 发布拒绝事实并包含稳定拒绝原因
- **AND** 不发布 secret、内部路径或原始异常

### Requirement: Hook execution SHALL not replace authorization

Capability hook 的失败、超时或 fail-open 行为不得成为高风险工具的唯一安全屏障；高风险工具 SHALL 继续经过 Permission Broker。

#### Scenario: Hook fails before a dangerous tool
- **WHEN** hook 失败或超时且工具属于高风险操作
- **THEN** Permission Broker 仍决定是否允许工具
- **AND** Hook 失败不得被解释为授权成功

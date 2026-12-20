# Spec Delta

## ADDED Requirements

### Requirement: MCP registration SHALL expose a verifiable manifest

每个 MCP server SHALL 暴露稳定 ID、transport、来源、版本或 config digest、tools/resources/prompts 能力和声明权限；manifest 不完整时不得静默激活。

#### Scenario: Inspect an MCP server before activation
- **WHEN** 调用方读取 MCP server detail
- **THEN** 响应包含来源、transport、能力摘要和声明权限
- **AND** 不暴露 credential 内容

### Requirement: MCP trust SHALL gate activation policy

MCP server SHALL 有可观察 trust 状态；unknown 或 digest 变化的 server SHALL 按策略要求显式审核，且 trust 不得绕过单次工具 Permission。

#### Scenario: Changed MCP config requires review
- **WHEN** 已登记 MCP 的配置 digest 变化
- **THEN** server 进入 review-required 或 unavailable 状态
- **AND** Runtime 不得自动恢复旧授权到新配置

### Requirement: Session SHALL pin MCP capability identity

Session 使用 MCP capability 时 SHALL 记录 server identity、manifest digest 和 activation scope，使恢复后的 Session 能判断能力是否仍是同一版本。

#### Scenario: Restore a Session with a missing MCP version
- **WHEN** Session 恢复时绑定的 MCP digest 不再存在
- **THEN** Session 暴露安全的 capability unavailable 状态
- **AND** 不自动调用替代 MCP server

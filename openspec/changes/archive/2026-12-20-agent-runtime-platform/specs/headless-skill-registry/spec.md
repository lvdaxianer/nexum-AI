# Spec Delta

## ADDED Requirements

### Requirement: Skill SHALL expose a verifiable capability manifest

每个可注册 Skill SHALL 暴露稳定 ID、版本、来源、digest、能力类型和声明权限；缺失关键 manifest 字段的 Skill SHALL 不能进入 ready 状态。

#### Scenario: Register a valid Skill manifest
- **WHEN** 调用方注册包含完整来源和 digest 的 Skill
- **THEN** Registry 返回 manifest 摘要并保留声明权限
- **AND** Session 可以按该 digest 绑定 Skill

### Requirement: Skill trust SHALL be distinct from permission

Registry SHALL 为 Skill 暴露 builtin、verified、local、unknown 或 blocked 等 trust 状态；trust 判断不得替代 Permission Broker 的工具授权。

#### Scenario: Unknown Skill requires explicit activation
- **WHEN** unknown Skill 请求被 Session 激活
- **THEN** Runtime 展示来源、digest 和声明权限
- **AND** 未通过激活策略前不得向模型提供该 Skill

### Requirement: Session SHALL pin the activated Skill version

Session Skill binding SHALL 固定 skill ID 和 digest；检测到来源内容变化时 SHALL 标记 binding 需要重新审核。

#### Scenario: Skill digest changes
- **WHEN** 已绑定 Skill 的 digest 与当前来源不一致
- **THEN** Session 将该 Skill 标记为 unavailable 或 review-required
- **AND** 不静默继续使用新内容

# Spec Delta

## ADDED Requirements

### Requirement: Registry SHALL hide invalid owned Skill packages

当 Registry 重新扫描已注册的 Session Skill 来源且主说明文件、frontmatter 或受控文件清单已经失效时，Registry MUST 将其视为不可用，不得返回带有可执行 `read` 能力的 Skill 包。

#### Scenario: Removed Session Skill directory is not readable

- **GIVEN** Session A 的注册 Skill 元数据仍存在，但受控目录已被删除
- **WHEN** Registry 查询该 Session Skill
- **THEN** 查询结果不包含可读取的 Skill 包
- **AND** 查询不会抛出原始文件系统异常

#### Scenario: Invalid refreshed source remains isolated

- **GIVEN** Session A 有一个失效 Skill，Global 仍有其他 ready Skill
- **WHEN** Registry 刷新 Session A 的来源
- **THEN** 失效 Skill 被排除或标记为不可用
- **AND** 其他 Global Skill 继续可查询和激活

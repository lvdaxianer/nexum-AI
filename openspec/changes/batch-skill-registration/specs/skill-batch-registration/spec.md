# Skill 批量注册与清理一致性规范

## ADDED Requirements

### Requirement: 批量注册 Global Skill
系统 MUST 允许 `POST /api/nexum/skills/register` 接收 `[{"name":"...","path":"/absolute/path"}]`，成功时按输入顺序返回 Skill 摘要数组。单个对象格式 MUST 继续兼容。

#### Scenario: 全部成功
- **当** 批次中的每个源目录都有效且名称唯一
- **那么** 所有 Skill 都复制到 `skillRoot/.nexum/skills/<name>`，元数据全部落库，并返回对应摘要

#### Scenario: 中途失败
- **当** 任意一项校验、复制或元数据写入失败
- **那么** 整批失败，并清理本批次已创建的受控副本和元数据

### Requirement: 批量注册 Session Skill
系统 MUST 允许 `POST /api/nexum/session/<sessionID>/skills` 接收同样的对象数组，并将 Skill 写入 `skillRoot/.nexum/sessions/<sessionID>/skills/<name>`，再按现有权限规则建立 binding。

#### Scenario: 数组请求写入 Session 受控目录
- **当** Session 存在且批次中的源目录有效
- **那么** 所有 Skill 都写入当前 Session 的受控目录，并建立对应 binding

### Requirement: 有界幂等
系统 MUST 限制单批最多 64 项；同一批次内名称不得重复；已有同名且 digest 相同的项 MUST 视为幂等成功，已有同名但 digest 不同的项 MUST 拒绝整批且不得覆盖原项。

#### Scenario: 冲突批次不覆盖已有 Skill
- **当** 批次包含已有同名但 digest 不同的 Skill
- **那么** 请求失败且原 Skill、受控副本和元数据保持不变

### Requirement: Session 删除一致性
删除 Session Skill 时，系统 MUST 同时删除受控副本、元数据和 binding。元数据删除失败时 MUST 恢复删除前的元数据并返回失败；成功删除 Session 后 MUST 清理该 Session 的残留元数据。

#### Scenario: 元数据清理失败时保留受控副本
- **当** 元数据删除失败
- **那么** 系统返回失败且不删除受控副本；若受控副本删除失败，系统恢复原元数据并返回失败

### Requirement: Runtime Tool
`skill_registry` MUST 提供 `register_many` 和 `add_many`，输入为 `skills` 数组，沿用显式 `scope` 和权限审批；原有单项 operation 不得移除。

#### Scenario: Runtime Tool 批量注册
- **当** 模型传入合法的 `scope` 和 `skills` 数组
- **那么** Runtime 返回按输入顺序排列的结果，并保留单项 operation 的兼容性

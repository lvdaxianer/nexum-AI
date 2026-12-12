# Spec Delta

## Purpose

为全局和 Session Skill 提供统一、安全且无需扫描磁盘即可查询的 metadata index，使模型 catalog、管理页面和 Runtime Tool 可以快速获得描述，同时把完整 Skill 内容和惰性执行能力留在激活阶段。

## ADDED Requirements

### Requirement: Index SHALL represent global and Session ownership

Metadata index SHALL 为每条 Skill 记录来源类型、可见范围和所属 Session；全局 builtin 与 registered Skill 位于全局命名空间，Session Skill 位于对应 Session 命名空间，查询 SHALL 按调用方可见范围过滤。

#### Scenario: List visible metadata
- **WHEN** Session A 请求 Skill catalog
- **THEN** 结果包含所有 ready 全局 Skill 和 Session A 的私有 Skill
- **AND** 结果不包含 Session B 的私有 Skill

#### Scenario: Resolve duplicate IDs by namespace
- **WHEN** 全局命名空间和 Session A 命名空间存在相同 Skill ID
- **THEN** Session A 的查询结果将 Session Skill 作为优先项
- **AND** 不影响其他 Session 对全局 Skill 的查询

### Requirement: Index SHALL retain safe catalog fields

Metadata index SHALL 保存 Skill catalog 所需的 ID、name、description、version、digest、status、relative files、Tool declarations 和更新时间；绝对路径、凭据、源文本和执行对象不得进入公共 catalog。

#### Scenario: Build catalog from metadata
- **WHEN** Runtime 为模型构建 Skill catalog
- **THEN** Runtime 仅从 index 读取轻量字段
- **AND** catalog 不触发 `SKILL.md`、references 或 scripts 的读取

#### Scenario: Hide internal paths
- **WHEN** API、事件、页面或模型读取 metadata
- **THEN** 响应只返回安全标识或受控相对路径
- **AND** 不返回宿主绝对路径

### Requirement: Index SHALL reconcile source changes

系统 SHALL 在添加、更新、刷新、启动恢复或显式校验时重建受影响 Skill 的 metadata；源文件 digest、Tool declarations 或校验状态变化 SHALL 使后续 catalog 和 binding reconcile 立即使用新值。

#### Scenario: Refresh changes declarations
- **WHEN** Skill 源文件从 Tool `A` 更新为 Tool `B` 并执行 refresh
- **THEN** index 保存新 digest 和声明
- **AND** 下一次 Session Tool catalog 不再暴露旧 Tool

#### Scenario: Source becomes unavailable
- **WHEN** index 指向的源目录被移动、删除或变为 invalid
- **THEN** 受影响记录变为不可用状态并保留安全诊断
- **AND** 无关 Skill 的 metadata 和 catalog 不受影响

### Requirement: Index writes SHALL be atomic and durable

Metadata 更新 SHALL 与源目录操作保持可恢复的一致性，支持文件、SQLite 和 PostgreSQL Persistence adapters，并在重启后恢复相同的安全摘要和归属信息。

#### Scenario: Restart restores metadata
- **WHEN** Runtime 保存 Skill metadata 后重启并使用相同 Persistence
- **THEN** 全局和 Session Skill 的摘要、digest、status、Tool declarations 和归属恢复
- **AND** 不要求调用方重新提交注册请求

#### Scenario: Concurrent metadata update
- **WHEN** 两个请求同时刷新或更新同一个 Skill
- **THEN** 系统使用序列化、版本或条件写入避免旧 metadata 覆盖新 metadata
- **AND** 最终 index 与最后一次成功源更新一致


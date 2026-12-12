# Spec Delta

## Purpose

为每个 Session 提供物理隔离、可持久化且可通过控制面管理的私有 Skill 源，使 Session Skill 不会泄漏到其他 Session，同时支持安全的添加、查询、更新、刷新和删除。

## ADDED Requirements

### Requirement: Session Skill sources SHALL use an isolated root

每个 Session 的私有 Skill SHALL 存放在配置 Skill root 下以 Session ID 命名的独立目录中，系统 SHALL 拒绝跨 Session 读取、写入或删除 Skill 源。

#### Scenario: Create a Session Skill root
- **WHEN** a Session 首次创建或首次添加私有 Skill
- **THEN** 系统在 `<skillRoot>/.nexum/sessions/<sessionID>/skills` 下建立或使用该 Session 的 Skill 目录
- **AND** 其他 Session 的 Skill 源不会被加入该 Session 的查询结果

#### Scenario: Reject cross-session source access
- **WHEN** 请求使用另一个 Session 的目录、路径穿越或符号链接指向其他 Session 的 Skill
- **THEN** 系统返回稳定的路径或授权错误
- **AND** 不读取、不修改任何跨 Session 文件

### Requirement: Session Skill metadata SHALL be durable

系统 SHALL 为每个 Session Skill 持久化安全 metadata，包括 Skill ID、名称、描述、内部路径、Session ID、digest、状态、文件清单和 Tool declarations，但 MUST NOT 持久化 Skill 源文本、可执行函数、连接或凭据。

#### Scenario: Query metadata without reading source files
- **WHEN** Session 请求私有 Skill 列表或 Skill 描述 catalog
- **THEN** 系统从 metadata index 返回结果
- **AND** 不为列表或描述查询重新读取 Skill 源文件

#### Scenario: Preserve declared tools
- **WHEN** 私有 Skill 的 `SKILL.md` 声明 Provider 和 Tool 名称
- **THEN** metadata 保存规范化后的 declarations 和 digest
- **AND** Tool Provider 实例不会写入 metadata

### Requirement: Session Skill CRUD SHALL be idempotent and source-safe

Session Skill 的添加、更新、刷新和删除 SHALL 具有稳定的资源语义和可重试行为；重复添加同一规范化资源 SHALL 不产生重复 Skill，删除和更新 SHALL 不影响其他 Session 或全局 Skill。

#### Scenario: Add a Session Skill
- **WHEN** 调用方提交有效 Skill 包或有效源地址到目标 Session
- **THEN** 系统在该 Session 私有目录中完成校验、落盘并保存 metadata
- **AND** 返回包含 Skill ID、描述、状态和 digest 的安全摘要

#### Scenario: Retry the same add
- **WHEN** 调用方使用相同 Session、规范化地址和 Skill ID 重试添加
- **THEN** 系统返回现有资源或等价结果
- **AND** 不创建第二份目录或第二条 metadata

#### Scenario: Update and refresh a Session Skill
- **WHEN** 调用方更新私有 Skill 或请求刷新
- **THEN** 系统先以临时目录完成校验，再原子替换源目录和 metadata
- **AND** 新 digest、Tool declarations 和状态在后续请求中可见

#### Scenario: Delete a Session Skill
- **WHEN** 调用方删除 Session 私有 Skill
- **THEN** 系统删除该 Session 的源目录、metadata、Skill binding 和 Session Tool binding
- **AND** 全局 Skill 与其他 Session 的状态保持不变

### Requirement: Session Skill source errors SHALL be caller-safe

Session Skill 控制面 SHALL 对无效 Skill、非法路径、冲突 ID、缺失源和部分失败返回稳定错误码、中文消息和 trace ID，不得暴露绝对路径、堆栈、凭据或原始文件内容。

#### Scenario: Invalid private Skill
- **WHEN** 添加或更新的 Skill 缺少 `SKILL.md`、frontmatter 无效或 Tool declaration 无效
- **THEN** 系统返回稳定校验错误并保留可恢复的 metadata 状态
- **AND** 该 Skill 不进入模型或 Tool catalog

#### Scenario: Partial filesystem failure
- **WHEN** 源目录替换或 metadata 写入失败
- **THEN** 系统恢复此前可用的源和 metadata，或返回明确的可恢复失败状态
- **AND** 不留下可被激活的半成品 Skill


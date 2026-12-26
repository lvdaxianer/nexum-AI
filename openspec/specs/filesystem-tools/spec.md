# filesystem-tools Specification

## Purpose
为每个 Session 提供统一、协议化且受工作区边界保护的基础文件操作能力，使 Agent 可以使用少量稳定工具完成读取、写入、删除、目录列举和内容搜索，而不需要依赖宿主实现或自行拼接 Shell 命令。

## Requirements

### Requirement: Basic filesystem tools SHALL use a stable tool set

基础文件能力 SHALL 暴露名称固定的 `read`、`write`、`delete`、`list` 和 `search` Tool，并通过抽象 capability Port 执行。

#### Scenario: Default Session receives basic tools

- **WHEN** Host creates a normal Session Tool catalog
- **THEN** the catalog contains `read`, `write`, `delete`, `list`, and `search`
- **AND** the definitions are protocol-serializable

### Requirement: Filesystem reads SHALL be Session-scoped and bounded

文件读取、目录列举和内容搜索 MUST 限制在当前 Session workspace 内，并限制偏移、长度、条数、遍历深度和输出字节数。

#### Scenario: Path traversal is rejected

- **WHEN** a Tool receives an absolute path or a path containing `..`
- **THEN** the operation fails with a stable permission or validation error
- **AND** no file outside the Session workspace is accessed

#### Scenario: Search result is bounded

- **WHEN** `search` is invoked against a workspace containing more matches than the requested limit
- **THEN** the result contains no more than the configured limit and byte bound
- **AND** the result indicates that it was truncated

### Requirement: Filesystem writes SHALL require explicit authorization

`write` 和 `delete` MUST 被标记为写操作并要求 Host 授予对应 capability；未授权或 Port 不可用时不得改变文件系统。

#### Scenario: Unauthorized delete is denied

- **WHEN** a Session invokes `delete` without the filesystem write capability
- **THEN** the Tool returns a stable configuration or permission failure
- **AND** the target path remains unchanged

#### Scenario: Workspace root cannot be deleted

- **WHEN** a Session invokes `delete` on the workspace root
- **THEN** the Tool rejects the request
- **AND** it does not recursively remove the workspace

### Requirement: Filesystem tool inputs SHALL be validated at the boundary

Tool inputs MUST reject unknown fields, empty paths where a path is required, invalid limits, oversized write content and unsafe recursive deletion values before calling the capability Port。

#### Scenario: Invalid input does not call the Port

- **WHEN** a Tool receives an unknown field or an out-of-range limit
- **THEN** it returns a stable invalid-input error
- **AND** the capability Port is not invoked

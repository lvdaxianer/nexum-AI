# Spec Delta

## ADDED Requirements

### Requirement: Child Session SHALL have an isolated workspace identity

每个本地子代理 SHALL 持有独立 workspace identity、路径或 worktree 引用、基线 revision 和清理状态；子代理不得默认复用父 Session 的工作目录。

#### Scenario: Spawn creates an isolated workspace
- **WHEN** 父 Session 接受一个需要文件执行的子代理
- **THEN** 子代理 catalog 记录独立 workspace 信息
- **AND** 子代理默认不会直接写入父 Session workspace

### Requirement: Parallel children SHALL not overwrite each other's workspace

Runtime SHALL 保证并行子代理的文件执行边界彼此隔离，并 SHALL 在 workspace 创建失败时拒绝启动该子代理而不留下活动 catalog entry。

#### Scenario: Two children edit concurrently
- **WHEN** 父 Session 同时启动两个文件修改子代理
- **THEN** 两个子代理使用不同 workspace
- **AND** 一个子代理的文件修改不会覆盖另一个子代理的未提交修改

### Requirement: Workspace cleanup SHALL be recoverable and idempotent

Runtime SHALL 持久化 workspace cleanup 状态；重复清理、进程重启和子代理终态处理 SHALL 不重复删除已清理 workspace，也不得遗留不可观察的活动 workspace。

#### Scenario: Cleanup repeats after restart
- **WHEN** 子代理已终态且 Runtime 重启后再次执行清理
- **THEN** cleanup 操作保持幂等
- **AND** catalog 暴露最终 cleanup 状态

# Spec Delta

## MODIFIED Requirements

### Requirement: Child Session SHALL have an isolated workspace identity

每个本地子代理 SHALL 持有独立 workspace identity、backend、路径或 worktree 引用、基线 revision 和生命周期状态；子代理不得默认复用父 Session 的工作目录。

#### Scenario: Spawn creates an isolated workspace
- **WHEN** 父 Session 接受一个需要文件执行的子代理
- **THEN** 子代理 catalog 记录独立 workspace 信息
- **AND** 子代理默认不会直接写入父 Session workspace

#### Scenario: Git child records branch identity
- **WHEN** 父 Session 位于 Git 项目且子代理需要代码修改
- **THEN** child workspace 记录独立 branch、base revision 和 Git backend

#### Scenario: Non-Git child records filesystem identity
- **WHEN** 父 Session 位于非 Git 项目且子代理需要代码修改
- **THEN** child workspace 记录 filesystem backend、独立路径和可恢复 baseline

### Requirement: Workspace cleanup SHALL be recoverable and idempotent

Runtime SHALL 持久化 workspace cleanup 状态；任务终态、集成操作、重复清理和进程重启 SHALL 不重复删除已清理 workspace，也不得在未集成或存在未提交内容时静默删除 workspace。

#### Scenario: Cleanup repeats after restart
- **WHEN** 子代理已终态且 Runtime 重启后再次执行清理
- **THEN** cleanup 操作保持幂等
- **AND** catalog 暴露最终 cleanup 状态

#### Scenario: Completed child remains for review
- **WHEN** 子代理正常完成但尚未通过 integration gate
- **THEN** Runtime 保留 workspace 并将其标记为 awaiting review
- **AND** 不自动删除 workspace 或 Git branch

#### Scenario: Explicit integration enables cleanup
- **WHEN** workspace 成功集成且没有待保留内容
- **THEN** Runtime 才允许执行 cleanup，并发布 workspace cleanup 完成事件

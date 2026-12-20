# Spec Delta

## Purpose

为代码执行任务提供与底层文件系统类型无关的 Workspace 生命周期协议，使 Git worktree 与非 Git 文件系统 workspace 都能被创建、观察、集成、恢复和安全清理。

## ADDED Requirements

### Requirement: Workspace operations SHALL be provider-neutral

系统 SHALL 通过同一组 Workspace 操作表达 Git 与非 Git workspace 的创建、检查、集成和清理；具体文件动作由 workspace backend 决定。

#### Scenario: Git workspace uses the common contract
- **WHEN** 请求为 Git 项目创建 workspace
- **THEN** 系统返回 workspace identity、path、base revision 和 Git branch，并使用统一的 workspace 状态和事件格式

#### Scenario: Filesystem workspace uses the common contract
- **WHEN** 请求为非 Git 项目创建 workspace
- **THEN** 系统返回 workspace identity、path 和可用的 baseline，并使用与 Git workspace 相同的生命周期操作和状态格式

### Requirement: Workspace lifecycle SHALL preserve the execution context

每个 workspace SHALL 持久化 workspace ID、backend、path、baseline、所属 attempt 和当前生命周期状态；状态恢复不得创建第二个 workspace。

#### Scenario: Workspace identity survives restart
- **WHEN** Runtime 在 workspace 已创建后重启
- **THEN** 查询返回原 workspace ID、path、baseline 和状态，且不会重复创建目录或 Git worktree

### Requirement: Completed workspaces SHALL remain available for review

Agent 任务完成后 workspace SHALL 进入可审查状态，系统 MUST NOT 在任务完成事件后自动删除 workspace。

#### Scenario: Task completion keeps the workspace
- **WHEN** Agent 在 workspace 中完成任务
- **THEN** workspace 状态变为 `awaiting_review`，调用方仍可读取 diff、结果和 workspace 信息

### Requirement: Integration SHALL be explicit and guarded

系统 SHALL 只有在 workspace clean、baseline 可验证、任务允许集成且没有未处理冲突时才执行 integration；集成失败 SHALL 保留 workspace 并返回稳定冲突状态。

#### Scenario: Git integration succeeds
- **WHEN** Git workspace 的 branch 通过 review 和集成前检查
- **THEN** 系统将 branch 集成到指定 target ref，记录集成 commit 或 revision，并进入 `integrated`

#### Scenario: Filesystem integration detects conflict
- **WHEN** 非 Git workspace 与目标目录修改了同一文件的不同内容
- **THEN** 系统不覆盖目标文件，返回 `conflicted`，并保留 workspace 供恢复

### Requirement: Cleanup SHALL be safe and idempotent

Workspace cleanup SHALL 保护未提交、未集成或无法确认归属的内容；重复清理和重启恢复 SHALL 不重复删除已清理资源。

#### Scenario: Clean integrated workspace is removed
- **WHEN** workspace 已成功集成且没有待保留分支或未提交内容
- **THEN** 系统删除 workspace checkout、更新 cleanup 状态，并发布清理完成事件

#### Scenario: Dirty workspace is retained
- **WHEN** cleanup 请求发现 workspace 有未提交内容
- **THEN** 系统拒绝静默删除，workspace 保持可观察并返回稳定的 cleanup blocked 状态

#### Scenario: Repeated cleanup is idempotent
- **WHEN** 对已清理 workspace 重复执行 cleanup
- **THEN** 系统返回原清理结果，不重复执行删除动作，也不产生新的失败状态

### Requirement: Workspace lifecycle SHALL publish correlated events

系统 SHALL 为 workspace 的请求、provisioning、ready、started、task completion、integration、conflict、cleanup 和 failure 发布可重放的响应事件；事件 SHALL 携带 workspace、attempt、mission 和可用的 session correlation IDs。

#### Scenario: Client observes the complete lifecycle
- **WHEN** 一个 Todo 任务从创建 workspace 到成功清理完整执行
- **THEN** 事件流按顺序包含 workspace requested、ready、task completed、integration completed 和 cleanup completed

#### Scenario: Failure remains recoverable
- **WHEN** provisioning、integration 或 cleanup 失败
- **THEN** 事件包含稳定 failure code 和当前 workspace 状态，且重启后可继续查询和恢复

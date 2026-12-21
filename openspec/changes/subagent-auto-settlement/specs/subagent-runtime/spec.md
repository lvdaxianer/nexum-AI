# Spec Delta

## ADDED Requirements

### Requirement: Subagent settlement SHALL notify the parent Session automatically

当子代理进入 completed、failed、cancelled、timeout 或 inactive 终态时，Runtime SHALL 将安全的终态摘要和结果引用持久化到父 Session 可观察的通知中，并在父 Agent 仍可运行时安排后续处理。

#### Scenario: Idle parent receives a completed child result
- **WHEN** 子代理完成且父 Agent 处于 idle
- **THEN** Runtime SHALL 将一次幂等的 settlement 通知排入父 Session，通知 SHALL 包含 childSessionID、executionID、resultID、status 和可用摘要

#### Scenario: Running parent receives a completed child result
- **WHEN** 子代理完成且父 Agent 正在执行一个安全可中断的 step
- **THEN** Runtime SHALL 在下一个安全边界向父 Agent 提供 settlement 通知，且不得启动第二个并发父运行

#### Scenario: Child fails or is cancelled
- **WHEN** 子代理以 failed、cancelled、timeout 或 inactive 终态结束
- **THEN** 父 Session SHALL 收到对应的安全终态通知，且通知不得泄露原始异常、凭据或子代理工具输入

### Requirement: Subagent result collection SHALL be an idempotent fallback

`subagent_collect` SHALL 从已持久化的子代理结果读取事实，可等待尚未终态的 child，并应出现在配置了子代理 Runtime 的模型工具目录中，作为结算通知缺失或需要完整结果时的幂等兜底；不得因为通知丢失、重复调用或客户端重连而重新执行 child。

#### Scenario: Collect an already settled child
- **WHEN** 调用方对已完成、失败、取消或超时的 child 执行 `subagent_collect`
- **THEN** Runtime SHALL 立即返回持久化结果，并在重复调用时返回同一 resultID

#### Scenario: Collect after a missed notification
- **WHEN** child 已进入终态但父 Session 没有收到 settlement 通知
- **THEN** `subagent_collect` SHALL 返回该 child 的持久化终态结果，且不得创建新的 child 或 execution

#### Scenario: Cancel a waiting collect
- **WHEN** `subagent_collect` 正在等待运行中的 child 且调用方取消等待
- **THEN** Runtime SHALL 只取消本次等待，不得取消 child execution 或改变 child 的终态

## MODIFIED Requirements

### Requirement: Subagent execution SHALL reuse Session lifecycle semantics

Each child SHALL run through the existing Session, Coding Loop, ToolPort, PermissionPort, MessageStore and Execution claim boundaries. A child SHALL have its own event sequence, run identity, execution claim and terminal status. When the parent enters a terminal state caused by cancellation, failure, or timeout, active direct children SHALL be cancelled and settled before the parent terminal result is exposed; a normally completed parent turn SHALL leave active children running for automatic settlement delivery.

#### Scenario: Child runs concurrently with parent
- **WHEN** a parent starts a child and continues its own run
- **THEN** the parent and child may execute concurrently, and a child terminal state does not automatically change the parent Session status until a settlement delivery is accepted

#### Scenario: Child failure is isolated
- **WHEN** the child model, tool or execution run fails
- **THEN** the child enters a failed terminal state with a stable failure code and the parent remains usable for its own run or later automatic continuation

#### Scenario: Child cancellation is explicit
- **WHEN** a caller cancels a running child
- **THEN** the child publishes cancelled terminal events, releases its local execution occupancy, and the parent receives a safe settled summary

#### Scenario: Parent normal completion leaves active children
- **WHEN** the parent run completes normally while a direct child is still running
- **THEN** the parent SHALL not cancel that child, the child SHALL remain discoverable, and its later terminal result SHALL be eligible to trigger one parent continuation

#### Scenario: Parent terminal state cancels active children
- **WHEN** the parent enters failed, cancelled, or timeout state while a direct child is running or waiting for Permission
- **THEN** the runtime cancels the child, publishes a safe settled summary with the parent-terminal reason, and does not start a new parent continuation

#### Scenario: Parent cleanup is idempotent
- **WHEN** parent terminal cleanup is invoked more than once or includes an already terminal child
- **THEN** each child is cancelled or retained exactly once, no Prompt or tool is repeated, and the final child catalog remains stable

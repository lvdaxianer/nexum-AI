# subagent-runtime Specification

## Purpose
为 Nexum 提供可由 Agent 异步启动、独立运行、持久化观察和安全恢复的本地子代理能力，同时保持父 Session 与子 Session 的执行、历史和生命周期隔离。

## Requirements

### Requirement: Agent can start a local subagent

Core SHALL provide local `spawn` and `fork` subagent operations. Each accepted operation SHALL create a child Session with a new stable Session ID and return an activation receipt without waiting for the child run to settle.

#### Scenario: Spawn starts an empty child
- **WHEN** a running Agent requests `spawn` with a non-empty label and prompt
- **THEN** Nexum creates an idle child Session under the caller Session, records the parent-child catalog entry, starts the child asynchronously, and returns the child Session ID and started status

#### Scenario: Fork starts an isolated child with copied history
- **WHEN** a running Agent requests `fork` with a non-empty prompt
- **THEN** Nexum creates a child with a new Session ID and an equivalent canonical message history, starts it asynchronously, and does not copy the parent event history, execution claim, pending Permission, or pending Question

#### Scenario: Invalid activation is rejected before child creation
- **WHEN** the request has an empty prompt, unknown parent Session, invalid mode, or a depth beyond the configured limit
- **THEN** Nexum returns a stable caller-safe error and creates neither a child Session nor a catalog entry

### Requirement: Subagent catalog SHALL preserve direct parent-child identity

Nexum SHALL persist a direct child catalog for every parent Session. Catalog entries SHALL include child Session ID, parent Session ID, label or name, mode, status, creation/update timestamps, and the latest safe execution summary.

#### Scenario: List direct children
- **WHEN** a caller lists subagents for a known parent Session
- **THEN** the response contains only that Session's direct children, ordered with running entries first and then most recently updated entries

#### Scenario: Child identity remains stable after restart
- **WHEN** Runtime restarts after a child was created
- **THEN** the same parent-child IDs and catalog metadata are returned, and the child is not recreated

#### Scenario: Child history is not embedded in the catalog
- **WHEN** a caller lists the parent catalog
- **THEN** the response contains summary metadata only and does not duplicate the child's canonical messages, tool output, credentials, or raw exception text

### Requirement: Subagent execution SHALL reuse Session lifecycle semantics

Each child SHALL run through the existing Session, Coding Loop, ToolPort, PermissionPort, MessageStore and Execution claim boundaries. A child SHALL have its own event sequence, run identity, execution claim and terminal status. When the parent normally completes or times out, active direct children SHALL remain independently recoverable; only an explicit cancellation or non-recoverable parent failure SHALL close active direct children.

#### Scenario: Child runs concurrently with parent
- **WHEN** a parent starts a child and continues its own run
- **THEN** the parent and child may execute concurrently, and a child terminal state does not automatically change the parent Session status

#### Scenario: Child failure is isolated
- **WHEN** the child model, tool or execution run fails
- **THEN** the child enters a failed terminal state with a stable failure code and the parent remains usable for its own run or later prompt

#### Scenario: Child cancellation is explicit
- **WHEN** a caller cancels a running child
- **THEN** the child publishes cancelled terminal events, releases its local execution occupancy, and the parent receives a safe settled summary

#### Scenario: Parent timeout does not cancel active children

- **WHEN** parent enters timeout state while a direct child is running
- **THEN** child SHALL remain running or later settle independently
- **AND** parent SHALL remain available for explicit continue

#### Scenario: Parent failure or cancellation cancels active children

- **WHEN** the parent enters failed or cancelled state while a direct child is running or waiting for Permission
- **THEN** the runtime cancels the child, publishes a safe settled summary with the parent-terminal reason, and does not leave the child in an active state

#### Scenario: Parent cleanup is idempotent

- **WHEN** parent terminal cleanup is invoked more than once or includes an already terminal child
- **THEN** each child is cancelled or retained exactly once, no Prompt or tool is repeated, and the final child catalog remains stable

### Requirement: Subagent settlement SHALL notify the parent Session automatically

当子代理进入 completed、failed、cancelled、timeout 或 inactive 终态时，Runtime SHALL 先将安全终态摘要和结果引用持久化为父 Session 的幂等 runtime 通知。父 Session 正在运行时通知 SHALL 保留为 pending continuation，并在父运行安全边界后最多启动一次 continuation；父 Session 因 timeout 或其他 failure/cancelled 终止时，通知 SHALL 可恢复但不得启动并发父运行。

#### Scenario: Running parent receives a completed child result

- **WHEN** 子代理完成且父 Agent 正在执行一个 step
- **THEN** Runtime SHALL 先持久化 settlement 通知
- **AND** 父 Agent 当前 step 不得被并发的第二个父运行打断
- **AND** 父运行到达安全边界后 SHALL 最多启动一次 continuation

#### Scenario: Parent failure blocks continuation

- **WHEN** settlement 已投递但父 Session 随后进入 failed
- **THEN** Runtime SHALL 将 continuation 标记为 blocked
- **AND** SHALL 不启动新的父运行

### Requirement: Subagent result collection SHALL be an idempotent fallback

`subagent_collect` SHALL 从持久化 child result 读取事实，可等待尚未终态的 child，并 SHALL 出现在配置了子代理 Runtime 的模型工具目录中，作为结算通知缺失或需要完整结果时的幂等兜底。重复调用不得重新执行 child。

#### Scenario: New model can recover a child result after settlement

- **WHEN** Runtime 为新模型解析默认工具目录
- **THEN** 目录 SHALL 包含 `subagent`、`subagent_fork` 与 `subagent_collect`
- **AND** `subagent` 与 `subagent_fork` 的工具说明 SHALL 要求只剩等待时结束当前回合并等待 Runtime 通知
- **AND** `subagent_collect` SHALL 要求使用 childSessionID 读取已结算 child 的完整结果

#### Scenario: Started settlement recovers after restart

- **WHEN** Runtime 在 settlement continuation 已标记 started 后重启
- **THEN** Runtime SHALL 将未完成 continuation 恢复为 pending 并在安全边界重试

### Requirement: Default child concurrency SHALL support parallel delegation

在未显式配置并发上限时，Runtime SHALL 至少允许 5 个直接子代理同时处于 starting 或 running；显式配置仍 SHALL 作为更严格的容量边界。

#### Scenario: Five one-shot children start together

- **WHEN** parent 在一个回合内启动 5 个 one-shot child
- **THEN** 5 个 activation SHALL 成功返回且 child 目录保持可观察
- **AND** 不得因为默认容量为 4 而拒绝第五个 child

### Requirement: Subagent activation SHALL be idempotent

Subagent activation SHALL accept an idempotency key scoped to the parent Session. Repeating the same key and equivalent request SHALL return the original activation result without creating another child or starting another run.

#### Scenario: Duplicate activation returns the original child
- **WHEN** the same parent submits the same activation key twice
- **THEN** both responses identify the same child Session and only one catalog entry and child execution exist

#### Scenario: Conflicting reuse is rejected
- **WHEN** the same parent reuses an activation key with a different prompt, mode, or target
- **THEN** Nexum returns a stable idempotency conflict and preserves the first activation

### Requirement: Subagent recovery SHALL be bounded and resumable

Runtime startup SHALL inspect unfinished child execution claims and recover only children whose canonical history is continuable. Recovery SHALL use the existing bounded execution-attempt policy and SHALL never append a duplicate user prompt.

#### Scenario: Restart resumes a continuable child
- **WHEN** a child has a persisted running claim and its history ends with a user or tool message
- **THEN** the next Runtime starts one recovery attempt for the existing child Session and updates its catalog status without creating a new child

#### Scenario: Non-continuable child remains recoverable but idle
- **WHEN** a persisted child claim has no continuable history
- **THEN** Runtime marks the child inactive with a safe recovery diagnostic and does not invoke the model automatically

#### Scenario: Recovery exhaustion is visible
- **WHEN** a child reaches the configured recovery attempt limit
- **THEN** Runtime stops automatic recovery, exposes a stable exhausted status, and keeps the child available for explicit caller action

### Requirement: Parent and child events SHALL be safely correlated

Nexum SHALL publish child lifecycle events on the child Session stream and safe child summary events on the parent Session stream. Correlation SHALL preserve parent Session ID, child Session ID, run ID, execution ID, request ID, trace ID and sequence where available.

#### Scenario: Parent observes child start and settlement
- **WHEN** a child is accepted and later completes, fails, or is cancelled
- **THEN** the parent event stream contains one activation summary and one settled summary, both identifying the child without embedding sensitive child content

#### Scenario: Child event replay is ordered
- **WHEN** a client reconnects to the child event stream with a cursor
- **THEN** child lifecycle and tool events replay in stable sequence order without duplicating completed work

### Requirement: Page can browse and control subagents

The client SHALL expose a parent Session subagent catalog and SHALL render activation, running, permission-waiting, response-waiting, fallback, completed, failed, cancelled and inactive states. Local continuable children SHALL be openable and support follow-up prompts and Stop; child details SHALL remain in the child Session view. When the client reports that a child Session is waiting for permission, every layout that exposes the child as an active selectable item SHALL provide a reachable permission approval path, including the wide live drawer.

#### Scenario: Wide layout remains actionable

- **WHEN** a user selects a permission-waiting child in the wide subagent rail
- **THEN** the live drawer contains the pending permission details and decision controls without requiring navigation to another Session

#### Scenario: Show a running child
- **WHEN** the parent starts a local child
- **THEN** the page shows a child row with its label or name, running indicator, elapsed time, and a link to the child Session

#### Scenario: Open and continue a child
- **WHEN** the user selects a local continuable child
- **THEN** the page opens the child conversation, preserves parent-child breadcrumb context, and allows a follow-up prompt only when the child mode permits continuation

#### Scenario: Show terminal child state
- **WHEN** the child settles successfully, fails, or is cancelled
- **THEN** the catalog row freezes its duration, shows the matching terminal indicator, and the parent conversation retains a safe settled notification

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

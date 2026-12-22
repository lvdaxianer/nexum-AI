# goal-mode Specification

## Purpose

为当前 Session 提供可见、可持久化的目标模式，使主 Agent 和创建出的子 Agent 在用户明确开启后自动通过需要确认的工具权限请求。

## Requirements

### Requirement: Session SHALL persist goal mode with a safe default

Session SHALL expose a boolean `goalMode` field. New Session creation SHALL default it to `false`; legacy records missing this field SHALL be normalized to `false`. Goal mode SHALL be scoped to one Session and SHALL NOT become a global default.

#### Scenario: New Session starts with goal mode disabled

- **WHEN** a Session is created without an explicit goal mode
- **THEN** the returned and persisted Session contains `goalMode: false`

#### Scenario: Legacy Session remains safe

- **WHEN** a stored Session has no `goalMode` field
- **THEN** reads expose `goalMode: false` without changing unrelated Session fields

### Requirement: Session SHALL support reliable goal mode updates

The Session service and public Session protocol SHALL support reading and updating goal mode by Session ID. An update SHALL be serialized with other Session writes and SHALL return the complete updated Session snapshot.

#### Scenario: Toggle goal mode successfully

- **WHEN** a caller updates a known Session from disabled to enabled
- **THEN** the service persists `goalMode: true` and returns the updated Session

#### Scenario: Goal mode update fails safely

- **WHEN** an update targets an unknown Session or persistence fails
- **THEN** the service returns a stable caller-safe error and does not report a changed local state

### Requirement: Goal mode SHALL auto-allow ask decisions without overriding deny

When a tool request belongs to a Session with goal mode enabled, the Permission Broker SHALL return `allow` for a policy decision of `ask` without creating a pending permission request. An explicit `deny` policy, Plan mode tool restriction, and Host security boundary SHALL continue to reject the request.

#### Scenario: Goal mode bypasses confirmation

- **WHEN** an enabled Session evaluates a request whose policy result is `ask`
- **THEN** evaluation returns `allow` and no pending permission request is observable

#### Scenario: Explicit deny remains effective

- **WHEN** an enabled Session evaluates a request whose policy result is `deny`
- **THEN** evaluation returns `deny` and the request is not executed

### Requirement: Subagents SHALL inherit goal mode at creation

When a child Session is created from a parent Session, the child SHALL copy the parent's goal mode value. Later changes to the parent SHALL NOT mutate an already-created child Session.

#### Scenario: Child inherits enabled goal mode

- **WHEN** an enabled parent starts a child Session
- **THEN** the child Session is persisted with `goalMode: true`

#### Scenario: Existing child remains independent

- **WHEN** the parent changes goal mode after child creation
- **THEN** the existing child retains its previously persisted goal mode

### Requirement: ChatSurface SHALL expose goal mode as a Session-scoped control

ChatSurface SHALL render a labeled goal mode checkbox when the adapter supports the capability. The control SHALL show the persisted state, disable repeated activation while updating, update only after success, and preserve the previous state with a retryable error after failure.

#### Scenario: Toggle goal mode from the composer

- **WHEN** the user activates the goal mode checkbox
- **THEN** ChatSurface sends the current Session ID and updates the checked state only after a successful response

#### Scenario: Goal mode update fails in the UI

- **WHEN** the update request fails
- **THEN** the checkbox returns to its previous state, leaves the Session usable, and displays a caller-safe retry message

### Requirement: Session SHALL manage a persistent Goal object separately from goal mode

Session SHALL 支持独立 Goal object；Goal object 的目标内容和生命周期 SHALL 不等同于现有 `goalMode` 权限策略开关。

#### Scenario: Create a goal without changing permission policy
- **WHEN** 调用方创建 Goal
- **THEN** Goal 保存 objective 和状态
- **AND** 现有 `goalMode` 值不会被隐式修改

### Requirement: Goal SHALL expose a resumable lifecycle

Goal SHALL 支持 created、active、paused、blocked、completed、failed 和 cancelled 状态，并 SHALL 允许安全的 pause、resume、replace 和 cancel 操作。

#### Scenario: Resume a paused goal
- **WHEN** 调用方恢复一个 paused Goal
- **THEN** Goal 进入 active 状态并关联新的 execution admission
- **AND** 不创建第二个并发 Goal

### Requirement: Goal completion SHALL support verification evidence

Goal SHALL 能够保存 success criteria 和验证结果；系统不得仅凭模型文本声明就把 Goal 标记为 completed。

#### Scenario: Verification fails
- **WHEN** Agent 声明完成但必需验证未通过
- **THEN** Goal 保持 active 或进入 blocked/failed
- **AND** 终态数据包含 caller-safe 验证失败摘要

### Requirement: Goal recovery SHALL preserve task identity

进程重启或 execution recovery 后，Goal SHALL 保留 goalID、原始 objective、历史进度和任务开始时间，并 SHALL 继续使用受限 recovery policy。

#### Scenario: Runtime restarts during an active goal
- **WHEN** Runtime 在 Goal 执行中重启
- **THEN** Goal 恢复为可继续状态并关联原任务事实
- **AND** 不创建重复 Goal 或重复用户任务

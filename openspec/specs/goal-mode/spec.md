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

### Requirement: Goal mode SHALL auto-allow all permission decisions

When a tool request belongs to a Session with goal mode enabled, the Permission Broker SHALL return `allow` before evaluating policy effects or explicit-consent requirements. Goal mode SHALL not create a pending permission request, SHALL not persist a permanent policy rule, and SHALL not bypass operating-system or sandbox hard boundaries enforced outside the Permission Broker.

#### Scenario: Goal mode bypasses confirmation

- **WHEN** an enabled Session evaluates a request whose policy result is `ask`
- **THEN** evaluation returns `allow`
- **AND** no pending permission request is observable

#### Scenario: Explicit deny remains effective

- **WHEN** an enabled Session evaluates a request whose policy result is `deny`
- **THEN** evaluation returns `allow`
- **AND** the request proceeds to the normal tool execution boundary

#### Scenario: Goal mode approves external access

- **WHEN** an enabled Session evaluates a request marked `requiresExplicitConsent`
- **THEN** evaluation returns `allow`
- **AND** no external-directory pending request is created

#### Scenario: Normal mode remains fail-closed

- **WHEN** a disabled Session evaluates a request whose policy result is `deny` or whose resource requires explicit consent
- **THEN** the existing deny or pending-consent behavior remains unchanged

#### Scenario: Enabling Goal mode settles existing permissions

- **WHEN** a Session changes from disabled to enabled while it has pending Permission requests
- **THEN** each pending request is settled as an allow-once approval for that Session
- **AND** its interaction record is removed
- **AND** the waiting tool execution is resumed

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

### Requirement: Goal mode SHALL auto-answer Question requests

When Goal mode is enabled, the Runtime SHALL answer every structured Question without waiting for a human reply. For each single-choice question, it SHALL select the first option explicitly marked as recommended; for each multiple-choice question, it SHALL select every recommended option. When no option is marked as recommended, it SHALL select the first option. The same rule SHALL apply to pending Questions settled when Goal mode becomes enabled.

#### Scenario: Goal mode selects a recommended single option

- **WHEN** an enabled Session receives a single-choice Question with one option marked `推荐`
- **THEN** the Runtime returns that option as the answer
- **AND** no pending Question is observable
- **AND** model execution continues

#### Scenario: Goal mode falls back to the first option

- **WHEN** an enabled Session receives a Question with options but none is marked `推荐`
- **THEN** the Runtime returns the first option for that question
- **AND** model execution continues without a human reply

#### Scenario: Goal mode answers a recommended multiple-choice question

- **WHEN** an enabled Session receives a multiple-choice Question with one or more options marked `推荐`
- **THEN** the Runtime returns all recommended options and no non-recommended option
- **AND** model execution continues without a human reply

#### Scenario: Enabling Goal mode settles existing Questions

- **WHEN** a Session changes from disabled to enabled while it has pending Questions
- **THEN** each pending Question is answered using the same recommended-option rule
- **AND** its interaction record is removed
- **AND** the waiting model execution is resumed

### Requirement: Goal completion SHALL require verification evidence

Goal SHALL preserve a frozen objective and success criteria for its execution. When an Agent declares completion, Runtime SHALL run the configured verification boundary before marking the Goal completed. Failed or incomplete verification SHALL keep the Goal active or move it to a caller-safe blocked/failed state, include a safe summary of unmet criteria, and SHALL make the Agent continue when recovery is possible. Model text alone SHALL never mark the Goal completed. For a plain Question with no supervised Goal, the answer itself is the requested terminal deliverable and SHALL not be blocked by the absence of a business verifier.

#### Scenario: Verification fails

- **WHEN** Agent declares completion but one or more required criteria fail verification
- **THEN** Goal remains active or enters blocked/failed according to recoverability
- **AND** the terminal data contains a caller-safe summary of unmet criteria
- **AND** a recoverable Goal receives a continuation instruction

#### Scenario: Verification passes

- **WHEN** Agent declares completion and every required criterion passes verification
- **THEN** Runtime records passed verification evidence
- **AND** Goal is allowed to enter completed
- **AND** the Session may publish its completed terminal state

#### Scenario: No explicit criteria are supplied

- **WHEN** a persistent Goal starts without explicit success criteria
- **THEN** Runtime derives a provisional minimum completion checklist from the persistent Goal objective and applicable project rules
- **AND** records that the checklist was inferred
- **AND** it does not claim externally verified business completion unless the available verifier passes

#### Scenario: Model completion is only a checkpoint

- **WHEN** the Agent emits a normal completed response while the GoalRun has pending criteria, pending child work, or missing required evidence
- **THEN** Runtime records a checkpoint and keeps the GoalRun active
- **AND** Runtime does not publish `session.completed`
- **AND** Runtime automatically continues the same GoalRun when continuation is safe

### Requirement: Goal mode SHALL supervise each admitted user objective

When Goal mode is enabled for an admitted user Prompt, Runtime SHALL create or adopt exactly one durable GoalRun for that Prompt only when the Prompt has an explicit persistent Goal or an existing orchestration plan with a non-empty acceptance criteria set. A plain information Question SHALL be allowed to complete after its answer is emitted when there is no pending tool, child, orchestration, or interaction work. When these structured facts are absent, Runtime SHALL default to a terminal answer rather than automatic continuation. The GoalRun SHALL freeze the original user objective, criteria provenance, progress observations, verification evidence, last Supervisor decision, and no-progress count. Duplicate admission or recovery events SHALL reuse the same GoalRun identity.

#### Scenario: Create a GoalRun from the original Prompt

- **WHEN** Goal mode admits a new user Prompt
- **THEN** GoalRun objective equals the original user message stored at admission
- **AND** model summaries cannot replace the objective

#### Scenario: Freeze criteria with provenance

- **WHEN** explicit criteria, orchestration acceptance criteria, or planner criteria are available
- **THEN** Runtime persists the selected criteria and their source
- **AND** planner criteria are obligations to verify, not verification evidence

#### Scenario: Continue an incomplete GoalRun

- **WHEN** Supervisor observes incomplete criteria, unfinished orchestration, or active child work
- **THEN** Supervisor returns a continuation decision
- **AND** Runtime resumes the same Session with the same GoalRun identity and original objective

#### Scenario: Prevent duplicate GoalRun and continuation

- **WHEN** the same admission, settlement, or recovery event is delivered more than once
- **THEN** Runtime does not create a second GoalRun
- **AND** Runtime does not start a second concurrent continuation for the Session

#### Scenario: Stop on cancellation or unrecoverable failure

- **WHEN** the user cancels the GoalRun or verification reports an unrecoverable failure
- **THEN** Supervisor returns a caller-safe terminal decision
- **AND** Runtime does not schedule another automatic continuation

#### Scenario: Recover an active GoalRun after restart

- **WHEN** Runtime restarts while a GoalRun is active or waiting for recovery
- **THEN** Runtime replays the durable GoalRun facts
- **AND** resumes the original task without creating a new objective or user Prompt

#### Scenario: Plain question completes after the answer

- **WHEN** Goal mode is enabled and the user asks for a factual status or address without creating a persistent Goal
- **THEN** Runtime may use tools to gather the answer
- **AND** Runtime publishes a normal completed terminal state after the answer is emitted
- **AND** Runtime does not schedule a GoalRun continuation

#### Scenario: Orchestrated executable objective remains supervised

- **WHEN** Goal mode is enabled and the admitted Prompt receives an orchestration plan with non-empty acceptance criteria
- **THEN** Runtime creates one GoalRun with the original Prompt as objective
- **AND** Runtime continues while criteria, required children, or verification evidence remain incomplete

#### Scenario: Missing structured objective boundary fails closed to a terminal answer

- **WHEN** the runtime has no persistent Goal and no non-empty orchestration acceptance criteria
- **THEN** Runtime does not schedule automatic continuation solely because Goal mode is enabled
- **AND** the user can submit a new instruction if more work is required

### Requirement: GoalRun fields SHALL have explicit source boundaries

Runtime SHALL derive each GoalRun field from a named source boundary. The
objective SHALL be the exact admitted `prompt.text`; criteria SHALL come from
explicit Goal success criteria and structured orchestration acceptance criteria;
evidence SHALL come from the configured verification boundary; and Supervisor
decision state SHALL come from durable GoalRun facts. Model prose SHALL NOT
replace the objective or become verification evidence.

#### Scenario: Recover a GoalRun without changing its meaning
- **WHEN** a continuation or restart reloads an active GoalRun
- **THEN** Runtime replays the original `goal.started` and frozen criteria facts
- **AND** Runtime keeps the original objective and GoalRun identity
- **AND** newly observed verifier evidence is appended without rewriting prior facts

#### Scenario: Expose a verified completion marker
- **WHEN** the Supervisor returns `completed`
- **THEN** Runtime publishes `session.completed` with `goalVerified=true`
- **AND** a client may render verified Goal completion only from that marker
- **AND** an ordinary Session completion without the marker is not Goal verification

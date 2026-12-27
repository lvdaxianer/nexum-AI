# Runtime Phase Observability Specification

## Purpose

为活动 Session 提供稳定、可恢复、与语言无关的运行阶段事实，使客户端在模型暂时没有文本输出或重新连接期间仍能立即展示当前进度。

## ADDED Requirements

### Requirement: Runtime SHALL publish typed run phase events

Core SHALL publish `run.phase` events at the boundaries of preparing, compacting, waiting for a model response, streaming reasoning/text, waiting for or running a tool, waiting for permission/question, retrying, and settling. Each event SHALL contain a stable `phase` value and the active `executionID`; it MUST NOT contain hidden reasoning or unsanitized tool input.

#### Scenario: Model waits for its first response

- **WHEN** Core starts a model request and no visible model chunk has arrived
- **THEN** the event stream contains `run.phase` with `phase: "waiting_model"` and the execution identity

#### Scenario: Tool execution follows a model response

- **WHEN** a model returns a tool call and the tool is about to execute
- **THEN** the event stream contains `waiting_tool` or `running_tool` before the tool result

#### Scenario: Run retries or settles

- **WHEN** a model request retries or a run enters terminal settlement
- **THEN** the event stream contains `retrying` or `settling` before the corresponding retry/terminal fact

### Requirement: Session state SHALL expose the current activity

The Session state response SHALL include an optional `activity` snapshot containing `executionID`, `phase`, `updatedAt`, and the current step when a run is active. The snapshot SHALL use the same phase enum as `run.phase` and SHALL omit credentials, raw prompts, hidden reasoning, and raw tool input.

#### Scenario: State is loaded while a model is thinking

- **WHEN** a client loads state for a running Session before reconnecting SSE
- **THEN** state returns the current model-waiting or streaming phase immediately

#### Scenario: Idle or terminal Session

- **WHEN** a Session is idle or terminal and has no active execution
- **THEN** state omits active activity or returns only a final-safe snapshot without claiming the Session is running

### Requirement: Clients SHALL recover activity without waiting for new model output

ChatSurface SHALL show a local recovery/connection status immediately when the selected Session changes, apply the activity snapshot as soon as state arrives, and update it from ordered `run.phase` events. A missing or unknown phase SHALL NOT erase a known activity state.

#### Scenario: Switch back to a running Session

- **WHEN** the user selects a Session whose run is still active
- **THEN** the UI immediately shows recovery feedback and then shows the server-reported phase before the next assistant text or tool result arrives

#### Scenario: Reconnect after a cursor gap

- **WHEN** SSE recovery rebuilds state after a gap
- **THEN** the UI restores the activity snapshot and continues from the snapshot cursor without showing an unexplained idle window

### Requirement: Phase observability SHALL preserve business semantics

Phase events and activity snapshots SHALL be observational only: they MUST NOT cancel, retry, duplicate, or otherwise change a run. A failure to decorate or display an activity update SHALL preserve the actual Session status and use the existing transport/recovery error path.

#### Scenario: Activity publication fails

- **WHEN** an activity update cannot be published or decoded
- **THEN** the run continues under its existing lifecycle, and the client retains the last trustworthy status with a retryable observability message

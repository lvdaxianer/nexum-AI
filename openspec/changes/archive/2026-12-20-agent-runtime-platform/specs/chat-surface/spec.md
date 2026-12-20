# Spec Delta

## ADDED Requirements

### Requirement: ChatSurface SHALL render Prompt queue state and controls

ChatSurface SHALL 展示当前 Session 的 queued、steered、cancelled、delivered 和 terminal Prompt 状态，并 SHALL 为可取消或可转向的 Prompt 提供可达操作。

#### Scenario: User steers a running Session
- **WHEN** 用户在 Session 运行期间提交 steer
- **THEN** ChatSurface 显示 pending/steered 状态
- **AND** 不伪造当前工具已经完成

### Requirement: ChatSurface SHALL render Goal lifecycle state

ChatSurface SHALL 显示 Goal objective、状态、进度、阻塞摘要和 pause/resume/cancel 操作；Goal 控件不得被误显示为单纯权限开关。

#### Scenario: Goal is blocked by verification
- **WHEN** Goal 验证失败
- **THEN** 页面显示 blocked 或失败摘要和可重试路径
- **AND** 不显示为 completed

### Requirement: ChatSurface SHALL recover remote interaction state

ChatSurface 断线重连后 SHALL 恢复 Prompt、Goal、Permission 和 Question 的权威状态，并 SHALL 保持 transport failure 与 Session terminal 状态分离。

#### Scenario: Reconnect with a pending permission
- **WHEN** 事件流断开后恢复且 Session 仍有 pending Permission
- **THEN** 页面显示可操作的 Permission 状态
- **AND** 不重复发送工具调用或 Prompt

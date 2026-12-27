# Spec Delta

## ADDED Requirements

### Requirement: ChatSurface SHALL freeze terminal status against late activity

当 Session 状态为 `completed`、`failed` 或 `cancelled` 时，ChatSurface MUST 忽略 `assistant.thinking`、`assistant.reasoning`、`assistant.text`、`tool.request` 和 `tool.result` 等会改变活动状态的迟到事件；run-level terminal 事件 MUST 能将对应状态设置为终态。

#### Scenario: Thinking arrives after run completion
- **WHEN** ChatSurface 先收到 `run.completed` 或等价完成终态，再收到 `assistant.thinking`
- **THEN** 会话状态仍为 `completed`
- **AND** 页面不重新显示正在思考或可取消的 running 状态

#### Scenario: Activity arrives after failure or cancellation
- **WHEN** 终态为 `failed` 或 `cancelled` 后收到 reasoning、text 或 tool 活动事件
- **THEN** 会话状态保持原终态
- **AND** 终态提示和继续/取消能力不被迟到事件覆盖

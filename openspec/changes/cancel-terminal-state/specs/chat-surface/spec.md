# Spec Delta

## MODIFIED Requirements

### Requirement: ChatSurface SHALL freeze and preserve terminal task duration

ChatSurface SHALL 在任务完成、失败或取消后停止计时并保留最终耗时，直到下一次 Prompt 被服务端受理；刷新和事件重放不得让已结算耗时重新增长。取消请求确认成功后，ChatSurface SHALL 在等待终态事件期间立即进入取消终态展示。

#### Scenario: Freeze a completed task

- **WHEN** ChatSurface 收到当前任务的完成终态
- **THEN** 任务状态区域显示最终耗时并停止定时更新

#### Scenario: Freeze immediately after cancel confirmation

- **WHEN** 用户取消运行且取消请求返回成功，但终态事件尚未到达
- **THEN** ChatSurface 立即停止任务计时并显示已取消状态
- **AND** 后续重复的终态事件不得重新启动计时

#### Scenario: Start a new task after completion

- **WHEN** 用户发送新的 Prompt 且服务端受理
- **THEN** ChatSurface 清理上一任务的运行态并显示新任务的耗时
- **AND** 上一任务的终态消息仍保留在聊天历史中

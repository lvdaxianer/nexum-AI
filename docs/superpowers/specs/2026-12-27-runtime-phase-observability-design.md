# Runtime Phase Observability Design

## Goal

让 Session 在模型无文本输出、工具执行、事件流恢复和切换回会话时仍能立即显示可信的当前阶段，不再出现“运行中但没有任何反馈”的黑箱窗口。

## Architecture

Core 在每个长耗时执行边界发布稳定的 `run.phase` 事件。事件只携带机器可读的 phase、executionID、step 和发生时间，不携带模型隐思维、原始工具输入或敏感错误。已有的 reasoning、tool、permission、question、retry 和 terminal 事件继续承担细粒度事实记录。

Server 从最近的 `run.phase` 事件和当前 Execution 记录构造安全的 `activity` 快照，并将它放进 Session state；这样页面即使刚切回、尚未接上 SSE，也能从第一次 state 响应得到当前阶段。对旧服务或没有活动运行的 Session，activity 字段省略。

ChatSurface 在 Session ID 变化时立即进入本地 `recovering` 展示，完成 state 加载后优先显示服务端 activity，再连接 SSE。收到 `run.phase` 后更新当前阶段；终态事件清除活动阶段。事件回放与快照恢复继续使用现有 cursor 和 lifecycle 防护。

## Phase contract

Supported phases are `preparing`, `compacting`, `waiting_model`, `streaming_reasoning`, `streaming_text`, `waiting_tool`, `running_tool`, `waiting_permission`, `waiting_question`, `retrying`, and `settling`. UI localizes labels by phase key; the server never emits translated copy.

## Error handling

Phase publication is part of the normal event path but must not turn a successful run into a failure when an observability sink rejects an update. State snapshot failures retain the last real Session status and use the existing retryable recovery message. Unknown phase values are ignored by clients and never replace a known activity phase.

## Testing

Protocol tests cover the phase enum and public state/event shapes. Core tests assert phase ordering around model calls, reasoning/text streaming, tool execution, retry and settlement. Server tests assert state exposes the latest phase. ChatSurface tests assert immediate local recovery feedback and phase event/state projection. All seven repository documentation locales describe the same phase contract.

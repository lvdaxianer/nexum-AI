# session-transport-recovery Specification

## Purpose
为 Session 事件流提供有限、可观测且可恢复的连接生命周期，使客户端在短暂断线后可以从最后游标继续读取，而不会重复消费已经完成的工具调用，也不会无限等待。

## Requirements

### Requirement: SSE reconnect SHALL be bounded and cursor-based

SSE 客户端 SHALL 在连接异常后使用 Session ID 和最后收到的事件游标进行有限次数重连，并使用带抖动的指数退避和最大重连时间；重连预算耗尽后 MUST 返回稳定的 transport 错误。

#### Scenario: First disconnect reconnects successfully
- **WHEN** 事件流首次连接断开且 Session 仍在运行
- **THEN** 客户端在退避后携带最后事件游标重连，并继续接收后续事件

#### Scenario: Reconnect budget is exhausted
- **WHEN** 事件流连续断开且达到最大重连次数或最大重连时间
- **THEN** 客户端停止等待并返回 `NEXUM_TRANSPORT_ERROR`

### Requirement: SSE replay SHALL not duplicate completed tool calls

服务端 SHALL 根据 Session ID 和事件游标稳定重放事件，客户端 SHALL 丢弃已消费的事件 ID 或等价序列号；重连不得再次执行或再次确认已经完成的工具调用。

#### Scenario: Reconnect after a completed tool
- **WHEN** 客户端已收到某个 `tool.completed`，随后连接断开并从上一个游标重连
- **THEN** 客户端最终只保留一个该工具完成事件，并继续处理后续事件

### Requirement: Transport lifecycle SHALL be observable

事件流 SHALL 产生结构化的连接建立、heartbeat、重连、断开和终态事件；每个事件 SHALL 携带可用的 requestId、traceId、sessionId 和 workflowId 关联字段，且异常断开不得静默关闭。

#### Scenario: Connection lifecycle is reported
- **WHEN** 客户端建立连接、收到 heartbeat、发生断开或达到终态
- **THEN** 事件流包含对应结构化状态和安全摘要，且不包含请求体、响应体或凭据

### Requirement: Transport recovery SHALL replay durable control facts

Session transport SHALL 使用 eventID 或 sequence cursor 重放 durable Prompt、Goal、interaction 和 execution facts，并 SHALL 区分 transport event 与 business event。

#### Scenario: Reconnect after a Prompt steer
- **WHEN** 客户端在 steer 后断线并携带旧 cursor 重连
- **THEN** 服务重放缺失的 Prompt 和 execution facts
- **AND** 不重复触发已经完成的控制操作

### Requirement: Interaction recovery SHALL preserve pending replies

待处理 Permission、Question 或其他 interaction SHALL 暴露稳定 request identity 和状态；重连不得丢失 pending interaction，也不得重复结算已回复 interaction。Interaction snapshot SHALL distinguish `pending` requests that can still be replied to from `recovery_required`, `orphaned` or `expired` records that require runtime recovery.

#### Scenario: Reply after reconnect
- **WHEN** 客户端重连后回复一个仍 pending 的 interaction
- **THEN** Runtime 接受一次幂等 reply 并发布 resolved fact
- **AND** 后续重复 reply 返回原结果

#### Scenario: Snapshot contains a live pending interaction

- **WHEN** the runtime is still waiting for a Permission or Question reply
- **THEN** the snapshot returns the stable request ID with status `pending` and enough safe request data for the client to render the reply controls

#### Scenario: Snapshot contains an interaction without a live waiter

- **WHEN** a persisted interaction cannot be resumed by the current runtime
- **THEN** the snapshot returns its recovery status and the client can distinguish it from a replyable pending interaction

#### Scenario: Reply uses the restored request identity

- **WHEN** a client replies to a `pending` interaction after browser refresh
- **THEN** the runtime routes the reply using the same request ID and preserves its existing idempotent result behavior

### Requirement: Transport failure SHALL remain separate from Session failure

网络断开、cursor 过期或同步失败不得直接把 Session 标记为 failed、cancelled 或 completed；客户端 SHALL 获得可重试的同步错误。

#### Scenario: Cursor is expired
- **WHEN** 事件 cursor 已无法直接重放
- **THEN** 客户端执行一次 authoritative snapshot recovery
- **AND** 不重新发送 Prompt 或重复工具调用

# Spec Delta

## ADDED Requirements

### Requirement: Transport recovery SHALL replay durable control facts

Session transport SHALL 使用 eventID 或 sequence cursor 重放 durable Prompt、Goal、interaction 和 execution facts，并 SHALL 区分 transport event 与 business event。

#### Scenario: Reconnect after a Prompt steer
- **WHEN** 客户端在 steer 后断线并携带旧 cursor 重连
- **THEN** 服务重放缺失的 Prompt 和 execution facts
- **AND** 不重复触发已经完成的控制操作

### Requirement: Interaction recovery SHALL preserve pending replies

待处理 Permission、Question 或其他 interaction SHALL 暴露稳定 request identity 和状态；重连不得丢失 pending interaction，也不得重复结算已回复 interaction。

#### Scenario: Reply after reconnect
- **WHEN** 客户端重连后回复一个仍 pending 的 interaction
- **THEN** Runtime 接受一次幂等 reply 并发布 resolved fact
- **AND** 后续重复 reply 返回原结果

### Requirement: Transport failure SHALL remain separate from Session failure

网络断开、cursor 过期或同步失败不得直接把 Session 标记为 failed、cancelled 或 completed；客户端 SHALL 获得可重试的同步错误。

#### Scenario: Cursor is expired
- **WHEN** 事件 cursor 已无法直接重放
- **THEN** 客户端执行一次 authoritative snapshot recovery
- **AND** 不重新发送 Prompt 或重复工具调用

# Spec Delta

## ADDED Requirements

### Requirement: 首增量恢复事件 SHALL 保持有序且只结算一次

首增量超时恢复 SHALL 发布可关联的模型超时、压缩、重试和终态事件；同一执行 SHALL 最多产生一次强制压缩恢复和一次最终 settled 结算。

#### Scenario: 首增量超时后压缩重试
- **WHEN** 首次模型请求没有首个有效增量并触发恢复
- **THEN** 事件顺序 SHALL 先包含模型首增量超时，再包含 `context.compaction.started`、`context.compaction.completed` 和新的 `model.attempt`
- **AND** 成功后 SHALL 只产生一次 `run.settled` completed 结算

#### Scenario: 恢复最终失败
- **WHEN** 强制压缩后的模型请求再次首增量超时
- **THEN** Runtime SHALL 发布稳定的 timeout 终态
- **AND** SHALL 只产生一次 `run.settled` failed 结算

### Requirement: ChatSurface SHALL reconcile terminal Session state

ChatSurface 在运行、重试、等待交互或恢复期间 SHALL 定期读取权威 Session state；如果 SSE 没有送达终态事件但 Session 已进入 completed、failed 或 cancelled，客户端 SHALL 复用 snapshot recovery 收口 UI，且 SHALL 在离开活动状态、页面卸载或页面隐藏时停止对账。

#### Scenario: SSE 丢失终态事件
- **WHEN** 后端 Session 已经进入 terminal status，但 ChatSurface 没有收到对应的终态 SSE
- **THEN** ChatSurface SHALL 在下一次状态对账中恢复历史和状态并停止显示“正在思考”
- **AND** SHALL 不得重复发送 Prompt 或启动新的模型调用

# Spec Delta

## ADDED Requirements

### Requirement: 首个有效模型增量 SHALL 有独立等待上限

模型流 SHALL 支持独立的首增量等待时限；`assistant.reasoning`、`assistant.text` 和 tool-call 属于有效增量，服务端 thinking heartbeat 不属于有效增量。

#### Scenario: 首个 reasoning 增量及时到达
- **WHEN** 模型在首增量时限内发送 reasoning、text 或 tool-call
- **THEN** Runtime SHALL 取消首增量 watchdog
- **AND** SHALL 继续使用现有流空闲超时和正常终止语义

#### Scenario: 首个有效增量超时
- **WHEN** 模型在首增量时限内没有发送任何有效增量
- **THEN** Runtime SHALL 通过 AbortSignal 取消上游流
- **AND** SHALL 返回可区分的首增量超时错误

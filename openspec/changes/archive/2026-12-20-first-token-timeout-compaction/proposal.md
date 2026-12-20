# Proposal

## Why

当前 Workbench 的模型请求可能长时间停留在“正在思考”，而没有首个有效模型增量时也不会主动收敛。上下文压缩只在下一次模型调用前触发，无法恢复已经卡住的当前调用，导致用户只能手动取消或等待上游连接结束。

## What Changes

- 增加可配置的首个有效模型增量等待上限，默认 10 秒；`assistant.reasoning`、`assistant.text` 和 `tool-call` 都算有效增量，服务端 heartbeat 不算。
- 首个有效增量超时后，主动取消当前模型流，强制压缩一次可压缩历史，并只重试当前步骤一次。
- 第二次仍未收到有效增量时，发布稳定的模型首增量超时终态，禁止无限重试或无限等待。
- 保留已有的上下文溢出压缩和模型流空闲超时语义，不重复重放已经产生可见增量的模型步骤。
- 为 Test Workbench 暴露首增量超时和请求上下文预算配置，并补充压缩/超时的回归测试与可观察事件。
- ChatSurface 在运行期间定期对账 Session 权威状态；即使 SSE 丢失终态事件，页面也能自动收口，不依赖刷新。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `context-compaction-policy`: 首增量超时恢复必须能够强制压缩并在压缩后继续下一次模型尝试，且有单次重试上限。
- `model-stream-termination`: 模型流在没有首个有效增量时必须有独立的首增量等待上限，并能通过 AbortSignal 结束上游资源。
- `nexum-model-reliability`: 首增量超时属于可恢复的模型调用失败，必须在无可见增量时执行一次有界压缩恢复，之后返回稳定超时错误。
- `nexum-run-lifecycle`: 首增量超时、压缩恢复、重试和最终 settled 事件必须保持有序、可恢复且只结算一次。

## Impact

- 修改 `packages/nexum-core` 的模型流读取、超时恢复和事件/journal 语义。
- 修改 `packages/nexum-application` 与 `packages/nexum-test` 的 Workbench runtime 配置。
- 修改 `packages/nexum-chat-surface` 的运行状态恢复，补上终态事件丢失时的轻量对账。
- 增加 Core、Application 和 Workbench 配置测试；不新增外部 API 路由，不修改生成 client。

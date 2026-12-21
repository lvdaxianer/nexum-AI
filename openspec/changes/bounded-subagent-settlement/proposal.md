# Proposal

## Why

父 Session 当前会把每个子代理的长摘要逐条持久化并再次送入模型上下文。复杂任务在多轮并发结算后会持续放大上下文，导致模型请求无效、父任务无法继续，违背“子代理完成后唤醒父并持续闭环”的目标。

## What Changes

- 将父 Session 的子代理结算改为有界聚合投影，而不是逐条复制子代理完整摘要。
- 保留子 Session 的完整历史、最终结果和结果引用，父 Session 仅接收可追溯的状态计数与有限引用。
- 为消息历史增加按稳定来源原子更新的能力，保证并发结算幂等且不会覆盖其他父消息。
- 保持叶子子代理约束：子代理不得再次创建或调用子代理。
- 父 Session 被子代理结算唤醒时，使用不持久化的最新聚合状态提示，避免恢复调用读取旧的历史末条消息。

## Capabilities

### New Capabilities

- `bounded-subagent-settlement`: 为父 Session 提供有界、可恢复、可追溯的子代理结算投影。

### Modified Capabilities

- `subagent-runtime`: 修改父 Session 自动结算通知的上下文承载方式，完整结果仍通过持久化子代理结果保留。

## Impact

- 影响 `packages/nexum-core` 的子代理协调器、消息历史端口和测试。
- 影响 `packages/nexum-persistence` 的内存与文件消息存储实现。
- 不改变 `subagent_collect` 的结果读取契约，不需要生成客户端代码。

# context-compaction-policy Specification

## Purpose
为不同上下文窗口和不同模型适配器提供统一、可解释且完全本地执行的上下文压缩准入策略，避免固定阈值造成过早压缩或请求溢出。

## Requirements

### Requirement: Compression threshold SHALL follow effective model capacity

Core SHALL calculate the default compression threshold from the model context window and a reserved output budget. When `contextWindow` is valid, the effective capacity SHALL subtract the configured `maxOutputTokens`, or 20% of the context window when no valid output limit is available; the default threshold SHALL be 80% of that effective capacity, rounded down and bounded to at least 8,000 tokens without exceeding the effective capacity.

#### Scenario: Calculate a threshold for a known window

- **WHEN** a model exposes a valid 16,000-token context window and no output limit
- **THEN** the strategy reserves 20% for output
- **AND** the default compression threshold is 10,240 tokens

#### Scenario: Respect a model-specific output limit

- **WHEN** a model exposes a valid 32,000-token context window and a valid 4,000-token maximum output
- **THEN** the strategy calculates the threshold from 28,000 effective input tokens
- **AND** the default compression threshold is 22,400 tokens

### Requirement: Unknown model capacity SHALL use a 256K local fallback

When the adapter or model does not expose a valid context window, Core SHALL use a 256,000-token fallback context window and reserve 30% (76,800 tokens) for output. The resulting default compression threshold SHALL be 143,360 tokens. Threshold calculation SHALL be synchronous and local, and SHALL NOT call a Provider token-counting endpoint or any other remote service.

#### Scenario: Use the fallback for an old adapter

- **WHEN** a legacy adapter exposes an estimator but no context window
- **THEN** Core uses 256,000 tokens as the fallback context window
- **AND** Core reserves 76,800 tokens for output
- **AND** Core uses 143,360 tokens as the default compression threshold
- **AND** the model request proceeds without a metadata or token-counting network call

#### Scenario: Ignore an invalid window

- **WHEN** an adapter reports a zero, negative, non-finite, or otherwise invalid context window
- **THEN** Core ignores that value
- **AND** Core uses the 256,000-token fallback context window
- **AND** Core uses 143,360 tokens as the default compression threshold

### Requirement: Explicit threshold configuration SHALL override automatic calculation

When `compactionThreshold` is a positive finite number, Core SHALL normalize it to an integer and use it instead of the model-derived or fallback threshold. When it is zero, negative, non-finite, or otherwise disabled by the existing configuration contract, automatic compression SHALL remain disabled.

#### Scenario: Override a known model window

- **WHEN** a model-derived threshold is 10,240 and the caller configures `compactionThreshold` as 4,096
- **THEN** Core uses 4,096 as the compression threshold
- **AND** the model window does not replace the explicit value

#### Scenario: Disable automatic compression

- **WHEN** the caller configures `compactionThreshold` as zero
- **THEN** Core does not start automatic compression based on estimated tokens
- **AND** forced context-overflow recovery remains available

### Requirement: Compression SHALL precede the next model attempt

When the local estimate reaches the selected threshold before a model step, Core SHALL publish the compression-start event, complete or fail compression, and only then attempt the next model request. A failed compression SHALL remain observable and SHALL NOT be converted into a successful model response.

#### Scenario: Compress before continuing the loop

- **WHEN** the estimated prompt reaches the selected threshold before a model step
- **THEN** the event order contains `context.compaction.started` before the next `model.attempt`
- **AND** a successful compression is followed by the model request using the compacted history

#### Scenario: Preserve a compression failure

- **WHEN** the compaction port fails before the next model attempt
- **THEN** Core publishes `context.compaction.failed`
- **AND** Core does not issue that next model attempt

### Requirement: Compression SHALL avoid immediate repeated admission

After a successful compaction, Core SHALL apply a local watermark so a compacted prompt that is still near the threshold does not cause an identical compaction on the next request. Forced context-overflow recovery SHALL remain available.

#### Scenario: Do not compact the same summary repeatedly

- **WHEN** a successful compaction produces a prompt above the normal threshold
- **THEN** the next admission uses a lower watermark or records the recent compaction state
- **AND** Core does not invoke the compaction port again solely because the summary remains above the normal threshold

### Requirement: 首增量超时 SHALL 触发一次强制压缩恢复

当模型请求在首个有效增量等待上限内没有收到 reasoning、text 或 tool-call 时，Core SHALL 取消当前请求，强制调用一次 ContextCompactionPort，并在压缩成功后重建当前步骤的模型请求。

#### Scenario: 首增量超时后继续执行
- **WHEN** 当前模型请求在配置的首增量时限内没有产生有效增量且存在可用压缩器
- **THEN** Core SHALL 发布超时和压缩开始事件
- **AND** 压缩成功后 SHALL 只重新发起一次当前模型步骤

#### Scenario: 强制压缩失败
- **WHEN** 首增量超时后的强制压缩失败
- **THEN** Core SHALL 发布 `context.compaction.failed`
- **AND** SHALL 不再发起当前步骤的模型重试

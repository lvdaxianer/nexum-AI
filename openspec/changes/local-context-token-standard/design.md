# Design

## Context

当前 `ContextCompactionPort` 同时承担摘要和 `estimate(messages)`，demo 另有按字符计算的 estimator，应用层还有一套只用于 usage 的字符估算。三种模型协议已经拥有各自的消息序列化逻辑，但尚未暴露统一的 token 估算能力。See `proposal.md` - Why。

本变更必须满足两个硬约束：第一，Core 不依赖 Provider SDK 或 Provider 私有类型；第二，发送前 token 计算必须是本地同步路径，禁止为了计数调用远程 `count_tokens`/`countTokens` 接口，避免额外延迟和新的失败点。

## Goals / Non-Goals

**Goals:**

- 定义统一的 `ModelPrompt -> NexumContextTokenEstimate` Core contract。
- 让估算覆盖协议实际可见的消息、推理、工具、附件和协议开销。
- 让三种协议和 9 个官方 Provider adapter 都具备本地 estimator 路径。
- 让默认 3000 阈值基于完整本地估算主动触发压缩。
- 让 Provider usage 只做事后校准，并能安全展示估算来源与分项。
- 复用现有 ChatSurface 思考动画显示压缩状态。

**Non-Goals:**

- 不实现任何远程 token 计数 API client。
- 不把完整 tokenizer 或原始模型词表暴露到公共 HTTP API。
- 不在本变更中重写三种协议的生成/流式解析逻辑。
- 不改变 Session 历史持久化语义或压缩摘要算法本身。

## Decisions

### Decision: Core owns the standard, protocols own request semantics

Core 定义 source、confidence、breakdown 和 `inputTokens`，并负责压缩准入；协议层复用实际 serializer 计算协议字段、角色、JSON、工具和附件的本地开销。这样同一份 `ModelPrompt` 可以经过不同协议得到不同结果，但结果结构和压缩规则保持一致。

备选方案是把 `estimate(messages)` 留在压缩器中。该方案无法看到工具定义、临时 system context 和协议 envelope，正是当前漏算的根因，因此不采用。

### Decision: Local provider counter before protocol fallback

计数选择顺序固定为：本地 Provider/model tokenizer → 协议 serializer-aware estimator → Core heuristic fallback。Provider-specific counter 只允许使用随应用安装的 tokenizer、词表或离线规则；它不得读取 credential、调用网络或等待上游。

备选方案是调用 Provider 官方 count endpoint。虽然部分 Provider 提供该能力，但会增加一次网络往返、独立限流和隐私/可用性边界，且不能保证与真正生成请求完全一致，因此不符合本项目的本地零网络约束。

### Decision: Estimate the exact prompt shape used by the next call

Core 在解析临时 system context、skills、tool definitions 后组装完整 `ModelPrompt`，再进行压缩判断。压缩时只从摘要持久化输入中排除不可持久化的产品 context，但 estimator 仍按下一次模型请求会看到的完整 prompt 计算。

### Decision: Keep remote usage as calibration only

完成事件中的 Provider `promptTokens` 保留为事实来源，用于记录本地估算差异和后续校准；它不能进入发送前 admission。校准数据只记录数值、来源和差异，不记录消息正文、工具参数或附件原文。

### Decision: Preserve current UI activity component

Core 继续发布已有 `context.compaction.started/completed/failed` 事件；ChatSurface 只扩展现有 live thinking/activity 状态映射，显示 `压缩中`，不新建动画、不复制 CSS、不产生第二个尾部活动项。

## Risks / Trade-offs

- **[本地 heuristic 与 Provider 实际 usage 有偏差]** → 每个结果标记 source/confidence；保留协议开销和安全余量；用完成后的 provider usage 做校准。
- **[不同协议的图片 token 规则无法完全统一]** → 统一 breakdown 接口，图片计数由协议/model counter 负责；无法精确时使用不按 base64 长度线性增长的保守规则。
- **[本地 tokenizer 包体积增加]** → tokenizer 作为可选的本地 counter 注册；没有本地算法的 Provider 不阻塞功能，使用 protocol fallback。
- **[模型配置在计数和发送之间发生变化]** → 使用 Session 固定的 model snapshot；configured ModelPort 的 estimator 和 prompt 使用相同快照校验。
- **[压缩事件顺序导致 UI 闪烁]** → 复用现有有序事件流和唯一 live activity projection，为 started/completed/failed 增加状态转换测试。

## Migration Plan

1. 先增加 Core 类型、fallback 和协议 capability，保留旧 telemetry option 作为兼容 fallback。
2. 将 `ContextCompactionPort` 的估算职责移除，demo 和 application 删除重复字符计数。
3. 接入 Chat Completions、Responses、Messages 的本地协议 estimator，再绑定 9 个官方 Provider adapter。
4. 运行 Core、Integration、Application、Protocol 和 demo 定向测试，再运行根目录 `bun run check`。
5. 启动 `bun run dev:live`，验证旧 Session、新 Session、达到阈值、未达到阈值和压缩失败状态。
6. 回滚时保留 Core fallback 和旧事件兼容字段；如果某个本地 tokenizer 不稳定，只移除该 counter 注册，自动回落到协议 estimator，不影响模型生成。

## Open Questions

无。是否公开 token breakdown 属于后续 UI/API 决策；第一版内部事件即可完成验证，不需要修改公共 HttpApi。

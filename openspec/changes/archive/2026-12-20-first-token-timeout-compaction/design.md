# Design

## Context

See `proposal.md` - Why. 当前 Core 已经支持模型流空闲超时、上下文压缩和 AbortSignal，但首增量等待没有独立边界；Workbench 也没有把首增量超时与压缩恢复配置接起来。现有 `ContextCompactionPort` 只负责接收消息并返回 summary，不应在压缩阶段再次隐式调用模型，避免恢复路径递归变慢。

## Goals / Non-Goals

**Goals:**

- 在模型流尚未产生任何有效增量时，以短首增量 watchdog 及时结束当前请求。
- 将首次首增量超时恢复为一次强制压缩和一次重试，并保持 Prompt、工具副作用和 execution identity 不重复。
- 让超时、压缩和重试事件可以按现有 Session event/journal 顺序恢复。
- 为 Workbench 提供可配置的默认首增量时限和 request context budget。

**Non-Goals:**

- 不对已经持续产生 reasoning、text 或 tool-call 的模型流设置总推理时长上限。
- 不在本变更中实现第二次 LLM 摘要调用。
- 不改变已有模型流空闲超时、context overflow recovery、Prompt admission 或公共 HTTP 路由。

## Decisions

### 1. 首增量 watchdog 放在 Core 的模型流读取边界

在 `readModelWithTimeout`/`promptWithRetry` 组合中区分“首个有效增量等待”和“后续增量空闲等待”。`reasoning`、`text`、`tool-call`、以及带有有效 reasoning/text/tool call 的 chunk 会关闭首增量 watchdog；服务端 `assistant.thinking` heartbeat 不参与判断。这样不误杀正在持续输出 reasoning 的模型。

备选方案是只在 UI 层根据计时器中断请求，但 UI 不能保证所有 Client、CLI、ACP 都遵守同一边界，因此不采用。

### 2. 首增量超时只触发一次强制压缩恢复

首增量超时只在当前模型步骤尚未产生有效输出时进入恢复：Abort 当前上游流，调用 `compactMessagesIfNeeded(..., force = true)`，持久化 canonical history，重新注入临时上下文，再发起一次模型请求。通过局部 `firstTokenCompacted` 标记禁止递归恢复；第二次首增量超时直接保留稳定 timeout 失败。

已有的普通模型错误 retry 和 context overflow retry 保持独立，避免“网络重试、首增量恢复、上下文压缩”无限交替。

### 3. 错误与事件复用现有 timeout 语义并增加原因字段

内部仍使用 `NexumModelError("timeout", ...)` 以复用现有取消、终态和公共错误映射；事件增加 `model.first_token.timeout`，并在 `model.retry`/压缩事件中携带 `reason: "first-token-timeout"`。这样不引入新的 HTTP 路由或生成 client 类型，同时保留可观测的具体原因。

### 4. Workbench 使用短默认值，所有值可覆盖

`packages/nexum-test/src/dev.ts` 默认传入 `firstTokenTimeoutMs = 10_000`，并从 `NEXUM_TEST_FIRST_TOKEN_TIMEOUT_MS` 读取覆盖值；`NEXUM_MODEL_REQUEST_TOKEN_BUDGET` 保持可配置，并在 Workbench 文档中说明它控制压缩准入。Core 不强制给所有嵌入式调用方增加默认首增量时限。

### 5. 先验证 Core 恢复，再验证 Workbench 配置

测试先在 Core 构造无首增量、首增量成功、压缩失败、取消恢复和已产生 reasoning 的模型流；再在 Application/Workbench 配置层验证环境变量传递。测试不依赖真实 Provider，不引入全局 mock 或外部网络。

### 6. ChatSurface 对账权威 Session 状态

SSE 是实时展示通道，不作为唯一终态来源。ChatSurface 在运行、重试、等待交互或恢复状态下每 5 秒读取一次 Session state；发现后端已经进入 completed、failed 或 cancelled 时，复用既有 snapshot recovery 收口消息、交互和任务计时。页面隐藏时暂停轮询，状态离开活动态或组件卸载时清理 timer，避免重复请求和资源泄漏。

## Risks / Trade-offs

- [模型首 token 本身较慢] → 默认值设为 10 秒且可通过环境变量调整；收到任意有效 reasoning 后不再触发首增量超时。
- [压缩器质量不足] → 本变更只要求调用现有 `ContextCompactionPort`，不伪造 LLM 摘要；没有压缩器时保持原有 timeout 失败，不 silently 丢失历史。
- [超时后重复请求产生副作用] → 仅在没有有效增量和工具调用前恢复；局部恢复标记限制一次重试，已有 durable execution identity 不变。
- [事件顺序被异常打断] → 复用现有 append journal/publish 路径，并增加事件顺序回归断言。

## Migration Plan

1. 先部署 Core 的首增量 watchdog 和压缩恢复代码，默认 Workbench 首增量时限为 10 秒。
2. 通过 `NEXUM_TEST_FIRST_TOKEN_TIMEOUT_MS` 和 `NEXUM_MODEL_REQUEST_TOKEN_BUDGET` 调整不同 Provider 的本地联调参数。
3. 观察 `model.first_token.timeout`、`context.compaction.*` 和最终 `run.settled` 事件；若 Provider 的首 token 延迟过高，临时提高配置而不回滚 Core。
4. 回滚时移除 Workbench 配置即可关闭首增量 watchdog；Core 仍保留已有模型流空闲超时和 context overflow recovery。

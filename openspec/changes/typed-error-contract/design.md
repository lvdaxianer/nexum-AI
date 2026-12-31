# Design

## Context

当前错误语义分布在 `NexumModelError`、`NexumRunError`、MCP 错误、工具结果、HTTP 错误和 UI 事件中。部分边界已经有稳定 `failureCode`，但未知异常会在 Coding Loop 终点被转换为通用消息，目标模式恢复又可能覆盖第一次失败。Protocol 已经承担事件契约职责，Client 和 ChatSurface 需要兼容旧事件，因此本设计采用增量字段扩展而不是替换现有 `failureCode`。

## Goals / Non-Goals

**Goals:**

- 建立一个由 Core 生成、Protocol 传递、Server 脱敏、Client 消费的统一错误对象。
- 让模型、MCP、Tool、Session、Persistence、HTTP、取消、超时和内部异常都有稳定 `code` 与 `type`。
- 保留错误的重试、恢复、阶段和链路信息，并避免恢复阶段覆盖原始根因。
- 让旧客户端继续使用 `failureCode`，让新客户端获得结构化诊断和正确恢复动作。
- 对未知异常提供明确的 `NEXUM_INTERNAL_ERROR`，而不是无类型或无上下文的失败。

**Non-Goals:**

- 本变更不重写所有现有错误码，也不改变已有可重试策略的默认次数和退避算法。
- 本变更不向用户暴露原始堆栈、完整 Prompt、请求体、响应体或凭据。
- 本变更不引入第三方错误监控依赖，也不建立新的集中式日志服务。
- 本变更不修改 MCP 注册、Browser Adapter 或 Tool 的业务能力，仅补充其错误传播契约。

## Decisions

### 1. 使用 `error` 结构并保留 `failureCode`

终态事件继续保留 `failureCode`，新增可选的 `error` 对象。`error.code` 与 `failureCode` 必须一致；`error.type` 使用有限集合；`message` 是 caller-safe 文本；`diagnostics` 只允许白名单字段。这样可以兼容已经发布的 Client 和事件回放数据，同时为新 UI 提供统一入口。

备选方案是替换 `failureCode` 为嵌套对象，但会破坏已有事件消费者，因此不采用。

### 2. 在错误创建边界完成归类

模型适配器、MCP Registry、Tool Runtime、Persistence Port 和 HTTP Server 是各自错误的所有权边界。错误在这些边界被转换成 Nexum 错误后，Core 只传播已分类错误，不重复猜测字符串。Core 只对真正未知的异常执行最终兜底，生成 `NEXUM_INTERNAL_ERROR`。

备选方案是在 UI 或 Server 通过错误文本猜类型，无法保证稳定性，因此不采用。

### 3. 采用“领域错误码 + 通用类型”的组合

错误码表达精确原因，例如 `NEXUM_MODEL_NETWORK_ERROR`、`NEXUM_MCP_AUTH_FAILED` 和 `NEXUM_TOOL_TIMEOUT`；错误类型表达处理策略，例如 `network`、`authentication`、`timeout`、`mcp` 和 `internal`。UI 优先按错误码匹配具体文案，未识别的新错误按类型提供安全兜底动作。

### 4. 恢复链路保存错误血缘

运行终态使用 `primaryError` 和可选 `recoveryError` 保存错误血缘；恢复事件沿用原 execution ID，并携带当前恢复尝试。达到上限时使用稳定的恢复耗尽错误，但不删除最初的根因。这样既能自动恢复，也能解释“为什么最终仍失败”。

### 5. 诊断字段使用白名单和长度限制

公共诊断仅允许 `phase`、`errorName`、HTTP `status`、`providerCode`、`retryAfterMs`、`requestBytes`、`providerRequestID` 以及链路 ID。所有字符串都经过长度限制和敏感字段脱敏；不会把原始 Error 对象直接序列化。

备选方案是发布完整 `cause` 或 stack，虽然排障方便，但有 Prompt、凭据和内部路径泄露风险，因此不采用。

### 6. Client、CLI 和 ChatSurface 共享错误展示解析

在 Client/ChatSurface 侧集中解析 `error` 与旧 `failureCode`，CLI 和通知使用相同的类型映射。展示层只负责将类型映射为用户可读文本和动作，不根据网络异常文本自行推断错误类别。

## Risks / Trade-offs

- [Protocol 字段增加] → 新字段保持可选并保留 `failureCode`，使用旧事件回放测试验证兼容性。
- [错误码数量增长] → 错误码由领域边界维护，类型集合保持有限；新增错误必须同时添加映射和测试。
- [诊断字段泄露] → 使用白名单、脱敏和长度上限，并添加包含敏感字段的回归测试。
- [恢复错误结构变复杂] → 保持 `primaryError`/`recoveryError` 只存在于失败和恢复事件，正常完成事件不增加额外状态。
- [未知异常仍无法定位] → 统一生成 Trace ID 和稳定 fingerprint，并在服务端日志保留受控的错误名称和阶段。

## Migration Plan

1. 先在 Protocol/Core 增加兼容的错误类型和事件字段，并为旧事件提供默认解析。
2. 接着改造模型、MCP、Tool、Persistence 和 HTTP 边界的错误映射。
3. 改造 Coding Loop 和目标模式恢复，确保原始错误不被覆盖。
4. 更新 Client、ChatSurface、CLI 和通知展示，并执行完整检查与包级测试。
5. 通过事件回放验证旧数据；若需要回滚，只移除新字段生产逻辑，保留旧 `failureCode` 和旧事件消费路径。

## Open Questions

无。错误类型集合、兼容策略、脱敏边界和恢复错误血缘已足以支持任务拆分与实现。

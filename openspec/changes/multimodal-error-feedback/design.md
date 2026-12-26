# Design

## Context

详见 `proposal.md` 的 Why。当前 Prompt HTTP 边界能将 admission 阶段的 `NexumModelResolutionError` 映射为稳定 422，但异步 `started.promise` 的拒绝只被消费，未经过服务端失败日志边界；Core 事件摘要也没有把图片能力错误转成可行动的提示。

## Goals / Non-Goals

**Goals:**

- 在 HTTP admission、异步执行和未预期同步抛错三条路径上保持同一图片能力错误契约。
- 复用现有 `NEXUM_MULTIMODAL_UNSUPPORTED` 分类和统一日志脱敏能力。
- 让异步失败日志继承请求的 `requestId`、`traceId`，并补充 `sessionID`、`executionID`。
- 保留现有通用内部错误对未知异常的兜底语义。

**Non-Goals:**

- 不改变模型选择、附件格式、Session 持久化结构或 Provider 请求内容。
- 不在前端新增模型配置面板；前端继续展示服务端返回的 caller-safe 消息。
- 不把图片字节、用户完整 Prompt 或上游原始响应写入日志。

## Decisions

1. **统一服务端失败分类**：扩展现有 Prompt 执行观察边界，在异步 Promise reject 时调用统一 `logRequestFailure`；该边界根据已知能力错误记录 WARN，根据未知异常记录 ERROR。相比在 Core 内新增 logger 依赖，这样可以保留 Core 与 Server 的依赖方向，并复用 HTTP 的 trace context。
2. **统一可行动文案**：图片能力错误使用“当前模型不支持图片输入，请在模型设置中配置并选择支持图片输入的多模态模型后再重试。”。相比“服务暂时不可用”，该文案直接解释原因和下一步；相比只说“未配置”，也覆盖 Session 绑定了不支持图片的模型的情况。
3. **异步观察输入使用参数对象**：为执行观察传入受控的请求上下文对象，避免继续增加位置参数，并只把关联 ID 和稳定错误分类交给日志函数。
4. **Core 安全事件摘要同步修正**：`safeErrorMessage` 对 `multimodal_unsupported` 单独返回相同的可行动提示，保证已受理后才失败的运行事件也不再显示通用执行失败。

## Risks / Trade-offs

- [Risk] 同一失败可能同时产生 HTTP access INFO 和失败 WARN/ERROR，这是两个不同语义的日志事件；保留二者以便按状态和失败分类关联排障。
- [Risk] 异步失败没有原始 HTTP `Request` 对象的可变状态；使用请求方法、路径、ID 和 trace context 的受控摘要，不记录请求体。
- [Risk] 旧客户端可能只显示事件中的 message；保持稳定中文摘要，避免依赖客户端升级才能获得可操作提示。

## Migration Plan

无需数据迁移或配置迁移。发布服务端后，图片能力拒绝继续使用现有错误码，新增字段仅出现在内部日志；回滚可直接恢复旧版本，不影响已持久化的 Session 历史。

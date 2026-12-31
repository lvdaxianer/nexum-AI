# Proposal

## Why

当前运行失败会在部分边界被压缩为“Coding Loop 执行失败”，导致模型网络错误、MCP 连接错误、工具失败、恢复失败和内部异常无法区分，用户无法采取正确动作，开发者也无法根据事件定位根因。本次改造建立跨 Runtime、Protocol、Server 和 Client 的稳定错误契约，保证每个失败都有可识别类型，同时保留必要的安全诊断信息。

## What Changes

- 新增统一的结构化错误信息：`code`、`type`、`message`、`retryable`、`recoverable`、`phase`、`traceId`、`fingerprint` 和脱敏诊断字段。
- 为模型、MCP、Tool/Shell、Session、Persistence、HTTP/API、权限、取消、超时和内部异常建立稳定错误分类。
- 禁止未知异常无类型地降级为通用运行失败；未知异常统一归类为 `NEXUM_INTERNAL_ERROR`，并保留安全的错误名称和链路信息。
- 让 `run.failed`、`session.failed`、`run.settled`、恢复事件和重试事件携带结构化错误信息，同时保留旧版 `failureCode` 兼容字段。
- 目标模式恢复同时保留首次根因和恢复阶段错误，恢复失败不得覆盖原始错误。
- ChatSurface、CLI、通知和客户端错误对象按错误类型展示可执行的恢复动作，而不是只显示“运行失败”。
- 对公共错误进行统一脱敏，禁止暴露凭据、Cookie、Authorization、完整 Prompt、脚本正文、完整请求体和原始堆栈。

## Capabilities

### New Capabilities

- `error-taxonomy`: 跨模块稳定错误类型、错误码、错误诊断字段和安全传播规则。

### Modified Capabilities

- `nexum-model-reliability`: 模型失败必须携带统一错误分类和安全诊断信息。
- `nexum-run-lifecycle`: 运行终态、重试和工具终态必须携带结构化错误信息。
- `session-execution-recovery`: 自动恢复必须保留原始错误、恢复错误和最终恢复状态。
- `execution-traceability`: 错误分类必须与 requestId、traceId、runID 和 executionID 关联。
- `client-response-safety`: 客户端必须保留结构化错误类型和安全诊断字段。
- `chat-surface`: 错误展示必须区分错误类型并提供与类型匹配的操作。

## Impact

- 影响 `packages/nexum-core` 的错误定义、Coding Loop、模型重试、工具执行和恢复流程。
- 影响 `packages/nexum-integrations` 的模型适配器错误映射。
- 影响 `packages/nexum-protocol` 的事件数据契约；公共 Protocol 变更后需要从 `packages/client` 重新生成客户端代码。
- 影响 `packages/nexum-server` 的 HTTP 错误响应和错误脱敏边界。
- 影响 `packages/nexum-chat-surface`、`packages/nexum-cli`、`packages/nexum-application` 的错误展示和通知。
- 需要增加 Core、Integration、Server、Client 和 ChatSurface 的单元/集成测试，不引入新的运行时依赖。

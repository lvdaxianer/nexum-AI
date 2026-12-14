# Proposal

## Why

当前自定义模型没有强制声明总上下文长度和最大输出长度，Core 只能回退到过小的固定阈值，导致请求在实际可用容量远未耗尽时反复压缩，甚至在输出预算不足时才暴露上游错误。官方模型目录也没有系统地携带已核实的容量数据，适配器无法用同一套协议参与压缩和输出预算计算。

## What Changes

- 新增统一的模型容量契约：`contextWindow` 表示总上下文容量，`maxOutputTokens` 表示单次最大输出；两者均为正整数，且最大输出不得超过总上下文。
- 自定义模型在 UI、Server 和持久化边界均必须填写并通过这两个字段的校验；错误需指出具体字段，不能静默使用默认值。
- 官方模型预设携带已经从官方文档核实的容量数据；官方没有公开最大输出的模型只保留已核实的上下文窗口，不伪造数据。
- 运行时统一按“适配器最大输出、剩余上下文、Nexum 安全上限”取最小值，避免只配置 `contextWindow` 时向上游请求不可用的输出长度。
- 上下文压缩使用模型真实容量，默认使用 80% 的有效输入容量，并保留未知模型的安全 fallback 和最小压缩阈值，避免每次请求重复压缩。
- Provider catalog、模型快照和公共 Protocol 类型同步暴露容量元数据；公共 HTTP API 变化后重新生成 Client。

## Capabilities

### New Capabilities

- `model-capacity-contract`: 定义官方与自定义模型的容量字段、校验、输出预算和兼容行为。

### Modified Capabilities

- `model-adapter-registry`: 官方 preset 必须携带已核实的容量元数据，并校验容量关系。
- `provider-model-catalog`: Provider catalog、模型配置和快照返回容量元数据。
- `context-compaction-policy`: 压缩阈值按有效容量的 80% 计算，未知模型使用安全 fallback，并避免紧接着重复压缩。

## Impact

- 影响 `packages/nexum-core` 的模型类型、配置校验、输出预算和压缩策略。
- 影响 `packages/nexum-persistence` 的模型注册与旧配置读取兼容。
- 影响 `packages/nexum-server` 的 HTTP 入参校验和安全响应。
- 影响 `packages/nexum-integrations` 的官方 preset、runtime 端口和 provider catalog。
- 影响 `packages/nexum-test` 的自定义模型表单和相应 UI 测试。
- 影响公共 Protocol 类型；仓库实际客户端包为 `packages/nexum-client`，无生成脚本，已通过根目录类型检查验证类型链路。

# Proposal

## Why

当前模型运行时已经具备协议中立语义，但协议实现、Provider profile 和默认注册逻辑仍集中在 Integration 入口中，导致 Core 的协议选择容易被误解为 Provider 适配器选择，也没有清晰的用户自定义 Adapter 扩展边界。现在需要把标准、适配器实现和模型预设分层，同时保持单一 `@nexum/integrations` 包并通过 subpath 暴露模块。

## What Changes

- 在 Core 定义协议、Adapter、Preset、模型类型、输入输出模态和能力矩阵的稳定契约。
- 增加显式 Adapter Registry；Adapter ID 与 Protocol ID 分离，多个 Adapter 可以实现同一 Protocol。
- 将官方协议实现和 Provider profile 组织到 `@nexum/integrations/model-adapters/*` subpath，不新增 npm 包。
- 将 OpenAI、Anthropic、DeepSeek、Moonshot/Kimi 的官方配置预设作为可注册模块提供；预设包含地址、模型、协议、能力和 Key 要求，但不包含凭证。
- 支持用户通过同一 Adapter 契约注册自定义模块和自定义 Preset。
- 扩展公共 Model Catalog，安全暴露 preset、模型类型、模态和能力信息。
- 保留现有根入口导出作为兼容层，逐步迁移调用方到新的 model-adapters subpath。

## Capabilities

### New Capabilities

- `model-adapter-registry`: 定义可注册、可解析、可由用户扩展的模型 Adapter 与 Preset 运行时。

### Modified Capabilities

- `model-protocol-adapters`: 将协议选择与 Adapter 实现选择明确分离，并保持协议中立语义。
- `provider-model-catalog`: Catalog 增加安全的 preset、模型类型、输入输出模态和能力元数据。

## Impact

- 影响 `packages/nexum-core` 的模型契约、配置和注册表。
- 影响 `packages/nexum-integrations` 的模型实现目录、subpath exports 和官方 Provider profiles。
- 影响 `packages/nexum-application` 的模型运行时注入方式。
- 影响 `packages/nexum-protocol`、`packages/nexum-server` 和 `packages/nexum-client` 的模型配置与 Catalog 类型。
- 不新增 npm 包；用户自定义 Adapter 只需依赖公开 Core 契约并在 Runtime 注册。
- 凭证继续只通过 `credentialRef` 或运行时 secret port 提供，不能进入 Preset、Catalog 或日志。

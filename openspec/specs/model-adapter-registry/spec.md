# model-adapter-registry Specification

## Purpose
为模型运行时提供可扩展的 Adapter 注册和 Preset 发现能力，使官方实现与用户自定义模块共享同一标准，同时让协议、Provider 配置和凭证保持清晰隔离。

## Requirements

### Requirement: Adapters SHALL be resolved by explicit identity

运行时 SHALL 根据模型配置中的显式 Adapter ID 解析实现，并校验该 Adapter 声明的 Protocol；未知、未注册或不匹配的组合 SHALL 返回稳定的不可用错误，不得猜测或回退。

#### Scenario: Resolve an adapter for a protocol

- **WHEN** 模型配置包含已注册 Adapter ID 和其支持的 Protocol ID
- **THEN** 运行时使用该 Adapter 构造模型端口
- **AND** Protocol ID 只描述线协议，不被当作 Provider 或 Adapter 名称

#### Scenario: Reject an unavailable adapter

- **WHEN** 模型配置包含未知 Adapter、未注册 Adapter 或协议不匹配的 Adapter
- **THEN** 请求以稳定的不可用错误结束
- **AND** 运行时不得尝试其它 Adapter 或协议

### Requirement: Adapter modules SHALL publish safe model presets

Adapter modules SHALL provide discoverable Preset metadata containing at least stable identity, Protocol, address, model name, model type, input/output modalities, capabilities, credential requirement, and optional context window and maximum output token limits; Presets SHALL NOT contain credential values. Official Adapters SHALL contain OpenAI, Anthropic, DeepSeek, Moonshot/Kimi, Qwen, GLM, MiniMax, Mistral, and Gemini profiles, with the official catalog fixed at 50 built-in presets. When both capacity values are present, they SHALL be positive integers and the maximum output SHALL NOT exceed the context window; official values SHALL be locally verified and SHALL NOT require a remote token-counting call.

#### Scenario: List the complete official model catalog

- **WHEN** Runtime registers the official Adapter Registry
- **THEN** callers can discover 9 official Provider Adapters and exactly 50 built-in model Presets
- **AND** every Preset exposes address, model, protocol, type, modalities, capabilities, credentialRequired, and any verified context limits
- **AND** no Preset exposes API Keys, Authorization header values, or secret content

#### Scenario: List the first official adapter batch

- **WHEN** Runtime registers the official Adapter Registry
- **THEN** callers can discover the first-batch official Provider Adapters through the existing Integration subpath
- **AND** each Preset exposes protocol-neutral model metadata and optional context limits
- **AND** no Preset exposes API Keys, Authorization header values, or secret content

#### Scenario: List an official preset

- **WHEN** Runtime registers an official Adapter and reads one Preset
- **THEN** callers can see its address, model, protocol, type, modalities, capabilities, credential requirement, and optional context limits
- **AND** the result contains no API Key, authorization header, or secret content

#### Scenario: Override a preset for one configuration

- **WHEN** a user overrides a Preset's model name or address
- **THEN** only that user configuration changes
- **AND** the original Preset, its context metadata, and other user configurations remain unchanged

#### Scenario: Reject an invalid preset capacity

- **WHEN** an adapter registers a preset with a non-positive, non-integer, non-finite, or over-window capacity value
- **THEN** the adapter registry rejects the preset with `invalid_preset`
- **AND** the preset is not discoverable or executable

#### Scenario: Keep an undocumented output limit absent

- **WHEN** official documentation exposes a context window but no maximum output
- **THEN** the preset keeps `maxOutputTokens` absent
- **AND** runtime output budgeting uses the local remaining-context rule

### Requirement: Runtime SHALL accept user-defined adapters

Runtime SHALL 接受调用方注册的自定义 Adapter；自定义 Adapter 与官方 Adapter 使用相同的标准端口，并可以复用已存在的 Protocol。

#### Scenario: Register a custom adapter

- **WHEN** 调用方注册一个声明 Protocol 的自定义 Adapter 和 Preset
- **THEN** Runtime 可以按其 Adapter ID 解析并执行该 Adapter
- **AND** Core 与公共模型契约不需要导入 Provider SDK 类型

### Requirement: Credential-required presets SHALL remain inactive without a key

需要凭证的 Preset 在没有有效 credential 引用前 SHALL 保持未配置状态；凭证只通过安全凭证端口提供，不能写入 Preset 或公开模型目录。

#### Scenario: Select a preset without a credential

- **WHEN** 用户选择要求 API Key 的 Preset 但尚未添加 Key
- **THEN** 配置状态为未配置并返回稳定的凭证缺失错误
- **AND** Runtime 不得发起上游请求

#### Scenario: Execute a credentialed preset

- **WHEN** 用户为 Preset 绑定有效 credential 引用
- **THEN** Adapter 可以在请求边界读取该凭证并完成调用
- **AND** 凭证值不得进入响应、事件、日志或持久化配置

### Requirement: Official adapters SHALL be consumable through integration subpaths

官方 Adapter、Protocol 实现和 Preset SHALL 通过现有 `@nexum/integrations` 包的稳定 subpath 暴露；不得要求新增独立 npm 包，根入口可以提供兼容导出。

#### Scenario: Import the official adapter registry

- **WHEN** Application 从 model-adapters subpath 加载官方注册表
- **THEN** 它可以注册官方 Adapter 并读取官方 Preset
- **AND** 其它 Integration 模块不会成为模型适配器的必要导入依赖

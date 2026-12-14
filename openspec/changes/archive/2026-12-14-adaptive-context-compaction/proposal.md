# Proposal

## Why

当前上下文压缩默认固定在 3000 token，无法反映不同模型窗口大小，窗口较大的模型会过早压缩，窗口较小的模型又缺少明确的安全余量。需要把压缩准入定义成协议中立、可由适配器提供模型窗口元数据、且不依赖远程 token 接口的标准行为。

同时，压缩策略目前缺少一份独立的多语言说明，调用方无法清楚理解阈值、保留输出空间、未知窗口回退和事件顺序。

## What Changes

- 为模型端口和安全 Preset 增加可选上下文窗口及最大输出元数据。
- 新增 Core 的上下文压缩策略计算：按有效窗口的固定比例触发，保留输出空间，并保留显式 `compactionThreshold` 覆盖。
- 对未知或非法窗口使用 3000 token 的安全回退；计算过程保持本地同步，不调用任何官网 token 计算接口。
- 保持现有压缩事件、失败可恢复和 ChatSurface 状态反馈语义不变。
- 新增独立的上下文压缩多语言文档，至少覆盖简体中文、繁體中文、English、日本語、한국어、Español 和 Português（Brasil）。
- 为动态阈值、显式覆盖、未知窗口回退和输出空间保留增加测试。

## Capabilities

### New Capabilities

- `context-compaction-policy`: 根据模型窗口元数据和本地 token 估算结果决定压缩时机，并提供安全回退与可解释策略。

### Modified Capabilities

- `model-adapter-registry`: Preset 和模型端口需要发布可选的上下文窗口元数据。
- `provider-model-catalog`: Catalog 需要安全暴露上下文窗口和最大输出元数据，供策略计算和诊断使用。
- `model-protocol-adapters`: 协议中立的模型端口需要传递上下文容量策略所需的安全元数据。

## Impact

主要影响 `packages/nexum-core` 的模型端口和 Coding Loop、`packages/nexum-integrations` 的适配器/Provider Preset、对应测试，以及 `docs/capabilities` 下的上下文压缩多语言文档。不会新增网络请求，不改变 Provider SDK 依赖方向；新增字段均为可选，旧适配器继续使用 3000 token 回退。

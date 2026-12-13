# Proposal

## Why

当前官方模型目录只有 4 个 Provider 和 8 个模型 preset，无法覆盖主流的中文模型、国际模型和多模态模型。需要在现有协议中立的 Adapter Registry 上一次性补齐第一批官方 Provider，使用户继续只填写自己的 credential 即可选择更多模型。

## What Changes

- 在现有 OpenAI、Anthropic、DeepSeek、Moonshot/Kimi 之外，新增 Qwen、GLM、MiniMax、Mistral、Gemini 五个官方 Provider adapter。
- 新增约 20 个官方模型 preset，包含稳定模型、推理/代码模型和多模态模型；每个 preset 提供地址、模型 ID、协议、模型类型、模态和能力元数据。
- 对能够复用 Chat Completions 线协议的 Provider 复用现有协议实现，不引入供应商 SDK 或独立 npm 包。
- 扩展官方 Provider Catalog 与 Registry 测试，验证模型列表、类型、模态、能力和 credential 边界。
- 更新中英文模型适配器文档和 Provider/model 矩阵。

## Capabilities

### New Capabilities

### Modified Capabilities

- `model-adapter-registry`: 官方 Adapter Registry SHALL 暴露第一批新增 Provider 与 preset，同时保持显式 Adapter/Protocol 解析和用户自定义 Adapter 能力。
- `provider-model-catalog`: Provider Catalog SHALL 为新增 Provider/model 提供安全、协议中立的模型元数据。

## Impact

- 影响 `packages/nexum-integrations` 的官方 profile、Registry 和 Catalog 测试。
- 影响 `docs/` 中英文模型适配器文档。
- 影响现有 `nexum-ai/integrations/model-adapters/*` 发布入口的内置内容，但不新增 npm 包或运行时依赖。
- 不改变 Core 抽象、协议事件、凭据边界和自定义 Adapter 接口。

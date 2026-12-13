# Proposal

## Why

当前官方模型目录只有 27 个 preset，无法覆盖截图所示的更多 GPT 系列，
也没有足够的 GLM、Claude、Kimi、Qwen 和 Mistral 选择。需要在现有协议中立
的 Adapter Registry 上扩充到 50 个可发现模型，同时让各语言 README 与能力
文档保持一致。

## What Changes

- 在现有官方 Provider profile 中新增 23 个模型 preset，使总数达到 50 个。
- 重点补充 OpenAI、Anthropic、Moonshot/Kimi、Qwen、GLM 和 Mistral；DeepSeek
  保持官方 API 当前公开的两个稳定模型，不添加仅用于兼容路由的别名。
- 保持现有 Responses、Messages 和 Chat Completions 协议，不引入新的 Provider SDK、
  npm 包或 Core 抽象。
- 扩展 Registry、Catalog 和发布入口测试，固定 50 个 preset 及其安全元数据。
- 更新中英文模型适配器文档、根 README 的全部语言版本，以及 Integrations README
  的全部语言版本。

## Capabilities

### New Capabilities

### Modified Capabilities

- `model-adapter-registry`: 官方 Adapter Registry SHALL 暴露 50 个内置模型 preset。
- `provider-model-catalog`: Provider Catalog SHALL 展示 50 个安全、协议中立的模型条目。

## Impact

- 影响 `packages/nexum-integrations` 的官方 profile、Registry 和 Catalog 测试。
- 影响 `docs/`、根 README 和 `packages/nexum-integrations/README*` 的多语言文档。
- 不改变 Core 模型抽象、协议事件、凭据边界、自定义 Adapter 接口或包结构。

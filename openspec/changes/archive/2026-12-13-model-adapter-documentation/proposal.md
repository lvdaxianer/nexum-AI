# Proposal

## Why

Nexum 已经具备协议中立的 Model Adapter、官方 Provider profile、内置模型 preset 和自定义 Adapter Registry，但使用者目前只能从 Integrations 模块文档的零散章节了解这些能力。需要一份独立的能力文档，把支持范围、配置方法和扩展边界集中说明。

## What Changes

- 新增中英文模型适配器能力文档。
- 说明 Protocol、Adapter、Preset、Model Config 和 Runtime 的职责边界。
- 列出 OpenAI、Anthropic/Claude、DeepSeek、Moonshot/Kimi 的官方适配器和模型 preset。
- 增加内置 preset、用户自定义模型和自定义代码适配器的使用示例。
- 在文档中心、能力索引和 Integrations 页面增加入口链接。

## Capabilities

### New Capabilities

<!-- 纯文档变更，不新增系统行为。 -->

### Modified Capabilities

<!-- 无行为契约变化。 -->

## Impact

- 新增 `docs/` 中英文能力文档、设计记录和文档入口。
- 为已有适配器实现补充 `nexum-ai/integrations/model-adapters/*` 发布 subpath，保持单包 subpath 方案。
- 更新发布构建的源码注释清理和仓库外 consumer 导入验证。
- 不新增依赖或独立 npm 包；不改变 Runtime、Protocol、Server、Client 或 Adapter 的运行时行为。

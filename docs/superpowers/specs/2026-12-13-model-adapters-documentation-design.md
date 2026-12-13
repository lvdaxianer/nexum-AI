# 模型适配器文档设计

## 目标

为 Nexum 增加一份独立的模型适配器使用文档，让使用者不需要阅读源码就能理解：

- Protocol、Adapter、Preset、Model Config 之间的边界；
- 官方适配器与内置模型 preset；
- 如何使用内置 preset 和 credentialRef；
- 如何配置任意兼容协议的自定义模型；
- 何时需要实现并注册自定义代码适配器。

## 文档位置

新增能力文档：

- `docs/capabilities/model-adapters.md`
- `docs/zh-CN/capabilities/model-adapters.md`

两份文档保持章节结构和示例语义一致，中文页面作为默认中文入口。

## 内容结构

1. 快速理解：协议、适配器、preset、模型配置和 Runtime 的关系。
2. 内置适配器矩阵：OpenAI Responses、Anthropic Messages、DeepSeek Responses、Moonshot/Kimi Chat Completions。
3. 内置模型表：模型 ID、preset ID、模型类型、输入/输出模态和主要能力。
4. 使用内置 preset：展示 `credentialRef` 配置和 Runtime 组合。
5. 配置自定义模型：展示地址、模型名、协议、类型、模态、能力和凭据引用。
6. 实现自定义代码适配器：展示 Core Adapter contract、Protocol registry 和注入边界。
7. 安全与故障排查：凭据边界、未配置凭据、协议不兼容和错误分类。

## 约束

- 不新增 npm 包，发布包通过 `nexum-ai/integrations/model-adapters/*` 暴露 subpath。
- 文档中的模型清单以 `provider-profiles.ts` 当前实现为准。
- 不把 API Key、credential 原文或上游响应写入示例输出。
- 明确区分“配置自定义模型”和“实现自定义代码适配器”。
- 文档索引、Integrations 模块文档和中英文入口互相可达。

## 验证

- `bun run verify:docs`
- OpenSpec strict validation
- 检查中英文页面章节和代码示例对齐。

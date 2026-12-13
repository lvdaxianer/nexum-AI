# Design

## Context

现有 Integration 层已经通过 `NexumModelProviderProfile` 描述 Provider 的地址、鉴权头、协议和 preset，并通过显式 Adapter Registry 复用 Chat Completions、Messages 和 Responses 实现。第一批新增 Provider 的公开接口均可使用 Chat Completions 兼容入口；Gemini 使用其 OpenAI compatibility endpoint，而不是把 Gemini 原生 GenerateContent 线格式伪装成已有 Responses 协议。

## Goals / Non-Goals

**Goals:**

- 一次性增加 Qwen、GLM、MiniMax、Mistral、Gemini 五个官方 Adapter。
- 内置约 20 个模型 preset，并为每个 preset 声明稳定 ID、模型 ID、地址、协议、类型、模态、能力和 credentialRequired。
- 让官方 Catalog、Registry、文档和发布包保持同一份 profile 数据来源。
- 通过真实请求边界测试验证 credentialRef 仍只在请求时解析。

**Non-Goals:**

- 不新增音频、图片生成、Embedding 或 Rerank 协议；这些能力留给后续独立模型端口契约。
- 不新增 Provider SDK、第三方运行时依赖或独立 npm 包。
- 不把用户自定义模型或自定义 Adapter 写入官方 preset 列表。

## Decisions

### 复用 Chat Completions 协议

五个 Provider 的第一批 preset 统一使用 `chat-completions`。这保持了 Core/Protocol/Integration 的依赖方向，也避免为兼容网关重复实现消息、工具、流和错误归一化逻辑。Provider-specific 差异只保留在 base URL、credential header/prefix 和安全 preset 元数据中。

### 以 profile 作为唯一模型清单来源

新增模型只写入 `provider-profiles.ts` 的 profile/preset 集合，Registry 和 Catalog 继续从 profile 派生。测试检查 Provider ID、preset ID、协议和关键元数据，文档以同一份清单为准。

### 明确区分稳定与预览模型

第一批只收录当前官方文档可确认、适合 Chat/Agent 的模型 ID。预览或 alias 模型在 displayName 和文档中明确标注，不能替换稳定 preset，也不能让用户配置被静默迁移。

## Risks / Trade-offs

- [模型 ID 变化] Provider 会下线或重命名模型 → 通过独立 preset ID 保持配置稳定，后续增加状态/弃用元数据，不修改既有用户配置。
- [兼容协议差异] OpenAI-compatible 入口并不保证支持所有高级参数 → 只声明已验证的文本、工具、流和视觉能力，未验证的能力不写入 preset。
- [模型目录变大] CLI/UI 选择器展示更多条目 → 使用 provider、类型、模态和能力字段过滤，不在 Core 增加 Provider SDK 类型。

## Migration Plan

1. 先增加 profile 和测试，确认新增 Registry 条目与元数据。
2. 更新文档、发布入口和发布包 consumer 验证。
3. 合并后用户只需填写对应 Provider 的 credentialRef；已有 4 个 Provider 配置保持兼容。

## Open Questions

无。音频、图片生成、Embedding 和 Rerank 已明确留给后续独立协议设计。

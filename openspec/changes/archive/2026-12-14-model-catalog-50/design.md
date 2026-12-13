# Design

## Context

Integration 层已经用 `NexumModelProviderProfile` 统一描述 Provider 地址、协议、
鉴权方式和模型 preset。Registry 和官方 Catalog 都从 profile 派生，因此扩充
模型只需要修改 profile 数据与验证，不需要把 Provider SDK 类型带入 Core。

## Goals / Non-Goals

**Goals:**

- 将官方内置模型总数从 27 个扩充到 50 个。
- 覆盖截图中的 OpenAI GPT 系列，并增加 GLM、Claude、Kimi、Qwen、Mistral 模型。
- 为每个 preset 声明稳定 ID、实际模型 ID、默认地址、协议、模型类型、输入输出模态、
  能力和 credentialRequired。
- 同步全部语言版本的根 README、Integrations README 和模型适配器文档。

**Non-Goals:**

- 不新增音频、图片生成、视频、Embedding 或 Rerank 协议。
- 不新增 Provider SDK、运行时依赖或独立 npm 包。
- 不把 DeepSeek 已退役或仅作路由兼容的别名伪装成独立模型。
- 不改变自定义模型和自定义 Adapter 的注册方式。

## Decisions

### 复用既有协议

新增模型继续复用官方 profile 已注册的 Responses、Messages 或 Chat Completions
协议。Provider-specific 差异只保留在地址、模型 ID 和安全能力元数据中。

### 以 profile 作为唯一模型来源

模型只写入 `provider-profiles.ts` 的官方 profile/preset 集合。Registry、Catalog、
测试和文档都以这份清单为事实来源，避免出现不同语言 README 的模型数量漂移。

### 50 个模型的分布

最终数量固定为：OpenAI 9、Anthropic 6、DeepSeek 2、Moonshot/Kimi 4、Qwen 6、
GLM 7、MiniMax 4、Mistral 7、Gemini 5。

## Risks / Trade-offs

- Provider 模型会发生下线或改名 → 使用稳定的 Nexum preset ID，保留实际模型 ID，
  不静默迁移已有用户配置。
- 同一 Provider 的模型能力不同 → 每个 preset 单独声明类型、模态和能力，不用 Provider
  级默认值覆盖模型差异。
- 多语言 README 容易漏改 → 增加文档校验和全量语言文件搜索，检查 50 个模型及 9 个
  Provider 的表述一致。

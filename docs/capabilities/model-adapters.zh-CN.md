# 模型适配器

[English](model-adapters.md) · 简体中文 · [日本語](model-adapters.ja-JP.md) · [한국어](model-adapters.ko-KR.md) · [Español](model-adapters.es.md) · [Português (Brasil)](model-adapters.pt-BR.md) · [繁體中文](model-adapters.zh-TW.md)

Nexum 的模型集成面向协议。Provider Adapter 把供应商的鉴权和请求细节转换为
协议中立的 Core `ModelPort`；Preset 提供安全的模型默认元数据；Application
通过显式 Registry 选择适配器。你可以使用内置 preset、配置兼容协议的自定义
模型，也可以在宿主代码中实现自定义适配器。

## 四层边界

| 概念 | 职责 | 示例 |
| --- | --- | --- |
| Protocol | 把线协议转换为 Core 消息、工具调用、流、用量、取消和错误 | `responses`、`messages`、`chat-completions` |
| Adapter | 负责 Provider 专属的鉴权和请求细节 | `openai`、`anthropic`、`deepseek`、`moonshot` |
| Preset | 一个模型的安全默认配置 | `anthropic-claude-sonnet-5-5` |
| Model Config | Runtime 的模型选择、地址和凭据引用 | `baseUrl`、`model`、`credentialRef` |

公共契约定义在 Core 中。实现继续放在现有包里，通过
`nexum-ai/integrations/model-adapters/*` subpath 暴露，不新增独立的适配器 npm 包。

## 内置适配器和模型

当前官方 profile 如下：

| Provider | Adapter | Protocol | 鉴权方式 | 默认地址 | 内置模型 |
| --- | --- | --- | --- | --- | --- |
| OpenAI | `openai` | Responses | `Authorization: Bearer` | `https://api.openai.com/v1` | `gpt-6.3-astra`、`gpt-6.2-sol`、`gpt-6.2-astra`、`gpt-6.1-terra`、`gpt-6.1-sol`、`gpt-6-astra`、`gpt-6-sol`、`gpt-6-luna`、`gpt-5.6-luna` |
| Anthropic / Claude | `anthropic` | Messages | `x-api-key` 和 `anthropic-version` | `https://api.anthropic.com` | `claude-opus-5-5`、`claude-sonnet-5-5`、`claude-fable-5`、`claude-opus-5`、`claude-sonnet-5`、`claude-haiku-4-5` |
| DeepSeek | `deepseek` | Responses | `Authorization: Bearer` | `https://api.deepseek.com` | `deepseek-flash`、`deepseek-v4-pro` |
| Moonshot / Kimi | `moonshot` | Chat Completions | `Authorization: Bearer` | `https://api.moonshot.cn/v1` | `kimi-k2.6`、`kimi-k3`、`kimi-k3.1-pro`、`kimi-k3.1-pro-highspeed` |
| Qwen / DashScope | `qwen` | Chat Completions | `Authorization: Bearer` | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen4-max`、`qwen3.7-plus`、`qwen3.8-flash`、`qwen3.8-max`、`qwen3.7-max`、`qwen3.6-flash` |
| 智谱 / GLM | `glm` | Chat Completions | `Authorization: Bearer` | `https://open.bigmodel.cn/api/paas/v4` | `glm-5.4`、`glm-5.3`、`glm-5.3-flash`、`glm-5.3-flashx`、`glm-5.3-flashx-legal`、`glm-5-turbo`、`glm-4.6` |
| MiniMax | `minimax` | Chat Completions | `Authorization: Bearer` | `https://api.minimaxi.com/v1` | `MiniMax-M4`、`MiniMax-M3.1-Flash`、`MiniMax-M3`、`MiniMax-M2.5` |
| Mistral | `mistral` | Chat Completions | `Authorization: Bearer` | `https://api.mistral.ai/v1` | `mistral-large-4-0`、`mistral-small-2603`、`mistral-medium-3-5`、`magistral-small-latest`、`mistral-large-2512`、`devstral-2512`、`magistral-medium-2509` |
| Google Gemini | `gemini` | Chat Completions | `Authorization: Bearer` | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-3.8-flash`、`gemini-3.7-flash`、`gemini-3.5-flash`、`gemini-3.5-flash-lite`、`gemini-3.1-pro-preview` |

当前共提供 9 个官方 Provider profile 和 50 个内置模型 preset。具体模型 ID、
类型、模态和能力元数据以 Catalog 为准。

内置模型元数据也可以从安全 Provider Catalog 获取。每个模型都会声明
`modelType`、输入/输出模态和能力：

| 模型系列 | 模型类型 | 输入模态 | 输出模态 | 能力 |
| --- | --- | --- | --- | --- |
| GPT-6.3 Astra / GPT-6.2 Sol / GPT-6.2 Astra / GPT-6.1 Terra / GPT-6.1 Sol / GPT-6 Astra / GPT-6 Sol / GPT-6 Luna / GPT-5.6 Luna | `multimodal-generation` | text、image | text | text、reasoning、tool calling、vision、streaming |
| Claude Opus 5.5 / Sonnet 5.5 / Fable 5 / Opus 5 / Sonnet 5 / Haiku 4.5 | `multimodal-generation` | text、image | text | text、reasoning、tool calling、vision、streaming |
| DeepSeek Flash | `multimodal-generation` | text、image | text | text、reasoning、tool calling、vision、streaming |
| DeepSeek V4 Pro | `text-generation` | text | text | text、reasoning、tool calling、streaming |
| Kimi K2.6 / Kimi K3 / K3.1 Pro / K3.1 Pro HighSpeed | `multimodal-generation` | text、image | text | text、reasoning、tool calling、vision、streaming |
| Qwen 4 Max / 3.7 Plus / 3.8 Flash / 3.8 Max / 3.6 Flash | `multimodal-generation` | text、image | text | text、reasoning、tool calling、vision、streaming |
| Qwen 3.7 Max | `text-generation` | text | text | text、reasoning、tool calling、streaming |
| GLM 5.4 / 5.3 Flash / 5.3 FlashX / 5.3 FlashX Legal / 4.6 | `multimodal-generation` | text、image | text | text、reasoning、tool calling、vision、streaming |
| GLM 5.3 / 5 Turbo | `text-generation` | text | text | text、reasoning、tool calling、streaming |
| MiniMax M4 / M3.1 Flash / M3 / M2.5 | `text-generation` | text | text | text、reasoning、tool calling、streaming |
| Mistral Large 4 / Small 4 | `multimodal-generation` | text、image | text | text、reasoning、tool calling、vision、streaming |
| Mistral Medium 3.5 / Magistral Small / Large 3 / Devstral 2 / Magistral Medium | `text-generation` | text | text | text、reasoning、tool calling、streaming |
| Gemini 3.8 Flash / 3.7 Flash / 3.5 Flash / 3.5 Flash-Lite / 3.1 Pro | `multimodal-generation` | text、image | text | text、reasoning、tool calling、vision、streaming |

实现模型选择器时，应以 Catalog 作为 Runtime 的事实来源。内置条目标记为
`presetSource: "built-in"`；同一 adapter/preset 的本地配置会额外显示为
`"overridden"`；完全自定义的配置标记为 `"user-defined"`。

## 容量与 token 参数

适配器元数据将模型容量和协议请求参数分开：

| 参数 | 层级 | 含义 | 默认值/可用性 |
| --- | --- | --- | --- |
| `contextWindow` | 模型 preset | 模型可见的总上下文容量，包括输入和预留输出 | 公共 preset 可选；自定义模型配置必填 |
| `maxOutputTokens` | 模型 preset | 单次模型请求已核实的最大输出容量 | 可选；Provider 未核实该值时保持缺失 |
| `maxTokens` | Messages 协议 profile | Anthropic 风格 Messages 序列化器使用的请求输出上限 | 默认 `8,192` |
| `max_tokens` | 上游线协议字段 | 由 `maxTokens` 填充的 Messages 请求字段 | 只适用于 Messages 协议 |

`maxTokens` 与 `maxOutputTokens` 不是同一个参数。前者是协议请求设置；后者是模型元数据，Runtime 会将它与剩余上下文和 Nexum 全局输出上限共同计算。上下文压缩优先使用已核实的 `maxOutputTokens`；没有已核实输出上限时，按 `contextWindow` 的安全比例预留。未知容量保持缺失，不通过猜测补齐。

官方 preset 当前的容量元数据如下。每项格式为
`model: contextWindow / maxOutputTokens`，`—` 表示未提供已核实的最大输出值：

| Provider | 容量元数据 |
| --- | --- |
| OpenAI | `gpt-6.3-astra`: 1,050,000 / 128,000；`gpt-6.2-sol`: 1,050,000 / 128,000；`gpt-6.2-astra`: 1,050,000 / 128,000；`gpt-6.1-terra`: 1,050,000 / 128,000；`gpt-6.1-sol`: 1,050,000 / 128,000；`gpt-6-astra`: 1,050,000 / 128,000；`gpt-6-sol`: 1,050,000 / 128,000；`gpt-6-luna`: 1,050,000 / 128,000；`gpt-5.6-luna`: 1,050,000 / 128,000 |
| Anthropic | `claude-opus-5-5`: 1,000,000 / 128,000；`claude-sonnet-5-5`: 1,000,000 / 128,000；`claude-fable-5`: 1,000,000 / 128,000；`claude-opus-5`: 1,000,000 / 128,000；`claude-sonnet-5`: 1,000,000 / 128,000；`claude-haiku-4-5`: 200,000 / 64,000 |
| DeepSeek | `deepseek-flash`: 1,048,576 / 393,216；`deepseek-v4-pro`: 1,048,576 / 393,216 |
| Moonshot / Kimi | `kimi-k2.6`: — / —；`kimi-k3`: 1,000,000 / —；`kimi-k3.1-pro`: 1,000,000 / —；`kimi-k3.1-pro-highspeed`: 1,000,000 / — |
| Qwen / DashScope | `qwen4-max`: 1,000,000 / 262,144；`qwen3.7-plus`: 1,000,000 / 128,000；`qwen3.8-flash`: 1,000,000 / 128,000；`qwen3.8-max`: 1,000,000 / 128,000；`qwen3.7-max`: 1,000,000 / —；`qwen3.6-flash`: 1,000,000 / — |
| Zhipu / GLM | `glm-5.4`: 1,000,000 / 128,000；`glm-5.3`: 1,000,000 / 128,000；`glm-5.3-flash`: 1,000,000 / 128,000；`glm-5.3-flashx`: 1,000,000 / 128,000；`glm-5.3-flashx-legal`: 1,000,000 / 128,000；`glm-5-turbo`: — / —；`glm-4.6`: — / — |
| MiniMax | `MiniMax-M4`: 1,048,576 / —；`MiniMax-M3.1-Flash`: 1,000,000 / —；`MiniMax-M3`: 1,000,000 / —；`MiniMax-M2.5`: 1,000,000 / — |
| Mistral | `mistral-large-4-0`: 1,000,000 / —；`mistral-small-2603`: 256,000 / —；`mistral-medium-3-5`: 256,000 / —；`magistral-small-latest`: 128,000 / —；`mistral-large-2512`: 256,000 / —；`devstral-2512`: 256,000 / —；`magistral-medium-2509`: 128,000 / — |
| Google Gemini | `gemini-3.8-flash`: 1,048,576 / 65,536；`gemini-3.7-flash`: 1,048,576 / 65,536；`gemini-3.5-flash`: 1,048,576 / 65,536；`gemini-3.5-flash-lite`: 1,048,576 / 65,536；`gemini-3.1-pro-preview`: 1,048,576 / 65,536 |

## 导入适配器 subpath

```ts
import {
  createNexumIntegrationProtocolRegistry,
  createNexumOfficialModelAdapterRegistry,
  listNexumOfficialProviderProfiles,
} from "nexum-ai/integrations/model-adapters"

// 1. 先实例化协议注册表：chat-completions / messages / responses 三种线协议
const protocols = createNexumIntegrationProtocolRegistry()

// 2. 再实例化官方适配器注册表，把协议注册表注入进去
const adapters = createNexumOfficialModelAdapterRegistry({
  protocolRegistry: protocols,
})

console.log(adapters.list())
// ["default", "openai", "anthropic", "deepseek", "moonshot", "qwen", "glm", "minimax", "mistral", "gemini"]
```

获取预设（preset）有两种方式。直接读官方 profile：

```ts
// 每个 profile 包含 providerID、adapterID、protocol、baseUrl、
// credentialHeader（鉴权头名称，不含凭据值）和 presets 列表
const profiles = listNexumOfficialProviderProfiles()

// 按 preset ID 找到某个模型的完整默认元数据
const anthropic = profiles.find((p) => p.adapterID === "anthropic")
const preset = anthropic?.presets.find((p) => p.id === "anthropic-claude-sonnet-5-5")
// preset = { id, adapterID, protocol, baseUrl, model, modelType,
//            inputModalities, outputModalities, capabilities, credentialRequired, ... }
```

或通过 Provider Catalog 查询（见下文「Catalog 和 Server 使用」），它会把内置
preset 和当前用户配置合并成安全目录，客户端按这个目录渲染模型选择器。

也可以分别导入协议实现：

```ts
import { createChatCompletionsProtocol } from "nexum-ai/integrations/model-adapters/chat-completions"
import { createMessagesProtocol } from "nexum-ai/integrations/model-adapters/messages"
import { createResponsesProtocol } from "nexum-ai/integrations/model-adapters/responses"
```

## 使用内置 preset

Catalog 提供模型名称和元数据。Application 保存用户选择的 preset，以及凭据来源
的引用。在 UI 中，用户选择 preset 并填写 credential 引用，其他字段由选中的
Catalog 条目自动带出。

实际使用时不需要手写 `baseUrl`、`model` 等字段——它们都在 preset 里，展开后
直接传入即可：

```ts
import { createEmbeddedRuntime } from "nexum-ai/application"
import { listNexumOfficialProviderProfiles } from "nexum-ai/integrations/model-adapters"

const runtime = createEmbeddedRuntime()

// 从 Catalog 选中一个预设
const preset = listNexumOfficialProviderProfiles()
  .flatMap((profile) => profile.presets)
  .find((candidate) => candidate.id === "anthropic-claude-sonnet-5-5")

// preset 已包含 baseUrl、model、protocol、modelType、模态和能力，
// 只需补上 presetID、kind 和凭据引用
const { id: presetID, credentialRequired: _ignored, displayName: _name, ...defaults } = preset!
await runtime.modelConfig.update({
  ...defaults,
  presetID,                    // 记入配置，目录据此标记 built-in / overridden
  kind: "multimodal",         // preset 不含 kind，由运行时路由用途决定
  credentialRef: "ANTHROPIC_API_KEY",
})
```

展开 `{ ...defaults }` 后等价于下面这个完整写法（每个字段的含义）：

```ts
await runtime.modelConfig.update({
  adapterID: "anthropic",              // 使用哪个 Provider 适配器
  presetID: "anthropic-claude-sonnet-5-5", // 选中的 Catalog 预设 ID
  protocol: "messages",                // 该适配器的线协议，必须已在协议注册表中
  kind: "multimodal",                  // 运行时角色："llm" 纯文本 | "multimodal" 图文
  modelType: "multimodal-generation",  // 模型类型：multimodal-generation | text-generation
  inputModalities: ["text", "image"],  // 接受的输入模态
  outputModalities: ["text"],          // 产生的输出模态
  capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"], // 声明的能力
  baseUrl: "https://api.anthropic.com", // 上游 API 地址
  model: "claude-sonnet-5-5",          // 发给上游的模型名
  credentialRef: "ANTHROPIC_API_KEY",  // 环境变量名，请求边界才解析，不落盘到目录
})
```

注册额外的命名模型（不影响默认模型）：

```ts
// 用 upsert 添加/覆盖一个命名模型，再用 setDefault 切换默认模型
await runtime.modelConfig.upsert({ id: "fast-cheap", ...preset, credentialRef: "..." })
await runtime.modelConfig.setDefault("fast-cheap")

const models = await runtime.modelConfig.list() // 列出所有已配置模型
```

### 哪些字段必填，哪些有默认值

`modelConfig.update` 只需要三项必填：`baseUrl`、`model`，以及 `credential` /
`credentialRef` 之一。其余字段都有默认值，省略时按 `update` 的输入 → 现有
配置 → 内置默认的顺序取值：

| 字段 | 默认值 | 对应常量（`nexum-ai/core`） |
| --- | --- | --- |
| `id` | `"default"` | `NEXUM_DEFAULT_MODEL_ID` |
| `adapterID` | `"default"` | `NEXUM_DEFAULT_MODEL_ADAPTER_ID` |
| `presetID` | `"default"` | `NEXUM_DEFAULT_MODEL_PRESET_ID` |
| `kind` | `"llm"` | `NEXUM_MODEL_KINDS[0]` |
| `modelType` | 由 `kind` 推导 | `"llm"` → `NEXUM_MODEL_TYPES[0]`，`"multimodal"` → `NEXUM_MODEL_TYPES[1]` |
| `inputModalities` | 由 `kind` 推导 | `"llm"` → `["text"]`，`"multimodal"` → `["text", "image"]` |
| `outputModalities` | `["text"]` | |
| `capabilities` | `["text", "streaming", "tool_calling"]` | 取值为 `NEXUM_MODEL_CAPABILITIES` 的子集 |
| `protocol` | `"chat-completions"` | `NEXUM_DEFAULT_MODEL_PROTOCOL` |

所以最小配置只需：

```ts
await runtime.modelConfig.update({
  baseUrl: "https://api.deepseek.com",
  model: "deepseek-flash",
  credentialRef: "DEEPSEEK_API_KEY",
})
```

这些枚举值（`kind`、`modelType`、模态、能力、`protocol`）在 Core 中定义为
string union 类型（`NexumModelKind`、`NexumModelType`、`NexumModelModality`、
`NexumModelCapability`），并导出对应的只读常量数组供 UI 遍历：
`NEXUM_MODEL_KINDS`、`NEXUM_MODEL_TYPES`、`NEXUM_MODEL_MODALITIES`、
`NEXUM_MODEL_CAPABILITIES`。默认值常量有 `NEXUM_DEFAULT_MODEL_ID`、
`NEXUM_DEFAULT_MODEL_ADAPTER_ID`、`NEXUM_DEFAULT_MODEL_PRESET_ID` 和
`NEXUM_DEFAULT_MODEL_PROTOCOL`。

以上常量全部从 `nexum-ai/core` 导入；在仓库源码中，枚举常量数组定义在
`packages/nexum-core/src/model.ts`，默认值常量定义在
`packages/nexum-core/src/model-config.ts`。传错取值会抛出 `invalid_kind`、
`invalid_model_type` 等稳定的 `NexumModelConfigError`，不会静默回退。

`credentialRef` 会在请求边界解析。缺少凭据时，在发起上游请求前返回稳定的
`not_configured` 模型错误。真实凭据不会进入 Protocol 响应、事件、历史或目录输出。

## 配置自定义兼容模型

如果网关实现了已经注册的协议，不需要新增代码适配器。只需填写地址、模型名称、
协议、类型、模态、能力和凭据引用：

```ts
import { NEXUM_MODEL_CAPABILITIES, NEXUM_MODEL_MODALITIES } from "nexum-ai/core"

// 自定义模型没有内置 preset，presetID 是自己起的标识，
// 目录中会被标记为 "user-defined"；枚举值可从 Core 常量中挑选
await runtime.modelConfig.update({
  adapterID: "default",                // 复用 default 适配器，无需新增代码
  presetID: "company-gateway-model",
  protocol: "chat-completions",        // 上游必须实现该协议
  kind: "llm",
  modelType: "text-generation",
  inputModalities: NEXUM_MODEL_MODALITIES.filter((m) => m === "text"),
  outputModalities: ["text"],
  capabilities: NEXUM_MODEL_CAPABILITIES.filter((c) => c !== "vision" && c !== "reasoning"),
  baseUrl: "https://llm-gateway.example.com/v1",
  model: "company-coder",
  credentialRef: "COMPANY_LLM_API_KEY",
})
```

根据上游线协议选择：

| Protocol | 上游形状 | 常见场景 |
| --- | --- | --- |
| `chat-completions` | OpenAI-compatible `/chat/completions` | OpenAI-compatible 网关、Kimi、Qwen、GLM、MiniMax、Mistral 和 Gemini 兼容端点 |
| `messages` | Anthropic 风格 `/v1/messages` | Claude-compatible 服务 |
| `responses` | Responses 风格 `/responses` | OpenAI Responses-compatible 服务 |

协议必须注册到 Application 的 Protocol Registry。Nexum 不会在未知或不匹配时静默
回退到另一个协议。

## 实现自定义代码适配器

兼容现有协议的服务只需要配置。如果 Provider 使用完全不同的请求或响应协议，则在
宿主应用或自己的 Integration 模块中实现 Core Adapter contract：

```ts
import type { NexumModelAdapter } from "nexum-ai/core"
import { createNexumModelAdapterRegistry } from "nexum-ai/core"

const customAdapter: NexumModelAdapter = {
  id: "company-protocol",
  protocols: ["company-protocol"],
  presets: [companyPreset],
  createModelPort(options) {
    return createCompanyModelPort(options)
  },
}

const adapterRegistry = createNexumModelAdapterRegistry({
  protocolRegistry,
  adapters: [customAdapter],
})
```

自定义适配器只负责外部边界，必须保持 Core `ModelPort` contract，把供应商错误转换为
稳定的 `NexumModelError`，转发取消信号，并保证凭据不进入公共元数据。自定义代码应
注册在宿主进程中，不应通过 HTTP 配置端点上传可执行适配器代码。

## Catalog 和 Server 使用

Application 默认使用官方 Catalog。你也可以从 Server 暴露它，再由 Client 查询：

```ts
import { createNexumOfficialProviderCatalog } from "nexum-ai/integrations/model-adapters/provider-catalog"

const providerCatalog = createNexumOfficialProviderCatalog({
  config: runtime.modelConfig,
})
```

公共 Catalog 只包含 Provider/model 身份和安全能力元数据，不包含 `credential`、
Authorization header、原始上游响应或 Provider 内部配置。

## 常见错误

| 错误 | 含义 | 处理方式 |
| --- | --- | --- |
| `not_configured` | 选中的模型没有可用凭据 | 配置 `credentialRef` 或宿主凭据来源 |
| `authentication_failed` | Provider 拒绝了凭据 | 检查 Key 和 Provider 账户 |
| `unknown_protocol` | 协议没有注册 | 注册协议或选择受支持协议 |
| `unknown_adapter` | 适配器没有注册 | 在宿主进程注册自定义适配器 |
| `protocol_mismatch` | Preset 和 Adapter 声明了不同协议 | 修正 preset 或 adapter 定义 |
| `invalid_request` | 上游拒绝规范化请求 | 检查模型能力和网关兼容性 |

另请阅读 [Model / Runtime](model-runtime.zh-CN.md)、[Integrations](integrations.zh-CN.md) 和
[Integrations 模块参考](../modules/nexum-integrations.zh-CN.md)。

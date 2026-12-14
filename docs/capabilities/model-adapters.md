# Model adapters

[English](model-adapters.md) · [简体中文](model-adapters.zh-CN.md) · [日本語](model-adapters.ja-JP.md) · [한국어](model-adapters.ko-KR.md) · [Español](model-adapters.es.md) · [Português (Brasil)](model-adapters.pt-BR.md) · [繁體中文](model-adapters.zh-TW.md)

Nexum model integration is protocol-oriented. A Provider adapter translates a
provider's authentication and wire details into a protocol-neutral Core
`ModelPort`; a preset supplies safe default model metadata; Application selects
the adapter from an explicit registry. You can use a built-in preset, configure
your own compatible model, or implement a custom adapter in your host code.

## The four boundaries

| Concept | Responsibility | Example |
| --- | --- | --- |
| Protocol | Normalizes a wire format into Core messages, tool calls, streams, usage, cancellation, and errors | `responses`, `messages`, `chat-completions` |
| Adapter | Owns provider-specific authentication and request details | `openai`, `anthropic`, `deepseek`, `moonshot` |
| Preset | Safe, credential-free defaults for one model | `anthropic-claude-sonnet-5-5` |
| Model config | Runtime selection plus user-owned endpoint and credential reference | `baseUrl`, `model`, `credentialRef` |

The public contract is defined in Core. Implementations are exposed from the
existing package through `nexum-ai/integrations/model-adapters/*`; there is no
separate adapter npm package.

## Built-in adapters and models

The current official profiles are:

| Provider | Adapter | Protocol | Authentication | Default endpoint | Built-in models |
| --- | --- | --- | --- | --- | --- |
| OpenAI | `openai` | Responses | `Authorization: Bearer` | `https://api.openai.com/v1` | `gpt-6.3-astra`, `gpt-6.2-sol`, `gpt-6.2-astra`, `gpt-6.1-terra`, `gpt-6.1-sol`, `gpt-6-astra`, `gpt-6-sol`, `gpt-6-luna`, `gpt-5.6-luna` |
| Anthropic / Claude | `anthropic` | Messages | `x-api-key` plus `anthropic-version` | `https://api.anthropic.com` | `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-fable-5`, `claude-opus-5`, `claude-sonnet-5`, `claude-haiku-4-5` |
| DeepSeek | `deepseek` | Responses | `Authorization: Bearer` | `https://api.deepseek.com` | `deepseek-flash`, `deepseek-v4-pro` |
| Moonshot / Kimi | `moonshot` | Chat Completions | `Authorization: Bearer` | `https://api.moonshot.cn/v1` | `kimi-k2.6`, `kimi-k3`, `kimi-k3.1-pro`, `kimi-k3.1-pro-highspeed` |
| Qwen / DashScope | `qwen` | Chat Completions | `Authorization: Bearer` | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen4-max`, `qwen3.7-plus`, `qwen3.8-flash`, `qwen3.8-max`, `qwen3.7-max`, `qwen3.6-flash` |
| Zhipu / GLM | `glm` | Chat Completions | `Authorization: Bearer` | `https://open.bigmodel.cn/api/paas/v4` | `glm-5.4`, `glm-5.3`, `glm-5.3-flash`, `glm-5.3-flashx`, `glm-5.3-flashx-legal`, `glm-5-turbo`, `glm-4.6` |
| MiniMax | `minimax` | Chat Completions | `Authorization: Bearer` | `https://api.minimaxi.com/v1` | `MiniMax-M4`, `MiniMax-M3.1-Flash`, `MiniMax-M3`, `MiniMax-M2.5` |
| Mistral | `mistral` | Chat Completions | `Authorization: Bearer` | `https://api.mistral.ai/v1` | `mistral-large-4-0`, `mistral-small-2603`, `mistral-medium-3-5`, `magistral-small-latest`, `mistral-large-2512`, `devstral-2512`, `magistral-medium-2509` |
| Google Gemini | `gemini` | Chat Completions | `Authorization: Bearer` | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-3.8-flash`, `gemini-3.7-flash`, `gemini-3.5-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-pro-preview` |

This catalog provides 9 official Provider profiles and 50 built-in model
presets. The catalog is the source of truth for the exact model ID and
capability metadata.

The built-in model metadata is also available through the safe Provider
Catalog. Each model declares its `modelType`, input/output modalities, and
capabilities:

| Model family | Model type | Input modalities | Output modalities | Capabilities |
| --- | --- | --- | --- | --- |
| GPT-6.3 Astra / GPT-6.2 Sol / GPT-6.2 Astra / GPT-6.1 Terra / GPT-6.1 Sol / GPT-6 Astra / GPT-6 Sol / GPT-6 Luna / GPT-5.6 Luna | `multimodal-generation` | text, image | text | text, reasoning, tool calling, vision, streaming |
| Claude Opus 5.5 / Sonnet 5.5 / Fable 5 / Opus 5 / Sonnet 5 / Haiku 4.5 | `multimodal-generation` | text, image | text | text, reasoning, tool calling, vision, streaming |
| DeepSeek Flash | `multimodal-generation` | text, image | text | text, reasoning, tool calling, vision, streaming |
| DeepSeek V4 Pro | `text-generation` | text | text | text, reasoning, tool calling, streaming |
| Kimi K2.6 / Kimi K3 / K3.1 Pro / K3.1 Pro HighSpeed | `multimodal-generation` | text, image | text | text, reasoning, tool calling, vision, streaming |
| Qwen 4 Max / 3.7 Plus / 3.8 Flash / 3.8 Max / 3.6 Flash | `multimodal-generation` | text, image | text | text, reasoning, tool calling, vision, streaming |
| Qwen 3.7 Max | `text-generation` | text | text | text, reasoning, tool calling, streaming |
| GLM 5.4 / 5.3 Flash / 5.3 FlashX / 5.3 FlashX Legal / 4.6 | `multimodal-generation` | text, image | text | text, reasoning, tool calling, vision, streaming |
| GLM 5.3 / 5 Turbo | `text-generation` | text | text | text, reasoning, tool calling, streaming |
| MiniMax M4 / M3.1 Flash / M3 / M2.5 | `text-generation` | text | text | text, reasoning, tool calling, streaming |
| Mistral Large 4 / Small 4 | `multimodal-generation` | text, image | text | text, reasoning, tool calling, vision, streaming |
| Mistral Medium 3.5 / Magistral Small / Large 3 / Devstral 2 / Magistral Medium | `text-generation` | text | text | text, reasoning, tool calling, streaming |
| Gemini 3.8 Flash / 3.7 Flash / 3.5 Flash / 3.5 Flash-Lite / 3.1 Pro | `multimodal-generation` | text, image | text | text, reasoning, tool calling, vision, streaming |

Use the catalog as the runtime source of truth when building a model picker.
Built-in entries are marked `presetSource: "built-in"`. A local configuration
that uses the same adapter and preset is shown separately as
`"overridden"`; an unrelated custom configuration is `"user-defined"`.

## Capacity and token parameters

Adapter metadata separates model capacity from protocol request settings:

| Parameter | Layer | Meaning | Default / availability |
| --- | --- | --- | --- |
| `contextWindow` | Model preset | Total model-visible context capacity, including input and reserved output | Optional for public presets; required for custom model configuration |
| `maxOutputTokens` | Model preset | Verified maximum output capacity for one model request | Optional; absent when the provider value is not verified |
| `maxTokens` | Messages protocol profile | Request output cap used by the Anthropic-style Messages serializer | `8,192` by default |
| `max_tokens` | Upstream wire field | Messages request field populated from `maxTokens` | Only applies to the Messages protocol |

`maxTokens` and `maxOutputTokens` are not interchangeable. The former is a
protocol request setting; the latter is model metadata used with remaining
context and Nexum's global output limit. Context compaction reserves the
verified `maxOutputTokens`, or a safe fraction of `contextWindow` when no
verified output limit exists. Unknown values remain absent rather than being
guessed.

The official preset capacity metadata uses `model: contextWindow /
maxOutputTokens`; `—` means no verified maximum output is published:

| Provider | Capacity metadata |
| --- | --- |
| OpenAI | `gpt-6.3-astra`: 1,050,000 / 128,000; `gpt-6.2-sol`: 1,050,000 / 128,000; `gpt-6.2-astra`: 1,050,000 / 128,000; `gpt-6.1-terra`: 1,050,000 / 128,000; `gpt-6.1-sol`: 1,050,000 / 128,000; `gpt-6-astra`: 1,050,000 / 128,000; `gpt-6-sol`: 1,050,000 / 128,000; `gpt-6-luna`: 1,050,000 / 128,000; `gpt-5.6-luna`: 1,050,000 / 128,000 |
| Anthropic | `claude-opus-5-5`: 1,000,000 / 128,000; `claude-sonnet-5-5`: 1,000,000 / 128,000; `claude-fable-5`: 1,000,000 / 128,000; `claude-opus-5`: 1,000,000 / 128,000; `claude-sonnet-5`: 1,000,000 / 128,000; `claude-haiku-4-5`: 200,000 / 64,000 |
| DeepSeek | `deepseek-flash`: 1,048,576 / 393,216; `deepseek-v4-pro`: 1,048,576 / 393,216 |
| Moonshot / Kimi | `kimi-k2.6`: — / —; `kimi-k3`: 1,000,000 / —; `kimi-k3.1-pro`: 1,000,000 / —; `kimi-k3.1-pro-highspeed`: 1,000,000 / — |
| Qwen / DashScope | `qwen4-max`: 1,000,000 / 262,144; `qwen3.7-plus`: 1,000,000 / 128,000; `qwen3.8-flash`: 1,000,000 / 128,000; `qwen3.8-max`: 1,000,000 / 128,000; `qwen3.7-max`: 1,000,000 / —; `qwen3.6-flash`: 1,000,000 / — |
| Zhipu / GLM | `glm-5.4`: 1,000,000 / 128,000; `glm-5.3`: 1,000,000 / 128,000; `glm-5.3-flash`: 1,000,000 / 128,000; `glm-5.3-flashx`: 1,000,000 / 128,000; `glm-5.3-flashx-legal`: 1,000,000 / 128,000; `glm-5-turbo`: — / —; `glm-4.6`: — / — |
| MiniMax | `MiniMax-M4`: 1,048,576 / —; `MiniMax-M3.1-Flash`: 1,000,000 / —; `MiniMax-M3`: 1,000,000 / —; `MiniMax-M2.5`: 1,000,000 / — |
| Mistral | `mistral-large-4-0`: 1,000,000 / —; `mistral-small-2603`: 256,000 / —; `mistral-medium-3-5`: 256,000 / —; `magistral-small-latest`: 128,000 / —; `mistral-large-2512`: 256,000 / —; `devstral-2512`: 256,000 / —; `magistral-medium-2509`: 128,000 / — |
| Google Gemini | `gemini-3.8-flash`: 1,048,576 / 65,536; `gemini-3.7-flash`: 1,048,576 / 65,536; `gemini-3.5-flash`: 1,048,576 / 65,536; `gemini-3.5-flash-lite`: 1,048,576 / 65,536; `gemini-3.1-pro-preview`: 1,048,576 / 65,536 |

## Import the adapter subpath

```ts
import {
  createNexumIntegrationProtocolRegistry,
  createNexumOfficialModelAdapterRegistry,
  listNexumOfficialProviderProfiles,
} from "nexum-ai/integrations/model-adapters"

const protocols = createNexumIntegrationProtocolRegistry()
const adapters = createNexumOfficialModelAdapterRegistry({
  protocolRegistry: protocols,
})

console.log(adapters.list())
// ["default", "openai", "anthropic", "deepseek", "moonshot", "qwen", "glm", "minimax", "mistral", "gemini"]
console.log(listNexumOfficialProviderProfiles())
```

The individual protocol implementations are also available as subpaths:

```ts
import { createChatCompletionsProtocol } from "nexum-ai/integrations/model-adapters/chat-completions"
import { createMessagesProtocol } from "nexum-ai/integrations/model-adapters/messages"
import { createResponsesProtocol } from "nexum-ai/integrations/model-adapters/responses"
```

## Use a built-in preset

The catalog supplies the model name and metadata. The application stores the
selected preset together with a reference to the credential source. In a UI,
the user selects a preset and enters only the credential reference; the
remaining fields come from the selected catalog entry.

```ts
import { createEmbeddedRuntime } from "nexum-ai/application"

const runtime = createEmbeddedRuntime()

await runtime.modelConfig.update({
  adapterID: "anthropic",
  presetID: "anthropic-claude-sonnet-5-5",
  protocol: "messages",
  kind: "multimodal",
  modelType: "multimodal-generation",
  inputModalities: ["text", "image"],
  outputModalities: ["text"],
  capabilities: ["text", "reasoning", "tool_calling", "vision", "streaming"],
  baseUrl: "https://api.anthropic.com",
  model: "claude-sonnet-5-5",
  credentialRef: "ANTHROPIC_API_KEY",
})
```

`credentialRef` is resolved at the request boundary. A missing credential
returns the stable `not_configured` model error before any upstream request is
made. The credential value does not enter Protocol responses, events, history,
or catalog output.

## Configure a custom compatible model

If a gateway speaks one of the registered protocols, no new code adapter is
needed. Supply its endpoint, model name, protocol, type, modalities,
capabilities, and credential reference:

```ts
await runtime.modelConfig.update({
  adapterID: "default",
  presetID: "company-gateway-model",
  protocol: "chat-completions",
  kind: "llm",
  modelType: "text-generation",
  inputModalities: ["text"],
  outputModalities: ["text"],
  capabilities: ["text", "tool_calling", "streaming"],
  baseUrl: "https://llm-gateway.example.com/v1",
  model: "company-coder",
  credentialRef: "COMPANY_LLM_API_KEY",
})
```

Choose the protocol based on the upstream wire contract:

| Protocol | Expected upstream shape | Typical use |
| --- | --- | --- |
| `chat-completions` | OpenAI-compatible `/chat/completions` | OpenAI-compatible gateways, Kimi, Qwen, GLM, MiniMax, Mistral, and Gemini's compatibility endpoint |
| `messages` | Anthropic-style `/v1/messages` | Claude-compatible services |
| `responses` | Responses-style `/responses` | OpenAI Responses-compatible services |

The protocol must be registered in the application's protocol registry. Nexum
does not silently fall back to another protocol when the configured protocol is
unknown or mismatched.

## Implement a custom code adapter

Configuration is enough for a compatible endpoint. For a provider with a
different request or response contract, implement the Core adapter contract in
your host application or integration module:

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

The custom adapter owns only the external boundary. It must preserve the Core
`ModelPort` contract, normalize provider errors to stable `NexumModelError`
codes, forward cancellation, and keep credentials out of public metadata.
Register custom code in the host process; do not upload executable adapter code
through an HTTP configuration endpoint.

## Catalog and server usage

Application uses the official catalog by default. You can expose it through the
Server and query it from the Client:

```ts
import { createNexumOfficialProviderCatalog } from "nexum-ai/integrations/model-adapters/provider-catalog"

const providerCatalog = createNexumOfficialProviderCatalog({
  config: runtime.modelConfig,
})
```

The public catalog contains provider/model identity and safe capability metadata.
It does not contain `credential`, authorization headers, raw upstream response
bodies, or provider-internal configuration.

## Common errors

| Error | Meaning | Action |
| --- | --- | --- |
| `not_configured` | No credential is available for the selected model | Configure `credentialRef` or the host credential source |
| `authentication_failed` | The provider rejected the credential | Check the key and provider account |
| `unknown_protocol` | The configured protocol is not registered | Register the protocol or select a supported one |
| `unknown_adapter` | The configured adapter is not registered | Register the custom adapter in the host process |
| `protocol_mismatch` | The preset and adapter declare different protocols | Correct the preset or adapter definition |
| `invalid_request` | The upstream rejected the normalized request | Check model capabilities and gateway compatibility |

See [Model / Runtime](model-runtime.md), [Integrations](integrations.md), and
[the Integrations module reference](../modules/nexum-integrations.md) for the
runtime and module-level details.

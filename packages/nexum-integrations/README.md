# Nexum integrations

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum integrations is published at `nexum-ai/integrations`. It provides the integrations boundary of the Nexum Runtime.

The built-in model catalog contains 9 official adapters and 50 presets for OpenAI,
Anthropic, DeepSeek, Moonshot/Kimi, Qwen, GLM, MiniMax, Mistral, and Gemini.
All presets reuse the protocol-neutral Core contracts and require the user to provide
the credential; custom adapters remain supported through the same subpaths.

## Capacity parameters

Model presets expose `contextWindow` (total context capacity) and optional
`maxOutputTokens` (verified maximum output). They are model metadata, not the
same as the Messages protocol's `maxTokens`, which defaults to `8,192` and is
serialized as upstream `max_tokens`. See the [model adapter capacity reference](../../docs/capabilities/model-adapters.md).

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/integrations`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import {
  createNexumIntegrationProtocolRegistry,
  createNexumOfficialModelAdapterRegistry,
  createNexumOfficialProviderCatalog,
} from "@nexum/integrations/model-adapters"

const protocols = createNexumIntegrationProtocolRegistry()
const adapters = createNexumOfficialModelAdapterRegistry({ protocolRegistry: protocols })
const catalog = createNexumOfficialProviderCatalog({ config: modelConfig })
```

```ts
import { createOpenAICompatibleModelPort, createLocalHostAdapter } from "nexum-ai/integrations"

const model = createOpenAICompatibleModelPort({ baseUrl, apiKey, model })
const host = createLocalHostAdapter({ directory: process.cwd() })
```

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-integrations.md)
- [Runtime API](../../apis/nexum.md)

## License

MIT

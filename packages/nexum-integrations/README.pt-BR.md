# Nexum integrations — adaptadores de capacidades do ambiente
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · Português (Brasil) · [繁體中文](README.zh-TW.md)
Este README descreve adaptadores de capacidades do ambiente do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.

O catálogo de modelos integrado contém 9 adaptadores oficiais e 50 presets para
OpenAI, Anthropic, DeepSeek, Moonshot/Kimi, Qwen, GLM, MiniMax, Mistral e Gemini.
Todos reutilizam os contratos neutros de protocolo do Core e exigem que o usuário
forneça a credencial; adaptadores personalizados continuam suportados.
## Parâmetros de capacidade do modelo

Os presets do modelo expõem `contextWindow` (capacidade total de contexto) e
`maxOutputTokens` opcional (saída máxima verificada). Eles são metadados do modelo,
distintos de `maxTokens` do protocolo Messages: seu padrão é `8.192` e ele é
serializado como `max_tokens`. Consulte a [referência de capacidade dos adaptadores](../../docs/capabilities/model-adapters.pt-BR.md).

## Instalação

```bash
npm install nexum-ai
```
## Descrição

Este README descreve adaptadores de capacidades do ambiente do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.

Os exemplos de código e os nomes de protocolo/API são mantidos para cópia direta.
## Exemplo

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
## Referência completa

Para ver todas as seções, parâmetros e limites, consulte [README.md](README.md).


Links relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-integrations.md](../../docs/modules/nexum-integrations.md)
## License
MIT

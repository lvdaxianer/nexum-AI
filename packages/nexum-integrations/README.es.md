# Nexum integrations — adaptadores de capacidades del entorno
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · Español · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
Este README describe adaptadores de capacidades del entorno de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.

El catálogo de modelos integrado contiene 9 adaptadores oficiales y 50 presets para
OpenAI, Anthropic, DeepSeek, Moonshot/Kimi, Qwen, GLM, MiniMax, Mistral y Gemini.
Todos reutilizan los contratos neutrales de protocolo de Core y requieren que el
usuario proporcione la credencial; los adaptadores personalizados siguen soportados.
## Parámetros de capacidad del modelo

Los presets del modelo exponen `contextWindow` (capacidad total de contexto) y
`maxOutputTokens` opcional (salida máxima verificada). Son metadatos del modelo,
distintos de `maxTokens` del protocolo Messages: su valor predeterminado es
`8,192` y se serializa como `max_tokens`. Consulta la [referencia de capacidad de los adaptadores](../../docs/capabilities/model-adapters.es.md).

## Instalación

```bash
npm install nexum-ai
```
## Descripción

Este README describe adaptadores de capacidades del entorno de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.

Los ejemplos de código y los nombres de protocolo/API se mantienen para poder copiarlos directamente.
## Ejemplo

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
## Referencia completa

Para consultar todas las secciones, parámetros y límites, visita [README.md](README.md).


Enlaces relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-integrations.md](../../docs/modules/nexum-integrations.md)
## License
MIT

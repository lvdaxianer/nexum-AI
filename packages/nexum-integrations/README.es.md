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
} from "nexum-ai/integrations/model-adapters"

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
## Archivos adjuntos

Extensiones compatibles: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz y .tgz.


Nexum admite texto, configuración, código fuente, Markdown, CSV, DOC/DOCX y PDF, además de ZIP, TAR, TAR.GZ y TGZ. ChatSurface mantiene un archivo en línea solo si no supera 64 KiB y su contenido estimado no supera 8.000 tokens; las imágenes siguen siendo adjuntos multimodales en línea con límite de tamaño.

Los archivos grandes se suben a un workspace de adjuntos administrado por el Runtime y aislado por Session, separado del workspace del proyecto. La carga usa chunks binarios reanudables de unos 8 MiB, idempotencia, checksum y consulta de estado; el Prompt solo contiene la referencia, nunca un Base64 grande ni la ruta absoluta del servidor.

El modelo recupera recursos bajo demanda mediante búsqueda léxica acotada y lecturas por archivo/rango de líneas. Cada resultado incluye metadatos de origen y límites; el archivo completo no entra automáticamente en el contexto. No se admiten OCR, RAR, 7z, archivos cifrados ni extracción recursiva de archivos anidados.
## License
MIT

## Novedades de la versión 1.4.0

- `nexum-ai/integrations` exporta `createPlaywrightMcpBrowserAdapter` (`playwright-mcp`), `createChromeDevToolsBrowserAdapter` (`chrome-devtools`), `createBrowserUseMcpBrowserAdapter` (`browser-use-mcp`) y `createBrowserbaseBrowserAdapter` (`browserbase`).
- Solo el host elige el adaptador, sin cambio automático de Provider ni fallback local; los adaptadores MCP reutilizan el `McpPort`/MCP Registry existente.
- Los adaptadores de modelo (`chat-completions`, `messages`, `responses`) clasifican red, autenticación, timeout, rate limit y fallos upstream en códigos estables con diagnóstico redactado.

[Browser Runtime](../../docs/capabilities/browser.es.md)

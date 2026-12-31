# Nexum application — composición del Runtime
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · Español · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
Este README describe composición del Runtime de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.
## Instalación

```bash
npm install nexum-ai
```
## Descripción

Este README describe composición del Runtime de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.

Los ejemplos de código y los nombres de protocolo/API se mantienen para poder copiarlos directamente.
## Ejemplo

```ts
import { createEmbeddedRuntime } from "nexum-ai/application"
import type { ModelPort } from "nexum-ai/core"

declare const model: ModelPort
const runtime = createEmbeddedRuntime({ model, defaultAgentMode: "plan" })
const session = await runtime.sessionService.create({
  directory: process.cwd(),
  name: "demo",
  mode: "build",
})
await runtime.codingLoop.run({ sessionID: session.sessionID, text: "检查当前项目" })
```
## Referencia completa

Para consultar todas las secciones, parámetros y límites, visita [README.md](README.md).


## Flujo de modelos de Plugin

El servicio de modelo del Plugin ofrece `NexumPluginModelPort.stream`, un iterable asíncrono de incrementos `reasoning`, `text` y `completed`. Los Plugins que necesiten observabilidad completa deben consumir `stream`; `complete` sigue disponible como recolector para integraciones existentes. El host reenvía el reasoning real del Provider y publica los eventos `plugin.model.*` en el mismo flujo de eventos de la Session que usa el Agent principal. El Plugin no debe sustituir el reasoning del Provider por un resumen propio.

Si el Provider no devuelve incrementos reasoning, el host publica `plugin.model.reasoning.unavailable` y no inventa un proceso de pensamiento. La UI puede mostrar el razonamiento del Plugin junto al Agent principal usando el tipo `plugin.model.*` y `data.pluginID`.

Enlaces relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.es.md)
- [nexum.md](../../apis/nexum.es.md)
- [nexum-application.md](../../docs/modules/nexum-application.es.md)
- [session-tool-runtime.md](../../docs/examples/session-tool-runtime.es.md)
- [plugin-integration.md](../../docs/capabilities/plugin-integration.es.md)
- [plugins.md](../../docs/capabilities/plugins.es.md)
## Archivos adjuntos

Extensiones compatibles: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz y .tgz.


Nexum admite texto, configuración, código fuente, Markdown, CSV, DOC/DOCX y PDF, además de ZIP, TAR, TAR.GZ y TGZ. ChatSurface mantiene un archivo en línea solo si no supera 64 KiB y su contenido estimado no supera 8.000 tokens; las imágenes siguen siendo adjuntos multimodales en línea con límite de tamaño.

Los archivos grandes se suben a un workspace de adjuntos administrado por el Runtime y aislado por Session, separado del workspace del proyecto. La carga usa chunks binarios reanudables de unos 8 MiB, idempotencia, checksum y consulta de estado; el Prompt solo contiene la referencia, nunca un Base64 grande ni la ruta absoluta del servidor.

El modelo recupera recursos bajo demanda mediante búsqueda léxica acotada y lecturas por archivo/rango de líneas. Cada resultado incluye metadatos de origen y límites; el archivo completo no entra automáticamente en el contexto. No se admiten OCR, RAR, 7z, archivos cifrados ni extracción recursiva de archivos anidados.
## Herramientas y carga bajo demanda

- **Herramientas de workspace por defecto**: Application registra `read`, `write`, `delete`, `list` y `search` dentro del workspace de la Session bajo Host Port y Permission Policy (`read`/`list`/`search` → permiso `read`; `write`/`delete` → `write`). El antiguo `edit` es solo un alias de compatibilidad.
- **Tools perezosas por adjuntos**: pasa `toolResolvers` a `NexumRuntimeOptions` o llama a `runtime.registerToolResolver(...)` con fábricas como `createCsvToolResolver` de `nexum-ai/function-calling/csv`. Runtime las resuelve antes de cada solicitud al modelo según metadatos de adjuntos `ready` en un catálogo aislado por Session; importar no inyecta Tools.
- **Ejecutores y nombres repetidos**: una fábrica sin `dataSource` configurado no aporta Tools. Los nombres de herramientas globales integradas del host (`attachment_search`/`attachment_read`) tienen precedencia sobre duplicados de Function Calling; los Tools de Session de Skills mantienen su precedencia. Ver [guía de Function Calling](../../packages/nexum-function-calling/README.es.md).

## License
MIT

## Novedades de la versión 1.4.0

- `browser` en `NexumRuntimeOptions` es opcional: `adapterRegistry` + `adapterSelection` elige un adaptador normalized y `passthrough` filtra por `serverID`/`scope` sobre el mismo MCP Registry. `browser_inspect_batch` requiere `browser.navigate` y `browser.observe`.
- El progreso de orquestación se publica como `orchestration.task.updated` (`{ planID, task, progress }`, `NexumOrchestrationState`) deduplicado por huella, con propagación de bloqueo por dependencias y resúmenes `activity`/`failureCode`.

[Browser Runtime](../../docs/capabilities/browser.es.md)

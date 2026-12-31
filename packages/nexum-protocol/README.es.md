# Nexum protocol — contratos versionados de datos y eventos
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · Español · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
Este README describe contratos versionados de datos y eventos de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.
## Instalación

```bash
npm install nexum-ai
```
## Descripción

Este README describe contratos versionados de datos y eventos de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.

Los ejemplos de código y los nombres de protocolo/API se mantienen para poder copiarlos directamente.
## Ejemplo

```ts
import { NEXUM_API_PREFIX, NEXUM_PROTOCOL_VERSION, type NexumEvent } from "nexum-ai/protocol"

console.log(NEXUM_PROTOCOL_VERSION, NEXUM_API_PREFIX)
function consume(event: NexumEvent) { /* 按事件类型更新 UI */ }
```
## Referencia completa

Para consultar todas las secciones, parámetros y límites, visita [README.md](README.md).


## Protocolo de razonamiento de modelos de Plugin

`nexum.plugin-model.v1` define cómo un Plugin expone el flujo real del Provider al llamar a un modelo. El host debe publicar sin modificar los deltas reasoning no vacíos como `plugin.model.reasoning`; no debe sustituirlos por un resumen propio ni inventar un proceso de razonamiento que el Provider no haya devuelto.

El ciclo es `plugin.model.started`, cero o más eventos `plugin.model.reasoning`/`plugin.model.text` y, finalmente, `plugin.model.completed` o `plugin.model.failed`. Si no llega ningún delta reasoning, el host publica `plugin.model.reasoning.unavailable` con `reason: "not_returned"`. Cada evento incluye `pluginID` e `invocationID`; `runID` y `executionID` permiten relacionarlo con el Loop padre.

Estos eventos reutilizan el flujo de eventos de la Session y el endpoint SSE existentes. El cliente puede mostrarlos junto a los eventos del Agent principal y diferenciarlos mediante `plugin.model.*` y `data.pluginID`.

Enlaces relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-protocol.md](../../docs/modules/nexum-protocol.md)
## Archivos adjuntos

Extensiones compatibles: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz y .tgz.


Nexum admite texto, configuración, código fuente, Markdown, CSV, DOC/DOCX y PDF, además de ZIP, TAR, TAR.GZ y TGZ. ChatSurface mantiene un archivo en línea solo si no supera 64 KiB y su contenido estimado no supera 8.000 tokens; las imágenes siguen siendo adjuntos multimodales en línea con límite de tamaño.

Los archivos grandes se suben a un workspace de adjuntos administrado por el Runtime y aislado por Session, separado del workspace del proyecto. La carga usa chunks binarios reanudables de unos 8 MiB, idempotencia, checksum y consulta de estado; el Prompt solo contiene la referencia, nunca un Base64 grande ni la ruta absoluta del servidor.

El modelo recupera recursos bajo demanda mediante búsqueda léxica acotada y lecturas por archivo/rango de líneas. Cada resultado incluye metadatos de origen y límites; el archivo completo no entra automáticamente en el contexto. No se admiten OCR, RAR, 7z, archivos cifrados ni extracción recursiva de archivos anidados.
## License
MIT

## Novedades de la versión 1.4.0

- `NexumProtocolError` define `code`, `type`, `message`, `retryable`, `recoverable`, `recoveryAction`, `phase`, `fingerprint`, `diagnostics` y correlación; `NexumErrorPayload` añade `error` opcional junto a `errorCode`.
- `NexumRunTerminalEventData` y `NexumRunSettledEventData` incluyen `error` y `continuationAvailable`; `session.recovery.pending` admite `goal_supervisor`.
- `orchestration.task.updated` usa `NexumOrchestrationTaskUpdatedEventData` (`planID`, `task`, `progress`) y también se exportan tipos Browser y `BrowserInspectBatch*`.

[Browser Runtime](../../docs/capabilities/browser.es.md)

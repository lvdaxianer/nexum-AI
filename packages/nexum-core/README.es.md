# Nexum core — semántica de runtime independiente de UI
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · Español · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
Este README describe semántica de runtime independiente de UI de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.
## Instalación

```bash
npm install nexum-ai
```
## Descripción

Este README describe semántica de runtime independiente de UI de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.

Los ejemplos de código y los nombres de protocolo/API se mantienen para poder copiarlos directamente.
## Ejemplo

```ts
import { createNexumCodingLoop, createNexumSessionService } from "nexum-ai/core"

const sessions = createNexumSessionService({
  store,
  executionStore,
  directoryValidator,
  defaultAgentMode: "plan",
})
const loop = createNexumCodingLoop({ model, sessions, tools, permission, context })
```
## Referencia completa

Para consultar todas las secciones, parámetros y límites, visita [README.md](README.md).


Enlaces relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-core.md](../../docs/modules/nexum-core.md)
## Archivos adjuntos

Extensiones compatibles: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz y .tgz.


Nexum admite texto, configuración, código fuente, Markdown, CSV, DOC/DOCX y PDF, además de ZIP, TAR, TAR.GZ y TGZ. ChatSurface mantiene un archivo en línea solo si no supera 64 KiB y su contenido estimado no supera 8.000 tokens; las imágenes siguen siendo adjuntos multimodales en línea con límite de tamaño.

Los archivos grandes se suben a un workspace de adjuntos administrado por el Runtime y aislado por Session, separado del workspace del proyecto. La carga usa chunks binarios reanudables de unos 8 MiB, idempotencia, checksum y consulta de estado; el Prompt solo contiene la referencia, nunca un Base64 grande ni la ruta absoluta del servidor.

El modelo recupera recursos bajo demanda mediante búsqueda léxica acotada y lecturas por archivo/rango de líneas. Cada resultado incluye metadatos de origen y límites; el archivo completo no entra automáticamente en el contexto. No se admiten OCR, RAR, 7z, archivos cifrados ni extracción recursiva de archivos anidados.
## License
MIT

## Novedades de la versión 1.4.0

- **Errores unificados**: `NexumErrorInfo`, `toNexumErrorInfo`, `isNexumErrorInfo` y las constantes `NEXUM_ERROR_CODES`, `NEXUM_ERROR_TYPES`, `NEXUM_ERROR_PHASES`, `NEXUM_RECOVERY_ACTIONS` (30 códigos como `NEXUM_MODEL_NETWORK_ERROR` y `NEXUM_INTERNAL_ERROR`). Diagnóstico por lista blanca, sin credenciales, prompts ni stacks.
- **GoalRun y Supervisor**: `decideNexumGoalSupervisor`, `createNexumGoalCriteria` y `replayNexumGoalRun` gestionan hechos duraderos (`goal.started`, `goal.criteria.frozen`, `goal.evidence.recorded`, `goal.decision`). Decisiones `continue`, `recover`, `completed`, `blocked`, `cancelled`, `needs_attention` (umbral de estancamiento por defecto 3); solo completa con verificación pasada, evidencia no vacía y criterios congelados cumplidos.
- **Browser**: `createNexumBrowserAdapterRegistry`, `createNexumBrowserBatchScheduler` y `NEXUM_BROWSER_BATCH_DEFAULTS`; `browser_inspect_batch` limita lotes (2 ítems, 6 s, `maxActionsPerBatch` 8, 1 reintento) mientras las acciones con estado siguen en un paso con `observationID`/`revision`.

[Browser Runtime](../../docs/capabilities/browser.es.md)

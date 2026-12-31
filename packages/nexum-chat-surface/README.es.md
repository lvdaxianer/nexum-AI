# Nexum chat-Surface — UI ChatSurface integrable
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · Español · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
Este README describe UI ChatSurface integrable de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.
## Instalación

```bash
npm install nexum-ai
```
## Descripción

Este README describe UI ChatSurface integrable de Nexum. Mantiene una frontera pública clara y puede componerse con las demás capas del Runtime de Nexum.

Los ejemplos de código y los nombres de protocolo/API se mantienen para poder copiarlos directamente.
## Ejemplo

```ts
import type { ChatSurfaceProps } from "nexum-ai/chat-surface"
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"
```

```tsx
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"

export function ChatPanel(props: { sessionID: string; apiBaseUrl: string }) {
  return <ChatSurface sessionID={props.sessionID} client={{ baseUrl: props.apiBaseUrl }} locale="en-US" theme="light" title="Nexum Chat" showHeader={false} />
}
```
## Protocolo de razonamiento del modelo Plugin

ChatSurface recibe los eventos del modelo Plugin en el mismo flujo SSE de Session que usa el Agent principal. El frontend conserva exactamente el `delta` de razonamiento devuelto por el modelo: no lo resume, reescribe ni inventa contenido. Si llega `plugin.model.reasoning.unavailable`, no se muestra un razonamiento ficticio.

El protocolo frontend se exporta desde `nexum-ai/chat-surface`:

```ts
import { CHAT_PLUGIN_MODEL_EVENT_TYPES, readChatPluginModelEvent } from "nexum-ai/chat-surface"
```

`plugin.model.started` crea un estado temporal del Plugin; los eventos consecutivos `plugin.model.reasoning` se concatenan por `invocationID`; `plugin.model.completed` o `plugin.model.failed` cierra solamente esa invocación. `ChatItem.pluginID` y `ChatItem.pluginInvocationID` identifican el origen y muestran el razonamiento en la línea de tiempo existente, sin añadir otro drawer ni cambiar el diseño.

## Referencia completa

Para consultar todas las secciones, parámetros y límites, visita [README.md](README.md).


Enlaces relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-chat-surface.md](../../docs/modules/nexum-chat-surface.md)
## Archivos adjuntos

Extensiones compatibles: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz y .tgz.


Nexum admite texto, configuración, código fuente, Markdown, CSV, DOC/DOCX y PDF, además de ZIP, TAR, TAR.GZ y TGZ. ChatSurface mantiene un archivo en línea solo si no supera 64 KiB y su contenido estimado no supera 8.000 tokens; las imágenes siguen siendo adjuntos multimodales en línea con límite de tamaño.

Los archivos grandes se suben a un workspace de adjuntos administrado por el Runtime y aislado por Session, separado del workspace del proyecto. La carga usa chunks binarios reanudables de unos 8 MiB, idempotencia, checksum y consulta de estado; el Prompt solo contiene la referencia, nunca un Base64 grande ni la ruta absoluta del servidor.

El modelo recupera recursos bajo demanda mediante búsqueda léxica acotada y lecturas por archivo/rango de líneas. Cada resultado incluye metadatos de origen y límites; el archivo completo no entra automáticamente en el contexto. No se admiten OCR, RAR, 7z, archivos cifrados ni extracción recursiva de archivos anidados.
## License
MIT

## Novedades de la versión 1.4.0

- **Panel de progreso**: consume `orchestration.task.updated` con barra, conteos, leyenda, dependencias, actividad y `failureCode`; sin plan usa progreso de subagentes directos.
- **Merge determinista**: ignora `updatedAt` antiguos, conserva estados terminales y descarta eventos malformados sin romper el chat.
- **Resultados**: distingue esperas, recuperación, fallo con/sin continuación (`continuationAvailable`), estados `goal_supervisor` y `goalVerified === true`, congela temporizadores en estados no continuables y evita duplicados.

[Browser Runtime](../../docs/capabilities/browser.es.md)

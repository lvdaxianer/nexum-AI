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
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-application.md](../../docs/modules/nexum-application.md)
- [session-tool-runtime.md](../../docs/zh-CN/examples/session-tool-runtime.md)
- [plugin-integration.md](../../docs/zh-CN/capabilities/plugin-integration.md)
- [plugins.md](../../docs/capabilities/plugins.md)
## License
MIT

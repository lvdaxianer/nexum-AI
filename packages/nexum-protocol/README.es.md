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
## License
MIT

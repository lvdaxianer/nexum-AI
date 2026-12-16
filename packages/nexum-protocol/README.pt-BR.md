# Nexum protocol — contratos versionados de dados e eventos
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · Português (Brasil) · [繁體中文](README.zh-TW.md)
Este README descreve contratos versionados de dados e eventos do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.
## Instalação

```bash
npm install nexum-ai
```
## Descrição

Este README descreve contratos versionados de dados e eventos do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.

Os exemplos de código e os nomes de protocolo/API são mantidos para cópia direta.
## Exemplo

```ts
import { NEXUM_API_PREFIX, NEXUM_PROTOCOL_VERSION, type NexumEvent } from "nexum-ai/protocol"

console.log(NEXUM_PROTOCOL_VERSION, NEXUM_API_PREFIX)
function consume(event: NexumEvent) { /* 按事件类型更新 UI */ }
```
## Referência completa

Para ver todas as seções, parâmetros e limites, consulte [README.md](README.md).


## Protocolo de raciocínio de modelos de Plugin

`nexum.plugin-model.v1` define como um Plugin expõe o fluxo real do Provider ao chamar um modelo. O host deve publicar sem alterações os deltas reasoning não vazios como `plugin.model.reasoning`; não deve substituí-los por um resumo próprio nem inventar um processo de raciocínio que o Provider não retornou.

O ciclo é `plugin.model.started`, zero ou mais eventos `plugin.model.reasoning`/`plugin.model.text` e, por fim, `plugin.model.completed` ou `plugin.model.failed`. Se nenhum delta reasoning for retornado, o host publica `plugin.model.reasoning.unavailable` com `reason: "not_returned"`. Cada evento contém `pluginID` e `invocationID`; `runID` e `executionID` fazem a correlação com o Loop pai.

Esses eventos reutilizam o fluxo de eventos da Session e o endpoint SSE existentes. O cliente pode exibi-los junto dos eventos do Agent principal e diferenciá-los por `plugin.model.*` e `data.pluginID`.

Links relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-protocol.md](../../docs/modules/nexum-protocol.md)
## License
MIT

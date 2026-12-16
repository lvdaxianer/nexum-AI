# Nexum chat-Surface — UI ChatSurface incorporável
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · Português (Brasil) · [繁體中文](README.zh-TW.md)
Este README descreve UI ChatSurface incorporável do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.
## Instalação

```bash
npm install nexum-ai
```
## Descrição

Este README descreve UI ChatSurface incorporável do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.

Os exemplos de código e os nomes de protocolo/API são mantidos para cópia direta.
## Exemplo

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
## Protocolo de raciocínio do modelo Plugin

O ChatSurface recebe os eventos do modelo Plugin no mesmo fluxo SSE de Session usado pelo Agent principal. O frontend preserva exatamente o `delta` de raciocínio retornado pelo modelo: não resume, reescreve nem inventa conteúdo. Quando recebe `plugin.model.reasoning.unavailable`, não exibe um raciocínio fictício.

O protocolo do frontend é exportado por `nexum-ai/chat-surface`:

```ts
import { CHAT_PLUGIN_MODEL_EVENT_TYPES, readChatPluginModelEvent } from "nexum-ai/chat-surface"
```

`plugin.model.started` cria um estado temporário do Plugin; eventos consecutivos `plugin.model.reasoning` são concatenados por `invocationID`; `plugin.model.completed` ou `plugin.model.failed` encerra somente aquela invocação. `ChatItem.pluginID` e `ChatItem.pluginInvocationID` identificam a origem e exibem o raciocínio na linha do tempo existente, sem adicionar outro drawer ou alterar o layout.

## Referência completa

Para ver todas as seções, parâmetros e limites, consulte [README.md](README.md).


Links relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-chat-surface.md](../../docs/modules/nexum-chat-surface.md)
## License
MIT

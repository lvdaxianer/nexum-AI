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
## Anexos de arquivos

Extensões compatíveis: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz e .tgz.


O Nexum aceita texto, configuração, código-fonte, Markdown, CSV, DOC/DOCX e PDF, além de ZIP, TAR, TAR.GZ e TGZ. O ChatSurface mantém um arquivo inline somente quando ele tem no máximo 64 KiB e o conteúdo estimado tem no máximo 8.000 tokens; imagens continuam sendo anexos multimodais inline com limite de tamanho.

Arquivos maiores são enviados para um workspace de anexos gerenciado pelo Runtime e isolado por Session, separado do workspace do projeto. O upload usa chunks retomáveis de aproximadamente 8 MiB, idempotência, checksum e consulta de status; o Prompt leva apenas a referência, nunca um Base64 grande nem o caminho absoluto do servidor.

O modelo recupera recursos sob demanda por busca léxica limitada e leituras por arquivo/intervalo de linhas. Cada resultado inclui metadados de origem e limites; o arquivo completo não é colocado automaticamente no contexto. OCR, RAR, 7z, arquivos criptografados e extração recursiva de arquivos aninhados não são suportados.
## License
MIT

## Novidades da versão 1.4.0

- **Painel de progresso**: consome `orchestration.task.updated` com barra, contadores, legenda, dependências, atividade e `failureCode`; sem plano usa progresso dos subagentes diretos.
- **Merge determinístico**: ignora `updatedAt` antigo, preserva status terminal de tarefas e descarta eventos inválidos sem quebrar o chat.
- **Resultados**: separa esperas, recuperação, falha com/sem continuação (`continuationAvailable`), estados `goal_supervisor` e `goalVerified === true`, congela timers em estados sem continuação e evita avisos duplicados. Também reduz a oscilação ao rolar para cima.

[Browser Runtime](../../docs/capabilities/browser.pt-BR.md)

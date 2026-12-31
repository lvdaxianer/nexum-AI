# Nexum server — servidor HTTP/SSE do Runtime
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · Português (Brasil) · [繁體中文](README.zh-TW.md)
Este README descreve servidor HTTP/SSE do Runtime do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.
## Instalação

```bash
npm install nexum-ai
```
## Descrição

Este README descreve servidor HTTP/SSE do Runtime do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.

Os exemplos de código e os nomes de protocolo/API são mantidos para cópia direta.
## Exemplo

```ts
import { createSqliteRuntime } from "nexum-ai/application"
import { startNexumServer } from "nexum-ai/server"

const runtime = await createSqliteRuntime({ databasePath: ".nexum-ai/nexum.db" })
const server = await startNexumServer({ runtime, port: 4097 })
console.log(server.url)
```
## Referência completa

Para ver todas as seções, parâmetros e limites, consulte [README.md](README.md).


Links relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-server.md](../../docs/modules/nexum-server.md)
## Anexos de arquivos

Extensões compatíveis: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz e .tgz.


O Nexum aceita texto, configuração, código-fonte, Markdown, CSV, DOC/DOCX e PDF, além de ZIP, TAR, TAR.GZ e TGZ. O ChatSurface mantém um arquivo inline somente quando ele tem no máximo 64 KiB e o conteúdo estimado tem no máximo 8.000 tokens; imagens continuam sendo anexos multimodais inline com limite de tamanho.

Arquivos maiores são enviados para um workspace de anexos gerenciado pelo Runtime e isolado por Session, separado do workspace do projeto. O upload usa chunks retomáveis de aproximadamente 8 MiB, idempotência, checksum e consulta de status; o Prompt leva apenas a referência, nunca um Base64 grande nem o caminho absoluto do servidor.

O modelo recupera recursos sob demanda por busca léxica limitada e leituras por arquivo/intervalo de linhas. Cada resultado inclui metadados de origem e limites; o arquivo completo não é colocado automaticamente no contexto. OCR, RAR, 7z, arquivos criptografados e extração recursiva de arquivos aninhados não são suportados.
## License
MIT

## Novidades da versão 1.4.0

- As rotas Browser experimentais ficam sob `/api/experimental/nexum/session/:sessionID/browser` (sessões, páginas, `observe`/`action`, `artifacts`). Sem Browser retornam `503` `NEXUM_BROWSER_UNAVAILABLE` e outro owner recebe `403` `NEXUM_BROWSER_OWNERSHIP_DENIED`.
- Erros HTTP mantêm `errorCode`, `message`, `traceId` e adicionam `error` via `toNexumErrorInfo` quando há causa; marcadores internos são removidos.
- SSE publica `orchestration.task.updated` deduplicados e eventos terminais com `continuationAvailable`.

[Browser Runtime](../../docs/capabilities/browser.pt-BR.md)

# Nexum client — cliente de protocolo HTTP/SSE
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · Português (Brasil) · [繁體中文](README.zh-TW.md)
Este README descreve cliente de protocolo HTTP/SSE do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.
## Instalação

```bash
npm install nexum-ai
```
## Descrição

Este README descreve cliente de protocolo HTTP/SSE do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.

Os exemplos de código e os nomes de protocolo/API são mantidos para cópia direta.
## Exemplo

```ts
import { Nexum } from "nexum-ai/client"

const client = Nexum.make({ baseUrl: "http://127.0.0.1:4097" })
const capabilities = await client.capabilities()
const locale = await client.experimental.nexum.locale.get()
await client.experimental.nexum.locale.update({ locale: "en-US" })
```
## Referência completa

Para ver todas as seções, parâmetros e limites, consulte [README.md](README.md).


Links relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-client.md](../../docs/modules/nexum-client.md)
## Anexos de arquivos

Extensões compatíveis: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz e .tgz.


O Nexum aceita texto, configuração, código-fonte, Markdown, CSV, DOC/DOCX e PDF, além de ZIP, TAR, TAR.GZ e TGZ. O ChatSurface mantém um arquivo inline somente quando ele tem no máximo 64 KiB e o conteúdo estimado tem no máximo 8.000 tokens; imagens continuam sendo anexos multimodais inline com limite de tamanho.

Arquivos maiores são enviados para um workspace de anexos gerenciado pelo Runtime e isolado por Session, separado do workspace do projeto. O upload usa chunks retomáveis de aproximadamente 8 MiB, idempotência, checksum e consulta de status; o Prompt leva apenas a referência, nunca um Base64 grande nem o caminho absoluto do servidor.

O modelo recupera recursos sob demanda por busca léxica limitada e leituras por arquivo/intervalo de linhas. Cada resultado inclui metadados de origem e limites; o arquivo completo não é colocado automaticamente no contexto. OCR, RAR, 7z, arquivos criptografados e extração recursiva de arquivos aninhados não são suportados.
## License
MIT

## Novidades da versão 1.4.0

- `NexumClientError` preserva `code`/`errorCode`, `status` e `traceId`, e expõe `error` (`NexumClientErrorDetails`) normalizado com diagnóstico seguro até em respostas antigas.
- `client.experimental.nexum.browser` oferece `listSessions`, `createSession`, `getSession`, `closeSession`, `createPage`, `observe`, `act` e `artifacts`. Sem Browser no Server, responde `503` `NEXUM_BROWSER_UNAVAILABLE`.

[Browser Runtime](../../docs/capabilities/browser.pt-BR.md)

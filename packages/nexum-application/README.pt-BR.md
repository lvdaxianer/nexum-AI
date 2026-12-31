# Nexum application — composição do Runtime
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · Português (Brasil) · [繁體中文](README.zh-TW.md)
Este README descreve composição do Runtime do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.
## Instalação

```bash
npm install nexum-ai
```
## Descrição

Este README descreve composição do Runtime do Nexum. O pacote mantém uma fronteira pública clara e pode ser composto com as outras camadas do Runtime Nexum.

Os exemplos de código e os nomes de protocolo/API são mantidos para cópia direta.
## Exemplo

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
## Referência completa

Para ver todas as seções, parâmetros e limites, consulte [README.md](README.md).


## Fluxo de modelos de Plugin

O serviço de modelo do Plugin oferece `NexumPluginModelPort.stream`, um iterável assíncrono de incrementos `reasoning`, `text` e `completed`. Plugins que precisam de observabilidade completa devem consumir `stream`; `complete` continua disponível como coletor para integrações existentes. O host encaminha o reasoning real do Provider e publica os eventos `plugin.model.*` no mesmo fluxo de eventos da Session usado pelo Agent principal. O Plugin não deve substituir o reasoning do Provider por um resumo próprio.

Se o Provider não retornar incrementos reasoning, o host publica `plugin.model.reasoning.unavailable` e não inventa um processo de pensamento. A UI pode mostrar o raciocínio do Plugin junto ao Agent principal usando o tipo `plugin.model.*` e `data.pluginID`.

Links relacionados

- [README.md](../../README.md)
- [README.md](../../docs/README.pt-BR.md)
- [nexum.md](../../apis/nexum.pt-BR.md)
- [nexum-application.md](../../docs/modules/nexum-application.pt-BR.md)
- [session-tool-runtime.md](../../docs/examples/session-tool-runtime.pt-BR.md)
- [plugin-integration.md](../../docs/capabilities/plugin-integration.pt-BR.md)
- [plugins.md](../../docs/capabilities/plugins.pt-BR.md)
## Anexos de arquivos

Extensões compatíveis: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz e .tgz.


O Nexum aceita texto, configuração, código-fonte, Markdown, CSV, DOC/DOCX e PDF, além de ZIP, TAR, TAR.GZ e TGZ. O ChatSurface mantém um arquivo inline somente quando ele tem no máximo 64 KiB e o conteúdo estimado tem no máximo 8.000 tokens; imagens continuam sendo anexos multimodais inline com limite de tamanho.

Arquivos maiores são enviados para um workspace de anexos gerenciado pelo Runtime e isolado por Session, separado do workspace do projeto. O upload usa chunks retomáveis de aproximadamente 8 MiB, idempotência, checksum e consulta de status; o Prompt leva apenas a referência, nunca um Base64 grande nem o caminho absoluto do servidor.

O modelo recupera recursos sob demanda por busca léxica limitada e leituras por arquivo/intervalo de linhas. Cada resultado inclui metadados de origem e limites; o arquivo completo não é colocado automaticamente no contexto. OCR, RAR, 7z, arquivos criptografados e extração recursiva de arquivos aninhados não são suportados.
## Ferramentas e carregamento sob demanda

- **Ferramentas padrão de workspace**: Application registra `read`, `write`, `delete`, `list` e `search` dentro do workspace da Session sob Host Port e Permission Policy (`read`/`list`/`search` → permissão `read`; `write`/`delete` → `write`). O antigo `edit` é apenas um alias legado de execução.
- **Tools sob demanda por metadados de anexos**: passe `toolResolvers` em `NexumRuntimeOptions` ou chame `runtime.registerToolResolver(...)` com fábricas de `nexum-ai/function-calling/...`. Runtime resolve-as antes de cada requisição ao modelo a partir de metadados de anexos `ready` num catálogo isolado por Session; importar não injeta Tools.
- **Executores e precedência de nomes**: fábricas sem `dataSource` configurado não fornecem Tools. Nomes de ferramentas globais embutidas do host (`attachment_search`/`attachment_read`) têm precedência sobre duplicatas do Function Calling, mantendo o schema estável; Tools de Session de Skills mantêm sua precedência. Veja o [guia do Function Calling](../../packages/nexum-function-calling/README.pt-BR.md).

## License
MIT

## Novidades da versão 1.4.0

- `browser` em `NexumRuntimeOptions` é opcional: `adapterRegistry` + `adapterSelection` escolhe um adaptador normalized e `passthrough` filtra por `serverID`/`scope` no mesmo MCP Registry. `browser_inspect_batch` exige `browser.navigate` e `browser.observe`.
- O progresso de orquestração é projetado em `NexumOrchestrationState` e publicado como `orchestration.task.updated` (`{ planID, task, progress }`) deduplicado por fingerprint, com bloqueio por dependência e resumos `activity`/`failureCode`.

[Browser Runtime](../../docs/capabilities/browser.pt-BR.md)

# Nexum Function Calling

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [Español](README.es.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · Português (Brasil)

Function Calling é publicado através do pacote único `nexum-ai`, não como um pacote `@nexum/*` público separado.

```bash
npm install nexum-ai
```

Importe o Registry protocol-first ou um Group pré-construído de subpaths estáveis:

```ts
import { createNexumToolRegistry } from "nexum-ai/function-calling"
import { createCsvTools } from "nexum-ai/function-calling/csv"
import { createFilesystemTools } from "nexum-ai/function-calling/filesystem"

const registry = createNexumToolRegistry({ sessionID: "session-1", capabilities: ["csv.read"] })
registry.registerGroup(createCsvTools(csvDataSource))
registry.registerGroup(createFilesystemTools(filesystemDataSource))
```

## Ferramentas sob demanda por anexos (Tool Resolver Chain)

Function Calling inclui fábricas de Resolver para descobrir ferramentas sob demanda a partir dos metadados dos anexos. Registre-as via `NexumRuntimeOptions.toolResolvers` ao criar o Runtime ou depois com `runtime.registerToolResolver(...)`:

```ts
import { createCsvToolResolver } from "nexum-ai/function-calling/csv"
import { createPdfToolResolver } from "nexum-ai/function-calling/document"
import { createSpreadsheetToolResolver } from "nexum-ai/function-calling/spreadsheet"

runtime.registerToolResolver(createCsvToolResolver({ dataSource: csvDataSource }))
runtime.registerToolResolver(createPdfToolResolver({ dataSource: documentDataSource }))
runtime.registerToolResolver(createSpreadsheetToolResolver({ dataSource: spreadsheetDataSource }))
```

Outras fábricas seguem a mesma convenção de subpath: `createAttachmentToolResolver` em `nexum-ai/function-calling/attachment` e `createJsonToolResolver` em `nexum-ai/function-calling/json`. `createDocumentToolResolver` (`nexum-ai/function-calling/document`) cobre PDF, DOC, DOCX, TXT e Markdown; `createPdfToolResolver` cobre apenas PDF.

Regras de resolução:

- **Por requisição e por Session**: antes de cada requisição ao modelo, Runtime executa os Resolvers registrados e expõe apenas os bindings correspondentes àquela Session. O contexto do anexo inclui `extension` normalizada com ponto inicial (por exemplo `.csv`), `mime`, `sizeBytes`, `status` e `metadata` escalar (`receivedBytes`, `entryCount`, `errorCode`); `permissions` e `parser` estão disponíveis quando o host fornece `toolContext`. As fábricas pré-construídas correspondem apenas a anexos com `status === "ready"`.
- **Definições ligadas a executores**: cada contribution vincula uma definição de Tool serializável à sua função `execute`. A cadeia do Core descarta contributions inválidos (sem nome ou sem `execute`) e os reporta em `resolution.failures` com `errorCode: "invalid_contribution"`.
- **Sem fonte de dados, sem ferramentas**: em todas as fábricas `dataSource` é opcional na assinatura, mas quando omitido o Resolver retorna uma lista vazia. O modelo nunca vê uma ferramenta que só falharia por falta de fonte de dados. `nexum-ai` não fornece uma implementação embutida de `SpreadsheetDataSourcePort`; implemente `inspect` e `sample` sobre seu armazenamento de planilhas para habilitar `spreadsheet_*`. O Test Workbench interno registra Resolvers de attachment, CSV, JSON e document, e lê o XLSX já analisado através das ferramentas de anexo embutidas.
- **Registro explícito e sem efeitos colaterais**: importar um subpath ou construir um Resolver não altera nenhum catálogo de Runtime ou Session. Para Resolvers personalizados, importe `createNexumToolResolverChain`, `NexumToolResolver` e `NexumToolResolveContext` de `nexum-ai/core/tools` (ou `nexum-ai/core`), ou use `createNexumFunctionCallingToolResolver` de `nexum-ai/function-calling/resolver` (aceita `priority` e a chave `executable`).

## Groups embutidos e ferramentas base padrão

Os Groups embutidos incluem `attachment.readonly`, `dataset.csv`, `dataset.json`, `document.readonly`, `spreadsheet.readonly`, `filesystem`, `browser.readonly`, `shell` e `orchestration`. O pacote não publica mais os Groups duplicados Git, Web ou o antigo Workspace; isso não afeta o Runtime separado `nexum-ai/web`.

O Group `filesystem` é somente leitura e expõe `filesystem_read`, `filesystem_list` e `filesystem_search` para não colidir com as ferramentas de arquivo do Application. O catálogo de Session padrão do Application fornece separadamente `read`, `write`, `delete`, `list` e `search` dentro do workspace da Session, sob Host Port e Permission Policy (`read`/`list`/`search` mapeiam para permissão `read`; `write`/`delete` para `write`). O antigo `edit` permanece apenas como alias de execução de compatibilidade e não aparece no catálogo padrão do modelo.

Definições e resultados de Tools são serializáveis em protocolo; as implementações recebem capability Ports abstratos, não sistemas de arquivos, bancos de dados, clientes HTTP ou SDKs de modelo concretos.

## Registro de Groups, filtro de visibilidade e precedência de nomes

Um host também pode pré-registrar Groups de Function Calling para uma Session com `runtime.sessionToolRuntime.registerToolGroup(sessionID, group)` e instalar um filtro de visibilidade com `runtime.sessionToolRuntime.setToolGroupVisibilityResolver(...)`. Esse filtro se aplica apenas a Groups de Function Calling pré-registrados; bindings produzidos pela Resolver Chain carregam seu próprio executor e não passam por esse filtro de Group.

Em caso de nomes repetidos, Tools de Session declarados por Skills mantêm sua precedência sobre os globais, e **as ferramentas globais embutidas do host têm precedência sobre Tools de Groups ou Resolvers do Function Calling com o mesmo nome**. Por exemplo, se o host configurar `attachment_search` e `attachment_read` embutidos, seu esquema e destino de execução não mudam quando `createAttachmentToolResolver` começa a corresponder a anexos `ready`; Tools do Resolver sem conflito, como `attachment_list` e `attachment_status`, continuam sendo adicionados.

CSV oferece `csv_inspect`, `csv_sample`, `csv_query` e `csv_aggregate` limitados, com colunas, filtros, cursores e medidas estruturados (sem SQL arbitrário). Anexos grandes permanecem no espaço de anexos da Session e são lidos sob demanda com resultados limitados.

Verificação no repositório: `bun test --cwd packages/nexum-function-calling` e `bun run --cwd packages/nexum-function-calling typecheck`.

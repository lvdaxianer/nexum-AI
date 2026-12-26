# `nexum-ai/function-calling`

[English](nexum-function-calling.md) · [简体中文](nexum-function-calling.zh-CN.md) · [繁體中文](nexum-function-calling.zh-TW.md) · [Español](nexum-function-calling.es.md) · [日本語](nexum-function-calling.ja-JP.md) · [한국어](nexum-function-calling.ko-KR.md) · Português (Brasil)

Instale com `npm install nexum-ai`. `@nexum/function-calling` é o nome do pacote workspace interno do repositório, não um pacote npm público separado.

## Responsabilidade

Fornece definições de Tool serializáveis em protocolo, um Registry explícito, capability Ports abstratos e Groups pré-construídos. As dependências de runtime são `@nexum/core` e `@nexum/protocol`; implementações usam apenas Ports abstratos. Importar um subpath ou construir um Resolver nunca altera um catálogo de Runtime ou Session. Groups/subpaths Git, Web e antigo Workspace não são mais publicados (o Runtime separado `nexum-ai/web` não é afetado).

## Subpaths públicos

- `nexum-ai/function-calling`
- `nexum-ai/function-calling/registry`
- `nexum-ai/function-calling/ports`
- `nexum-ai/function-calling/resolver`
- `nexum-ai/function-calling/attachment`
- `nexum-ai/function-calling/csv`
- `nexum-ai/function-calling/json`
- `nexum-ai/function-calling/document`
- `nexum-ai/function-calling/spreadsheet`
- `nexum-ai/function-calling/filesystem`
- `nexum-ai/function-calling/browser`
- `nexum-ai/function-calling/shell`
- `nexum-ai/function-calling/orchestration`

## Groups pré-construídos e ferramentas base de arquivos

IDs de Group: `attachment.readonly`, `dataset.csv`, `dataset.json`, `document.readonly`, `spreadsheet.readonly`, `filesystem` (somente leitura `filesystem_read`, `filesystem_list`, `filesystem_search`), `browser.readonly`, `shell` e `orchestration`. O Application fornece separadamente as ferramentas padrão `read`, `write`, `delete`, `list`, `search` (`edit` é apenas um alias legado de execução).

## Carga sob demanda com a Tool Resolver Chain

Fábricas nos subpaths `attachment`, `csv`, `json`, `document` e `spreadsheet` retornam `NexumToolResolver`:
- **Registro explícito**: passe para `NexumRuntimeOptions.toolResolvers` ou chame `runtime.registerToolResolver(...)`.
- **Resolução por requisição isolada por Session**: o contexto traz Session ID e metadados do anexo (`extension` com ponto como `.csv`, `mime`, `sizeBytes`, `status`, `metadata` escalar); fábricas pré-construídas correspondem apenas a `status === "ready"`.
- **Somente ferramentas executáveis**: fábricas pré-construídas não retornam ferramentas quando `dataSource` não está configurado; Core descarta bindings inválidos e reporta `invalid_contribution`. `nexum-ai` não tem implementação embutida de `SpreadsheetDataSourcePort`, portanto ferramentas spreadsheet exigem uma fonte de dados do host.
- **Resolvers personalizados**: use abstrações de `nexum-ai/core` (ou `nexum-ai/core/tools`), ou `createNexumFunctionCallingToolResolver` de `nexum-ai/function-calling/resolver`.

```ts
import { createCsvToolResolver } from "nexum-ai/function-calling/csv"
import { createPdfToolResolver } from "nexum-ai/function-calling/document"
import { createSpreadsheetToolResolver } from "nexum-ai/function-calling/spreadsheet"
import { createNexumToolResolverChain } from "nexum-ai/core/tools"
import type { CsvDataSourcePort, DocumentDataSourcePort, SpreadsheetDataSourcePort } from "nexum-ai/function-calling/ports"

declare const csvPort: CsvDataSourcePort
declare const docPort: DocumentDataSourcePort
declare const sheetPort: SpreadsheetDataSourcePort

const resolvers = [
  createCsvToolResolver({ dataSource: csvPort }),
  createPdfToolResolver({ dataSource: docPort }),
  createSpreadsheetToolResolver({ dataSource: sheetPort }),
]
const chain = createNexumToolResolverChain(resolvers)
// On an Application Runtime: pass `toolResolvers: resolvers` to options,
// or call `runtime.registerToolResolver(resolvers[0])`.
```


## Composição, visibilidade e precedência de nomes

`setToolGroupVisibilityResolver(...)` filtra apenas Groups pré-registrados via `registerToolGroup`, não bindings da Resolver Chain. Tools de Session de Skills têm precedência sobre globais; ferramentas globais embutidas do host (como `attachment_search`, `attachment_read`) têm precedência sobre duplicatas de Groups/Resolvers do Function Calling, então seu schema nunca muda com o status do anexo.

## Verificação (desenvolvimento no repositório)

`bun test --cwd packages/nexum-function-calling` · `bun run --cwd packages/nexum-function-calling typecheck`
Consulte o [README do pacote](../../packages/nexum-function-calling/README.pt-BR.md) para o guia completo.

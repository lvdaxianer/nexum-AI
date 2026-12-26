# `nexum-ai/function-calling`

[English](nexum-function-calling.md) · [简体中文](nexum-function-calling.zh-CN.md) · [繁體中文](nexum-function-calling.zh-TW.md) · Español · [日本語](nexum-function-calling.ja-JP.md) · [한국어](nexum-function-calling.ko-KR.md) · [Português (Brasil)](nexum-function-calling.pt-BR.md)

Instala con `npm install nexum-ai`. `@nexum/function-calling` es el nombre del paquete workspace interno del repositorio, no un paquete npm público separado.

## Responsabilidad

Proporciona definiciones de Tool serializables en protocolo, un Registry explícito, capability Ports abstractos y Groups preconstruidos. Las dependencias de runtime son `@nexum/core` y `@nexum/protocol`; las implementaciones usan solo Ports abstractos. Importar un subpath o construir un Resolver no altera ningún catálogo de Runtime o Session. Los Groups/subpaths Git, Web y antiguo Workspace ya no se publican (el Runtime independiente `nexum-ai/web` no se ve afectado).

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

## Groups preconstruidos y herramientas base de archivos

IDs de Group: `attachment.readonly`, `dataset.csv`, `dataset.json`, `document.readonly`, `spreadsheet.readonly`, `filesystem` (solo lectura `filesystem_read`, `filesystem_list`, `filesystem_search`), `browser.readonly`, `shell` y `orchestration`. Application proporciona por separado las herramientas por defecto `read`, `write`, `delete`, `list`, `search` (`edit` es solo un alias legado de ejecución).

## Carga bajo demanda con Tool Resolver Chain

Las fábricas en los subpaths `attachment`, `csv`, `json`, `document` y `spreadsheet` devuelven `NexumToolResolver`:
- **Registro explícito**: pásalas en `NexumRuntimeOptions.toolResolvers` o llama a `runtime.registerToolResolver(...)`.
- **Resolución por solicitud y aislada por Session**: el contexto lleva Session ID y metadatos del adjunto (`extension` con punto como `.csv`, `mime`, `sizeBytes`, `status`, `metadata` escalar); las fábricas solo coinciden con `status === "ready"`.
- **Solo herramientas ejecutables**: las fábricas no devuelven herramientas si `dataSource` no está configurado; Core descarta bindings inválidos y reporta `invalid_contribution`. `nexum-ai` no incluye una implementación de `SpreadsheetDataSourcePort`, por lo que las herramientas spreadsheet requieren una fuente de datos del host.
- **Resolvers personalizados**: usa abstracciones de `nexum-ai/core` (o `nexum-ai/core/tools`) o `createNexumFunctionCallingToolResolver` de `nexum-ai/function-calling/resolver`.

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


## Composición, visibilidad y precedencia de nombres

`setToolGroupVisibilityResolver(...)` filtra solo Groups pre-registrados con `registerToolGroup`, no bindings de la Resolver Chain. Los Tools de Session de Skills tienen precedencia sobre los globales; las herramientas globales integradas del host (`attachment_search`, `attachment_read`) tienen precedencia sobre duplicados de Groups/Resolvers de Function Calling, por lo que su esquema no cambia con el estado del adjunto.

## Verificación (desarrollo en el repositorio)

`bun test --cwd packages/nexum-function-calling` · `bun run --cwd packages/nexum-function-calling typecheck`
Consulta el [README del paquete](../../packages/nexum-function-calling/README.es.md) para la guía completa.

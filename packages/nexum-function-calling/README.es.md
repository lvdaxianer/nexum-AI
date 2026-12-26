# Nexum Function Calling

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · Español · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Português (Brasil)](README.pt-BR.md)

Function Calling se publica a través del paquete único `nexum-ai`, no como un paquete `@nexum/*` público independiente.

```bash
npm install nexum-ai
```

Importa el Registry protocol-first o un Group preconstruido desde subpaths estables:

```ts
import { createNexumToolRegistry } from "nexum-ai/function-calling"
import { createCsvTools } from "nexum-ai/function-calling/csv"
import { createFilesystemTools } from "nexum-ai/function-calling/filesystem"

const registry = createNexumToolRegistry({ sessionID: "session-1", capabilities: ["csv.read"] })
registry.registerGroup(createCsvTools(csvDataSource))
registry.registerGroup(createFilesystemTools(filesystemDataSource))
```

## Carga perezosa por adjuntos (Tool Resolver Chain)

Function Calling incluye fábricas de Resolver para descubrir herramientas bajo demanda según los metadatos de los adjuntos. Regístralas mediante `NexumRuntimeOptions.toolResolvers` al crear el Runtime o más tarde con `runtime.registerToolResolver(...)`:

```ts
import { createCsvToolResolver } from "nexum-ai/function-calling/csv"
import { createPdfToolResolver } from "nexum-ai/function-calling/document"
import { createSpreadsheetToolResolver } from "nexum-ai/function-calling/spreadsheet"

runtime.registerToolResolver(createCsvToolResolver({ dataSource: csvDataSource }))
runtime.registerToolResolver(createPdfToolResolver({ dataSource: documentDataSource }))
runtime.registerToolResolver(createSpreadsheetToolResolver({ dataSource: spreadsheetDataSource }))
```

Otras fábricas siguen la misma convención de subpath: `createAttachmentToolResolver` en `nexum-ai/function-calling/attachment` y `createJsonToolResolver` en `nexum-ai/function-calling/json`. `createDocumentToolResolver` (`nexum-ai/function-calling/document`) acepta PDF, DOC, DOCX, TXT y Markdown; `createPdfToolResolver` solo PDF.

Reglas de resolución:

- **Por solicitud y por Session**: antes de cada solicitud al modelo, Runtime ejecuta los Resolvers registrados y expone solo los bindings coincidentes a esa Session. El contexto del adjunto incluye `extension` normalizada con punto inicial (por ejemplo `.csv`), `mime`, `sizeBytes`, `status` y `metadata` escalar (`receivedBytes`, `entryCount`, `errorCode`); los campos `permissions` y `parser` están disponibles cuando el host proporciona `toolContext`. Las fábricas preconstruidas solo coinciden con adjuntos en `status === "ready"`.
- **Definiciones unidas a ejecutores**: cada contribution vincula una definición de Tool serializable con su función `execute`. La cadena de Core descarta contributions inválidos (sin nombre o sin `execute`) y los reporta en `resolution.failures` con `errorCode: "invalid_contribution"`.
- **Sin fuente de datos no hay herramientas**: en todas las fábricas `dataSource` es opcional en la firma, pero si se omite el Resolver devuelve una lista vacía. El modelo nunca ve una herramienta que solo fallaría por falta de fuente de datos. `nexum-ai` no incluye una implementación integrada de `SpreadsheetDataSourcePort`; implementa `inspect` y `sample` sobre tu almacenamiento de hojas de cálculo para habilitar `spreadsheet_*`. El Test Workbench interno registra Resolvers de attachment, CSV, JSON y document, y lee el XLSX ya parseado mediante las herramientas de adjuntos integradas.
- **Registro explícito y sin efectos secundarios**: importar un subpath o construir un Resolver no modifica ningún catálogo de Runtime o Session. Para Resolvers personalizados, importa `createNexumToolResolverChain`, `NexumToolResolver` y `NexumToolResolveContext` desde `nexum-ai/core/tools` (o `nexum-ai/core`), o usa `createNexumFunctionCallingToolResolver` desde `nexum-ai/function-calling/resolver` (admite `priority` y el interruptor `executable`).

## Groups integrados y herramientas base por defecto

Los Groups integrados incluyen `attachment.readonly`, `dataset.csv`, `dataset.json`, `document.readonly`, `spreadsheet.readonly`, `filesystem`, `browser.readonly`, `shell` y `orchestration`. El paquete ya no publica los Groups duplicados Git, Web ni el antiguo Workspace; esto no afecta al Runtime independiente `nexum-ai/web`.

El Group `filesystem` es de solo lectura y expone `filesystem_read`, `filesystem_list` y `filesystem_search` para no chocar con las herramientas de archivo de Application. El catálogo de Session por defecto de Application proporciona por separado `read`, `write`, `delete`, `list` y `search` dentro del workspace de la Session, sujetos a Host Port y Permission Policy (`read`/`list`/`search` mapean a permiso `read`; `write`/`delete` a `write`). El antiguo `edit` solo se acepta como alias de ejecución por compatibilidad y no aparece en el catálogo de modelo por defecto.

Las definiciones y resultados de Tools son serializables en protocolo; las implementaciones reciben capability Ports abstractos, no sistemas de archivos, bases de datos, clientes HTTP ni SDK de modelos concretos.

## Registro de Groups, filtro de visibilidad y precedencia de nombres

Un host también puede pre-registrar Groups de Function Calling para una Session con `runtime.sessionToolRuntime.registerToolGroup(sessionID, group)` e instalar un filtro de visibilidad con `runtime.sessionToolRuntime.setToolGroupVisibilityResolver(...)`. Ese filtro solo aplica a Groups de Function Calling pre-registrados; los bindings producidos por la Resolver Chain llevan su propio ejecutor y no pasan por ese filtro de Group.

En caso de nombres repetidos, los Tools de Session declarados por Skills conservan su precedencia sobre los globales, y **las herramientas globales integradas del host tienen precedencia sobre Tools de Groups o Resolvers de Function Calling con el mismo nombre**. Por ejemplo, si el host configura `attachment_search` y `attachment_read` integradas, su esquema y punto de ejecución no cambian cuando `createAttachmentToolResolver` empieza a coincidir con adjuntos `ready`; Tools del Resolver sin conflicto, como `attachment_list` y `attachment_status`, se añaden con normalidad.

CSV ofrece `csv_inspect`, `csv_sample`, `csv_query` y `csv_aggregate` acotados, con columnas, filtros, cursores y medidas estructurados (sin SQL arbitrario). Los adjuntos grandes permanecen en el espacio de adjuntos de la Session y se leen bajo demanda con resultados acotados.

Verificación en el repositorio: `bun test --cwd packages/nexum-function-calling` y `bun run --cwd packages/nexum-function-calling typecheck`.

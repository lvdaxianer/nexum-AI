# `nexum-ai/function-calling`

English · [简体中文](nexum-function-calling.zh-CN.md) · [繁體中文](nexum-function-calling.zh-TW.md) · [Español](nexum-function-calling.es.md) · [日本語](nexum-function-calling.ja-JP.md) · [한국어](nexum-function-calling.ko-KR.md) · [Português (Brasil)](nexum-function-calling.pt-BR.md)

Install with `npm install nexum-ai`. `@nexum/function-calling` is the internal workspace package name, not a separate public npm package.

## Responsibility

Provides protocol-serializable Tool definitions, an explicit Registry, abstract capability Ports and prebuilt Tool Groups. Runtime dependencies are `@nexum/core` and `@nexum/protocol`; implementations depend only on abstract Ports, never on concrete filesystems, databases, HTTP clients or model SDKs. Importing any subpath or constructing a Resolver never mutates a Runtime or Session catalog.

Git, Web and legacy Workspace groups/subpaths are no longer published (the separate `nexum-ai/web` Runtime is unaffected). Tools declare safety (`readonly` vs `execute`) and execute through abstract Ports.

## Public subpaths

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

## Prebuilt groups and base file tools

Prebuilt group IDs: `attachment.readonly`, `dataset.csv`, `dataset.json`, `document.readonly`, `spreadsheet.readonly`, `filesystem` (read-only `filesystem_read`, `filesystem_list`, `filesystem_search`), `browser.readonly`, `shell` and `orchestration`.

The Application Runtime separately registers default workspace tools `read`, `write`, `delete`, `list` and `search` (Session-scoped, behind Host Port and Permission Policy; `edit` is only a legacy execution alias and is absent from the default model catalog).

## On-demand tools with the Tool Resolver Chain

Resolver factories on the `attachment`, `csv`, `json`, `document` and `spreadsheet` subpaths return `NexumToolResolver` objects:

- **Explicit registration**: pass them to `NexumRuntimeOptions.toolResolvers` or call `runtime.registerToolResolver(...)`.
- **Per-request, Session-isolated resolution**: before each model request Runtime passes the Session ID and attachment metadata (`extension` with leading dot like `.csv`, `mime`, `sizeBytes`, `status`, scalar `metadata`; `permissions`/`parser` when supplied via `toolContext`). Prebuilt factories match `status === "ready"` attachments only.
- **Executable bindings only**: each contribution binds definition and executor. Prebuilt factories return no tools when `dataSource` is not configured; Core drops invalid bindings and reports `invalid_contribution` in `resolution.failures`. `nexum-ai` has no built-in `SpreadsheetDataSourcePort` implementation, so spreadsheet tools require a host-supplied data source implementing `inspect` and `sample`.
- **Custom resolvers**: use `createNexumToolResolverChain`, `NexumToolResolver` and `NexumToolResolveContext` from `nexum-ai/core` (or `nexum-ai/core/tools`), or `createNexumFunctionCallingToolResolver` from `nexum-ai/function-calling/resolver`.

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


## Composition, visibility and name precedence

- Session-scoped group registration uses `runtime.sessionToolRuntime.registerToolGroup(sessionID, group)`; `setToolGroupVisibilityResolver(...)` filters only those pre-registered Function Calling groups, not Resolver Chain bindings.
- Skill Session Tools keep precedence over host globals; host global built-in tools (such as built-in `attachment_search` and `attachment_read`) take precedence over Function Calling Group or Resolver tools with the same name, so their schema never changes with attachment status.

## Verification (repository development)

`bun test --cwd packages/nexum-function-calling` and `bun run --cwd packages/nexum-function-calling typecheck`.
See [package README](../../packages/nexum-function-calling/README.md) for the full usage guide.

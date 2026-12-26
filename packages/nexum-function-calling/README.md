# Nexum Function Calling

English · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [Español](README.es.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Português (Brasil)](README.pt-BR.md)

Function Calling is published through the single package `nexum-ai`, not as a separate public `@nexum/*` package.

```bash
npm install nexum-ai
```

Import the protocol-first registry or a prebuilt group from stable subpaths:

```ts
import { createNexumToolRegistry } from "nexum-ai/function-calling"
import { createCsvTools, createCsvToolResolver } from "nexum-ai/function-calling/csv"
import { createDocumentToolResolver, createPdfToolResolver } from "nexum-ai/function-calling/document"
import { createSpreadsheetToolResolver } from "nexum-ai/function-calling/spreadsheet"
import { createFilesystemTools } from "nexum-ai/function-calling/filesystem"

const registry = createNexumToolRegistry({ sessionID: "session-1", capabilities: ["csv.read"] })
registry.registerGroup(createCsvTools(csvDataSource))
registry.registerGroup(createFilesystemTools(filesystemDataSource))
```

## Attachment-aware lazy tools (Resolver Chain)

Function Calling also ships Resolver factories for lazy, metadata-driven tool
discovery. Register them through `NexumRuntimeOptions.toolResolvers` when
creating the Runtime, or later with `runtime.registerToolResolver(...)`:

```ts
runtime.registerToolResolver(createCsvToolResolver({ dataSource: csvDataSource }))
runtime.registerToolResolver(createPdfToolResolver({ dataSource: documentDataSource }))
runtime.registerToolResolver(createSpreadsheetToolResolver({ dataSource: spreadsheetDataSource }))
```

Additional factories live in the same subpath style:
`createAttachmentToolResolver` (`nexum-ai/function-calling/attachment`) and
`createJsonToolResolver` (`nexum-ai/function-calling/json`).
`createDocumentToolResolver` (`nexum-ai/function-calling/document`) matches
PDF, DOC, DOCX, TXT and Markdown, while `createPdfToolResolver` matches PDF only.

How resolution works:

- **Per request, per Session**: before each model request, Runtime runs the registered Resolvers with the requesting Session's context and only exposes matching bindings to that Session. Attachment context includes normalized `extension` with a leading dot (for example `.csv`), `mime`, `sizeBytes`, `status` and scalar `metadata` (`receivedBytes`, `entryCount`, `errorCode`); `permissions` and `parser` fields are available when the host supplies `toolContext`. Prebuilt factories match `status === "ready"` attachments only.
- **Definitions stay bound to executors**: every contribution binds a serializable Tool definition to its `execute` implementation. Core's chain drops malformed contributions (missing name or `execute` function) and reports them in `resolution.failures` with `errorCode: "invalid_contribution"`.
- **No data source means no tools**: every prebuilt Resolver factory accepts an optional `dataSource` option, but contributes **nothing** when `dataSource` is omitted. The model never sees a tool whose only behavior would be a missing-data-source error. `nexum-ai` does not ship a built-in `SpreadsheetDataSourcePort` implementation; implement `inspect` and `sample` over your workbook storage before enabling `spreadsheet_*` tools. The internal Test Workbench wires attachment, CSV, JSON and document resolvers and reads parsed XLSX content through the built-in attachment tools.
- **Explicit and side-effect free**: importing a subpath or constructing a Resolver never mutates any Runtime or Session catalog. For custom resolvers, import `createNexumToolResolverChain`, `NexumToolResolver` and `NexumToolResolveContext` from `nexum-ai/core/tools` (or `nexum-ai/core`), or use `createNexumFunctionCallingToolResolver` from `nexum-ai/function-calling/resolver`, which wraps a Function Calling group into a Resolver and also accepts `priority` and an `executable` switch.

## Built-in groups and default base tools

Built-in groups include `attachment.readonly`, `dataset.csv`, `dataset.json`, `document.readonly`, `spreadsheet.readonly`, `filesystem`, `browser.readonly`, `shell`, and `orchestration`. The package no longer publishes the duplicate Git, Web, or legacy Workspace groups; this does not remove the separate `nexum-ai/web` Runtime.

The `filesystem` group is read-only and exposes `filesystem_read`, `filesystem_list` and `filesystem_search` so it does not collide with Application's default file tools. The Application Runtime's default Session tool catalog separately provides `read`, `write`, `delete`, `list` and `search` inside the Session workspace behind Host Port and Permission Policy checks (`read`/`list`/`search` map to `read` permission, `write`/`delete` to `write` permission). Legacy `edit` remains accepted as a compatibility execution alias and is not exposed in the default model catalog.

Tool definitions and results are protocol-serializable, and implementations receive abstract capability Ports rather than concrete filesystems, databases, HTTP clients, or model SDKs.

## Group registration vs Resolver Chain and name precedence

Hosts can also pre-register Function Calling groups for a Session with `runtime.sessionToolRuntime.registerToolGroup(sessionID, group)` and install a Session-scoped visibility filter with `runtime.sessionToolRuntime.setToolGroupVisibilityResolver(...)`. That visibility filter only applies to pre-registered Function Calling groups; bindings produced by the Resolver Chain carry their own executors and are not filtered by Group visibility.

When names collide, Skill-declared Session Tools keep their existing precedence over host global tools, and **host global built-in tools take precedence over Function Calling Group or Resolver tools with the same name**. For example, when the host configures built-in `attachment_search` and `attachment_read`, their schema and execution port stay fixed even after `createAttachmentToolResolver` starts matching ready attachments; non-colliding Resolver tools such as `attachment_list` and `attachment_status` are still added.

CSV tools expose bounded `csv_inspect`, `csv_sample`, `csv_query`, and `csv_aggregate` operations. They accept structured columns, filters, pagination cursors, and measures; arbitrary SQL is not accepted. Large attachments remain in the Session-scoped attachment workspace and are read on demand with bounded results.

Repository checks: `bun test --cwd packages/nexum-function-calling` and `bun run --cwd packages/nexum-function-calling typecheck`.

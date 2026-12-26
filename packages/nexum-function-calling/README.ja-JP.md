# Nexum Function Calling

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [Español](README.es.md) · 日本語 · [한국어](README.ko-KR.md) · [Português (Brasil)](README.pt-BR.md)

Function Calling は単一の公開パッケージ `nexum-ai` から公開され、独立した公開 `@nexum/*` パッケージではありません。

```bash
npm install nexum-ai
```

安定した subpath からプロトコル優先の Registry またはビルド済み Group をインポートします：

```ts
import { createNexumToolRegistry } from "nexum-ai/function-calling"
import { createCsvTools } from "nexum-ai/function-calling/csv"
import { createFilesystemTools } from "nexum-ai/function-calling/filesystem"

const registry = createNexumToolRegistry({ sessionID: "session-1", capabilities: ["csv.read"] })
registry.registerGroup(createCsvTools(csvDataSource))
registry.registerGroup(createFilesystemTools(filesystemDataSource))
```

## 添付ファイルに応じたオンデマンドツール（Tool Resolver Chain）

Function Calling は添付ファイルのメタデータに基づいてツールを必要なときだけ提供する Resolver Factory を備えています。Runtime 作成時の `NexumRuntimeOptions.toolResolvers` に渡すか、後から `runtime.registerToolResolver(...)` で登録します：

```ts
import { createCsvToolResolver } from "nexum-ai/function-calling/csv"
import { createPdfToolResolver } from "nexum-ai/function-calling/document"
import { createSpreadsheetToolResolver } from "nexum-ai/function-calling/spreadsheet"

runtime.registerToolResolver(createCsvToolResolver({ dataSource: csvDataSource }))
runtime.registerToolResolver(createPdfToolResolver({ dataSource: documentDataSource }))
runtime.registerToolResolver(createSpreadsheetToolResolver({ dataSource: spreadsheetDataSource }))
```

他の Factory も同じ subpath 規則です。`createAttachmentToolResolver` は `nexum-ai/function-calling/attachment`、`createJsonToolResolver` は `nexum-ai/function-calling/json` にあります。`createDocumentToolResolver`（`nexum-ai/function-calling/document`）は PDF・DOC・DOCX・TXT・Markdown を対象とし、`createPdfToolResolver` は PDF のみを対象とします。

解決のルール：

- **リクエストごと・Session ごとに解決**：各モデルリクエストの前に Runtime が登録済み Resolver を実行し、一致した binding だけをその Session に公開します。添付コンテキストには先頭ドット付きの `extension`（例：`.csv`）、`mime`、`sizeBytes`、`status`、スカラー `metadata`（`receivedBytes`、`entryCount`、`errorCode`）が含まれ、`permissions` と `parser` はホストが `toolContext` を渡した場合に利用できます。ビルド済み Factory は `status === "ready"` の添付だけを対象とします。
- **定義と実行のバインディング**：各 contribution はシリアライズ可能な Tool 定義と `execute` を結び付けます。Core の Resolver Chain は不正な binding（名前または `execute` 欠如）を除外し、`resolution.failures` に `errorCode: "invalid_contribution"` として報告します。
- **データソース未設定なら公開しない**：すべてのビルド済み Factory の `dataSource` は省略可能ですが、省略時は空配列を返します。実行しても「データソース未設定」にしかならないツールがモデルに見えることはありません。`nexum-ai` は `SpreadsheetDataSourcePort` の標準実装を提供しないため、`spreadsheet_*` を使う場合はホスト側でワークブックストレージ上に `inspect` と `sample` を実装してください。内部 Test Workbench は attachment・CSV・JSON・document の 4 種類の Resolver を登録し、XLSX は Server 解析後の内容を組み込みの添付ツールで読み取ります。
- **明示的な登録・副作用なし**：subpath のインポートや Resolver の生成だけで Runtime や Session のカタログが変更されることはありません。カスタム Resolver には `nexum-ai/core/tools`（または `nexum-ai/core`）の `createNexumToolResolverChain`、`NexumToolResolver`、`NexumToolResolveContext` を使うか、`nexum-ai/function-calling/resolver` の `createNexumFunctionCallingToolResolver` で既存 Group を包む方法（`priority` と `executable` フラグ対応）があります。

## 組み込み Group とデフォルト基本ツール

組み込み Group は `attachment.readonly`、`dataset.csv`、`dataset.json`、`document.readonly`、`spreadsheet.readonly`、`filesystem`、`browser.readonly`、`shell`、`orchestration` です。重複する Git・Web・旧 Workspace Group は公開されなくなりました（独立した `nexum-ai/web` Runtime には影響しません）。

`filesystem` Group は読み取り専用で `filesystem_read`、`filesystem_list`、`filesystem_search` を公開するため、Application のデフォルトファイルツールと名前が衝突しません。Application Runtime のデフォルト Session カタログは別途 `read`、`write`、`delete`、`list`、`search` を Session ワークスペース内に限定して提供し、Host Port と Permission Policy を通します（`read`/`list`/`search` は `read` 権限、`write`/`delete` は `write` 権限に対応）。旧 `edit` は互換性のための実行エイリアスとしてのみ残り、デフォルトのモデルカタログには含まれません。

Tool の定義と結果はプロトコル的にシリアライズ可能で、実装は具体的なファイルシステムや DB、HTTP クライアント、モデル SDK ではなく抽象 capability Port を受け取ります。

## Group の事前登録・可視性フィルターと同名の優先順位

ホストは `runtime.sessionToolRuntime.registerToolGroup(sessionID, group)` で特定 Session に Group を事前登録し、`runtime.sessionToolRuntime.setToolGroupVisibilityResolver(...)` で Session 単位の Group 可視性フィルターを設定することもできます。このフィルターが適用されるのは事前登録した Function Calling Group のみで、Resolver Chain が生成する binding は独自の executor を持ち、この Group フィルターを通りません。

名前が衝突した場合、Skill が宣言する Session Tool は従来どおりグローバル Tool より優先され、**ホストのグローバル組み込み Tool は同名の Function Calling Group や Resolver の Tool より優先されます**。たとえば組み込みの `attachment_search` と `attachment_read` が設定されている場合、`createAttachmentToolResolver` が ready 添付にマッチし始めても、この 2 つの schema と実行経路は変わりません。衝突しない `attachment_list` や `attachment_status` などの Resolver Tool は通常どおり追加されます。

CSV は `csv_inspect`、`csv_sample`、`csv_query`、`csv_aggregate` を有界の範囲で提供します。構造化された列・フィルター・ページネーションカーソル・集計 measures のみを受け付け、任意の SQL は実行しません。大きな添付は Session 単位の添付ワークスペースに残り、有界の結果として必要に応じて読み取られます。

リポジトリ内の検証：`bun test --cwd packages/nexum-function-calling` と `bun run --cwd packages/nexum-function-calling typecheck`。

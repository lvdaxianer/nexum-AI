# `nexum-ai/function-calling`

[English](nexum-function-calling.md) · [简体中文](nexum-function-calling.zh-CN.md) · [繁體中文](nexum-function-calling.zh-TW.md) · [Español](nexum-function-calling.es.md) · 日本語 · [한국어](nexum-function-calling.ko-KR.md) · [Português (Brasil)](nexum-function-calling.pt-BR.md)

`npm install nexum-ai` でインストールします。`@nexum/function-calling` はリポジトリ内部の workspace パッケージ名であり、個別の公開 npm パッケージではありません。

## 責務と境界

プロトコル的にシリアライズ可能な Tool 定義、明示的な Registry、抽象 capability Port、ビルド済み Tool Group を提供します。実行時依存は `@nexum/core` と `@nexum/protocol` のみで、実装は抽象 Port のみを使います。subpath のインポートや Resolver の生成だけでカタログは変更されません。Git・Web・旧 Workspace の Group/subpath は公開されません（独立した `nexum-ai/web` には影響しません）。

## 公開 subpath 一覧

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

## ビルド済み Group と基本ファイルツール

Group ID：`attachment.readonly`、`dataset.csv`、`dataset.json`、`document.readonly`、`spreadsheet.readonly`、`filesystem`（読み取り専用 `filesystem_read`、`filesystem_list`、`filesystem_search`）、`browser.readonly`、`shell`、`orchestration`。Application は別途デフォルトの `read`、`write`、`delete`、`list`、`search` を提供します（`edit` は互換実行エイリアスのみ）。

## Tool Resolver Chain によるオンデマンド読み込み

`attachment`、`csv`、`json`、`document`、`spreadsheet` 各 subpath の Factory は `NexumToolResolver` を返します：
- **明示的登録**：`NexumRuntimeOptions.toolResolvers` または `runtime.registerToolResolver(...)` に渡します。
- **リクエストごとに Session 単位で解決**：コンテキストには Session ID と添付メタデータ（ドット付き `extension` 例 `.csv`、`mime`、`sizeBytes`、`status`、スカラー `metadata`）が入り、ビルド済み Factory は `status === "ready"` のみにマッチします。
- **実行可能なツールのみ公開**：`dataSource` 未設定の Factory は空を返します。Core は不正な binding を除外し `invalid_contribution` を報告します。`nexum-ai` に `SpreadsheetDataSourcePort` の標準実装はないため、spreadsheet ツールにはホスト提供のデータソースが必要です。
- **カスタム Resolver**：`nexum-ai/core`（または `nexum-ai/core/tools`）の抽象や `nexum-ai/function-calling/resolver` の `createNexumFunctionCallingToolResolver` を使います。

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


## 組み合わせ・可視性フィルター・同名の優先順位

`setToolGroupVisibilityResolver(...)` は `registerToolGroup` で事前登録した Group のみを対象とし、Resolver Chain のツールは対象外です。Skill の Session Tool はグローバルより優先され、ホストのグローバル組み込みツール（`attachment_search`、`attachment_read` など）は同名の Function Calling Group/Resolver ツールより優先されるため、スキーマが添付状態で変わることはありません。

## 検証（リポジトリ開発）

`bun test --cwd packages/nexum-function-calling` · `bun run --cwd packages/nexum-function-calling typecheck`
詳細は[パッケージ README](../../packages/nexum-function-calling/README.ja-JP.md)を参照してください。

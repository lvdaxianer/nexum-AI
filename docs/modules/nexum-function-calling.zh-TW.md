# `nexum-ai/function-calling`

[English](nexum-function-calling.md) · [简体中文](nexum-function-calling.zh-CN.md) · 繁體中文 · [Español](nexum-function-calling.es.md) · [日本語](nexum-function-calling.ja-JP.md) · [한국어](nexum-function-calling.ko-KR.md) · [Português (Brasil)](nexum-function-calling.pt-BR.md)

安裝方式：`npm install nexum-ai`。`@nexum/function-calling` 是倉庫內部 workspace 套件名稱，不是單獨發佈的公開 npm 套件。

## 職責與邊界

提供協議可序列化的 Tool 定義、明確 Registry、抽象 capability Port 與預製 Tool Group。執行依賴只有 `@nexum/core` 與 `@nexum/protocol`；實作只呼叫抽象 Port。匯入任何 subpath 或建立 Resolver 實例都不會修改 Runtime 或 Session 目錄。不再發佈 Git、Web 與舊 Workspace Group/subpath（不影響 `nexum-ai/web`）。

## 公共 subpath 清單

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

## 預製 Group 與基礎檔案工具

預製 Group ID：`attachment.readonly`、`dataset.csv`、`dataset.json`、`document.readonly`、`spreadsheet.readonly`、`filesystem`（唯讀 `filesystem_read`、`filesystem_list`、`filesystem_search`）、`browser.readonly`、`shell` 與 `orchestration`。Application Runtime 另行預設提供 `read`、`write`、`delete`、`list`、`search`（Session 工作區範圍內；`edit` 僅為相容執行別名）。

## 用 Tool Resolver Chain 按需載入工具

`attachment`、`csv`、`json`、`document`、`spreadsheet` 子路徑匯出的 Factory 回傳 `NexumToolResolver`：
- **明確註冊**：傳入 `NexumRuntimeOptions.toolResolvers` 或呼叫 `runtime.registerToolResolver(...)`。
- **每次模型請求前按 Session 獨立解析**：上下文包含 Session ID 與附件元資料（帶點 `extension` 如 `.csv`、`mime`、`sizeBytes`、`status`、純量 `metadata`）；預製 Factory 只比對 `status === "ready"` 附件。
- **只暴露可執行工具**：未設定 `dataSource` 的預製 Factory 不回傳任何工具；Core 剔除無效 binding 並回報 `invalid_contribution`。`nexum-ai` 未內建 `SpreadsheetDataSourcePort` 實作，spreadsheet 工具需由宿主提供資料源。
- **自訂 Resolver**：使用 `nexum-ai/core`（或 `nexum-ai/core/tools`）的抽象，或 `nexum-ai/function-calling/resolver` 的 `createNexumFunctionCallingToolResolver`。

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


## 組合、可見性過濾與同名優先級

`setToolGroupVisibilityResolver(...)` 只過濾 `registerToolGroup` 預註冊的 Group，不過濾 Resolver Chain 工具。Skill Session Tool 優先於宿主全域工具；宿主全域內建工具（如 `attachment_search`、`attachment_read`）優先於同名 FC Group/Resolver 工具，schema 不隨附件狀態改變。

## 驗證（倉庫內開發）

`bun test --cwd packages/nexum-function-calling` · `bun run --cwd packages/nexum-function-calling typecheck`
完整說明見[套件 README](../../packages/nexum-function-calling/README.zh-TW.md)。

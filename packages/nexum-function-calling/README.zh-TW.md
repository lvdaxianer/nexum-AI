# Nexum Function Calling

[English](README.md) · [简体中文](README.zh-CN.md) · 繁體中文 · [Español](README.es.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Português (Brasil)](README.pt-BR.md)

Function Calling 透過單一公共套件 `nexum-ai` 發佈，不單獨發佈公開的 `@nexum/*` 套件。

```bash
npm install nexum-ai
```

從穩定的 subpath 匯入協議優先的 Registry 或預製 Group：

```ts
import { createNexumToolRegistry } from "nexum-ai/function-calling"
import { createCsvTools } from "nexum-ai/function-calling/csv"
import { createFilesystemTools } from "nexum-ai/function-calling/filesystem"

const registry = createNexumToolRegistry({ sessionID: "session-1", capabilities: ["csv.read"] })
registry.registerGroup(createCsvTools(csvDataSource))
registry.registerGroup(createFilesystemTools(filesystemDataSource))
```

## 依附件按需載入工具（Tool Resolver Chain）

Function Calling 提供一組 Resolver Factory，根據附件中繼資料按需貢獻工具。可在建立 Runtime 時透過 `NexumRuntimeOptions.toolResolvers` 傳入，或之後呼叫 `runtime.registerToolResolver(...)` 註冊：

```ts
import { createCsvToolResolver } from "nexum-ai/function-calling/csv"
import { createPdfToolResolver } from "nexum-ai/function-calling/document"
import { createSpreadsheetToolResolver } from "nexum-ai/function-calling/spreadsheet"

runtime.registerToolResolver(createCsvToolResolver({ dataSource: csvDataSource }))
runtime.registerToolResolver(createPdfToolResolver({ dataSource: documentDataSource }))
runtime.registerToolResolver(createSpreadsheetToolResolver({ dataSource: spreadsheetDataSource }))
```

其他 Factory 遵循相同 subpath 規則：`createAttachmentToolResolver` 位於 `nexum-ai/function-calling/attachment`，`createJsonToolResolver` 位於 `nexum-ai/function-calling/json`；`createDocumentToolResolver`（`nexum-ai/function-calling/document`）比對 PDF、DOC、DOCX、TXT 與 Markdown，而 `createPdfToolResolver` 只比對 PDF。

運作規則：

- **每次請求、每個 Session 獨立解析**：每次模型請求前，Runtime 執行已註冊的 Resolver，只把符合條件的 binding 暴露給該 Session。附件上下文包含帶點號的 `extension`（如 `.csv`）、`mime`、`sizeBytes`、`status` 與純量 `metadata`（`receivedBytes`、`entryCount`、`errorCode`）；`permissions` 與 `parser` 欄位在宿主額外傳入 `toolContext` 時提供。預製 Factory 只比對 `status === "ready"` 的附件。
- **定義與執行器綁定**：每個 contribution 將可序列化的 Tool 定義與 `execute` 綁在一起。Core 的 Resolver Chain 會剔除無效 binding（缺少名稱或 `execute` 函式），並在 `resolution.failures` 回報 `errorCode: "invalid_contribution"`。
- **未設定資料來源就不貢獻工具**：所有預製 Factory 的 `dataSource` 雖為選填，但省略時 Resolver 一律回傳空陣列，模型不會看到執行時只會報「未設定資料來源」的工具。`nexum-ai` 本身未內建 `SpreadsheetDataSourcePort` 實作；若要啟用 `spreadsheet_*` 工具，宿主需在自己的工作簿儲存層實作 `inspect` 與 `sample`。內部測試工作台註冊了附件、CSV、JSON 與文件四類 Resolver，XLSX 內容由 Server 解析後透過內建附件工具讀取。
- **明確註冊、無副作用**：匯入 subpath 或建立 Resolver 實例不會修改任何 Runtime 或 Session 工具目錄。自訂 Resolver 可從 `nexum-ai/core/tools`（或 `nexum-ai/core`）匯入 `createNexumToolResolverChain`、`NexumToolResolver` 與 `NexumToolResolveContext`，或使用 `nexum-ai/function-calling/resolver` 的 `createNexumFunctionCallingToolResolver` 包裝現有 Group（支援 `priority` 與 `executable` 開關）。

## 內建 Group 與預設基礎工具

內建 Group 包括 `attachment.readonly`、`dataset.csv`、`dataset.json`、`document.readonly`、`spreadsheet.readonly`、`filesystem`、`browser.readonly`、`shell` 與 `orchestration`。公共套件不再發佈重複的 Git、Web 或舊 Workspace Group；這不影響獨立的 `nexum-ai/web` Runtime。

`filesystem` Group 為唯讀，工具名為 `filesystem_read`、`filesystem_list`、`filesystem_search`，不會與 Application 預設檔案工具衝突。Application Runtime 的預設 Session 工具目錄另行提供 `read`、`write`、`delete`、`list`、`search`，範圍限定在 Session 工作目錄內，並受 Host Port 與 Permission Policy 約束（`read`/`list`/`search` 對應 `read` 權限，`write`/`delete` 對應 `write` 權限）。舊 `edit` 僅保留為相容執行別名，不再出現在預設模型目錄中。

Tool 定義與結果遵循可序列化協議；實作只接收抽象 capability Port，不直接依賴檔案系統、資料庫、HTTP 用戶端或模型 SDK。

## Group 預註冊、可見性過濾與同名優先級

宿主也可透過 `runtime.sessionToolRuntime.registerToolGroup(sessionID, group)` 為指定 Session 預註冊 Group，並用 `runtime.sessionToolRuntime.setToolGroupVisibilityResolver(...)` 設定 Session 級 Group 可見性過濾。該過濾器只作用於預註冊的 Function Calling Group；Resolver Chain 產出的 binding 自帶執行器，不經過 Group 可見性過濾。

同名衝突時，Skill 宣告的 Session Tool 維持原有優先於全域工具的規則，且**宿主全域內建工具優先於同名的 Function Calling Group 或 Resolver 工具**。例如宿主設定了內建 `attachment_search` 與 `attachment_read` 時，即使 `createAttachmentToolResolver` 開始比對 ready 附件，這兩個工具的參數 schema 與執行入口也保持不變；不衝突的 `attachment_list`、`attachment_status` 等工具仍會正常加入目錄。

CSV 提供有界的 `csv_inspect`、`csv_sample`、`csv_query`、`csv_aggregate`，只接受結構化欄位、過濾條件、分頁游標與聚合 measures，不接受任意 SQL。大型附件保留在 Session 級附件工作區，以有界結果按需讀取。

倉庫內驗證：`bun test --cwd packages/nexum-function-calling` 與 `bun run --cwd packages/nexum-function-calling typecheck`。

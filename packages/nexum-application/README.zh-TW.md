# Nexum application — Runtime 組合
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · 繁體中文
本 README 說明 Nexum 的Runtime 組合。此套件維持清楚的公開邊界，可與 Nexum 其他 Runtime 層組合使用。
## 安裝

```bash
npm install nexum-ai
```
## 功能說明

本 README 說明 Nexum 的Runtime 組合。此套件維持清楚的公開邊界，可與 Nexum 其他 Runtime 層組合使用。

程式碼範例與協議/API 名稱維持原樣，方便直接複製使用。
## 範例

```ts
import { createEmbeddedRuntime } from "nexum-ai/application"
import type { ModelPort } from "nexum-ai/core"

declare const model: ModelPort
const runtime = createEmbeddedRuntime({ model, defaultAgentMode: "plan" })
const session = await runtime.sessionService.create({
  directory: process.cwd(),
  name: "demo",
  mode: "build",
})
await runtime.codingLoop.run({ sessionID: session.sessionID, text: "检查当前项目" })
```
## 完整參考

完整章節、參數與邊界說明請參閱 [README.md](README.md).


## Plugin 模型串流

Plugin 的模型服務提供 `NexumPluginModelPort.stream`，回傳協定中立的非同步增量：`reasoning`、`text` 與 `completed`。需要完整可觀測性的 Plugin 應消費 `stream`；`complete` 保留作為既有整合的便利收集器。宿主會轉發 Provider 回傳的真實非空 reasoning 增量，並將 `plugin.model.*` 事件發布到與主 Agent 共用的 Session 事件流。Plugin 不得用自行產生的摘要取代 Provider reasoning。

若 Provider 沒有回傳 reasoning 增量，宿主會發布 `plugin.model.reasoning.unavailable`，不會虛構思考過程。UI 透過 `plugin.model.*` 事件類型和 `data.pluginID`，即可把 Plugin 推理與主 Agent 事件放在同一頁面展示，不需要新增抽屜或傳輸通道。

相關連結

- [README.md](../../README.md)
- [README.md](../../docs/README.zh-TW.md)
- [nexum.md](../../apis/nexum.zh-TW.md)
- [nexum-application.md](../../docs/modules/nexum-application.zh-TW.md)
- [session-tool-runtime.md](../../docs/examples/session-tool-runtime.zh-TW.md)
- [plugin-integration.md](../../docs/capabilities/plugin-integration.zh-TW.md)
- [plugins.md](../../docs/capabilities/plugins.zh-TW.md)
## 檔案附件

支援副檔名：.txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum 支援文字、設定、原始碼、Markdown、CSV、DOC/DOCX、PDF，以及 ZIP、TAR、TAR.GZ、TGZ 壓縮檔。ChatSurface 只有在檔案不超過 64 KiB 且估算內容不超過 8,000 Token 時才會內嵌正文；圖片仍以有大小上限的內嵌多模態附件傳送。

較大的檔案會上傳到 Runtime 管理、按 Session 隔離且與專案 workspace 分離的附件 workspace。上傳採用約 8 MiB 的可恢復二進位分塊、冪等鍵、校驗和驗證與狀態輪詢。Prompt 只攜帶附件引用，不攜帶大量 Base64，也不暴露伺服器絕對路徑。

模型按需透過有界詞法搜尋和檔案/行範圍讀取檢索資源；結果附帶來源中繼資料並受大小上限約束，不會自動把完整檔案放入上下文。目前不支援 OCR、RAR、7z、加密壓縮檔或遞迴解析巢狀壓縮檔。
## 工具與按需載入

- **預設工作區工具**：Application 預設提供 `read`、`write`、`delete`、`list`、`search`，限定在 Session 工作目錄內並受 Host Port 與 Permission Policy 約束（`read`/`list`/`search` 對應 `read` 權限，`write`/`delete` 對應 `write` 權限）。舊 `edit` 僅保留為相容執行別名。
- **附件中繼資料按需工具**：將 `toolResolvers` 傳給 `NexumRuntimeOptions` 或呼叫 `runtime.registerToolResolver(...)`，註冊 `nexum-ai/function-calling/...` 的 `createCsvToolResolver` 等 Factory。Runtime 在每次模型請求前依附件元資料解析出 Session 隔離的目錄，匯入套件本身不注入工具。
- **執行器與同名優先級**：未設定 `dataSource` 的 Factory 不貢獻任何工具。宿主全域內建工具名（如 `attachment_search`/`attachment_read`）優先於同名 FC Group/Resolver 工具，schema 不隨附件狀態切換；Skill Session Tool 仍優先於全域工具。詳見 [Function Calling 指南](../../packages/nexum-function-calling/README.zh-TW.md)。

## License
MIT

## 1.4.0 新增與變更能力

- `NexumRuntimeOptions.browser` 為顯式可選配置：`adapterRegistry` + `adapterSelection` 選擇 normalized Adapter，`passthrough` 按 `serverID` 與 `scope` 過濾 MCP 工具，兩者共用單一 MCP Registry。只有 Adapter 同時宣告 `browser.navigate` 與 `browser.observe` 才暴露 `browser_inspect_batch`。
- 編排快照投影為 `NexumOrchestrationState` 並以指紋去重發布 `orchestration.task.updated`（`{ planID, task, progress }`），附依賴阻塞傳遞與安全 `activity`/`failureCode` 摘要。

[Browser Runtime](../../docs/capabilities/browser.zh-TW.md)

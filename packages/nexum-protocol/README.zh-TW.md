# Nexum protocol — 版本化資料與事件契約
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · 繁體中文
本 README 說明 Nexum 的版本化資料與事件契約。此套件維持清楚的公開邊界，可與 Nexum 其他 Runtime 層組合使用。
## 安裝

```bash
npm install nexum-ai
```
## 功能說明

本 README 說明 Nexum 的版本化資料與事件契約。此套件維持清楚的公開邊界，可與 Nexum 其他 Runtime 層組合使用。

程式碼範例與協議/API 名稱維持原樣，方便直接複製使用。
## 範例

```ts
import { NEXUM_API_PREFIX, NEXUM_PROTOCOL_VERSION, type NexumEvent } from "nexum-ai/protocol"

console.log(NEXUM_PROTOCOL_VERSION, NEXUM_API_PREFIX)
function consume(event: NexumEvent) { /* 按事件类型更新 UI */ }
```
## 完整參考

完整章節、參數與邊界說明請參閱 [README.md](README.md).


## Plugin 模型推理協定

`nexum.plugin-model.v1` 定義 Plugin 呼叫模型時如何暴露 Provider 的真實串流。宿主必須將 Provider 回傳的非空 reasoning 增量原樣發布為 `plugin.model.reasoning`，不得用宿主摘要取代，也不得在 Provider 沒有回傳 reasoning 時虛構思考過程。

生命週期為 `plugin.model.started`、零個或多個 `plugin.model.reasoning`/`plugin.model.text`，最後是 `plugin.model.completed` 或 `plugin.model.failed`。若本次沒有收到 reasoning 增量，宿主發布 `plugin.model.reasoning.unavailable`，並帶有 `reason: "not_returned"`。每個事件都包含 `pluginID` 和 `invocationID`；`runID`、`executionID` 用於關聯父級 Loop。

這些事件重用 Session 既有事件流和 SSE 介面。客戶端可以將它們與主 Agent 事件放在同一頁面，透過 `plugin.model.*` 類型及 `data.pluginID` 區分，不需要新增傳輸通道。

相關連結

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-protocol.md](../../docs/modules/nexum-protocol.md)
## 檔案附件

支援副檔名：.txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum 支援文字、設定、原始碼、Markdown、CSV、DOC/DOCX、PDF，以及 ZIP、TAR、TAR.GZ、TGZ 壓縮檔。ChatSurface 只有在檔案不超過 64 KiB 且估算內容不超過 8,000 Token 時才會內嵌正文；圖片仍以有大小上限的內嵌多模態附件傳送。

較大的檔案會上傳到 Runtime 管理、按 Session 隔離且與專案 workspace 分離的附件 workspace。上傳採用約 8 MiB 的可恢復二進位分塊、冪等鍵、校驗和驗證與狀態輪詢。Prompt 只攜帶附件引用，不攜帶大量 Base64，也不暴露伺服器絕對路徑。

模型按需透過有界詞法搜尋和檔案/行範圍讀取檢索資源；結果附帶來源中繼資料並受大小上限約束，不會自動把完整檔案放入上下文。目前不支援 OCR、RAR、7z、加密壓縮檔或遞迴解析巢狀壓縮檔。
## License
MIT

## 1.4.0 新增與變更能力

- `NexumProtocolError` 為不依賴 Core 的公開錯誤 DTO（`code`、`type`、`message`、`retryable`、`recoverable`、`recoveryAction`、`phase`、`fingerprint`、`diagnostics` 與鏈路 ID）。`NexumErrorPayload` 保留 `errorCode` 並增加可選 `error`。
- `NexumRunTerminalEventData` 與 `NexumRunSettledEventData` 提供 `error` 與 `continuationAvailable`；`session.recovery.pending` 支援 `recovery: "goal_supervisor"`。
- `orchestration.task.updated` 對應 `NexumOrchestrationTaskUpdatedEventData`（`planID`、`task`、`progress`），並匯出 Browser 與 `BrowserInspectBatch*` 型別。

[Browser Runtime](../../docs/capabilities/browser.zh-TW.md)

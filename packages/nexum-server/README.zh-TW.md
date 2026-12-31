# Nexum server — HTTP/SSE Runtime Server
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · 繁體中文
本 README 說明 Nexum 的HTTP/SSE Runtime Server。此套件維持清楚的公開邊界，可與 Nexum 其他 Runtime 層組合使用。
## 安裝

```bash
npm install nexum-ai
```
## 功能說明

本 README 說明 Nexum 的HTTP/SSE Runtime Server。此套件維持清楚的公開邊界，可與 Nexum 其他 Runtime 層組合使用。

程式碼範例與協議/API 名稱維持原樣，方便直接複製使用。
## 範例

```ts
import { createSqliteRuntime } from "nexum-ai/application"
import { startNexumServer } from "nexum-ai/server"

const runtime = await createSqliteRuntime({ databasePath: ".nexum-ai/nexum.db" })
const server = await startNexumServer({ runtime, port: 4097 })
console.log(server.url)
```
## 完整參考

完整章節、參數與邊界說明請參閱 [README.md](README.md).


相關連結

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-server.md](../../docs/modules/nexum-server.md)
## 檔案附件

支援副檔名：.txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum 支援文字、設定、原始碼、Markdown、CSV、DOC/DOCX、PDF，以及 ZIP、TAR、TAR.GZ、TGZ 壓縮檔。ChatSurface 只有在檔案不超過 64 KiB 且估算內容不超過 8,000 Token 時才會內嵌正文；圖片仍以有大小上限的內嵌多模態附件傳送。

較大的檔案會上傳到 Runtime 管理、按 Session 隔離且與專案 workspace 分離的附件 workspace。上傳採用約 8 MiB 的可恢復二進位分塊、冪等鍵、校驗和驗證與狀態輪詢。Prompt 只攜帶附件引用，不攜帶大量 Base64，也不暴露伺服器絕對路徑。

模型按需透過有界詞法搜尋和檔案/行範圍讀取檢索資源；結果附帶來源中繼資料並受大小上限約束，不會自動把完整檔案放入上下文。目前不支援 OCR、RAR、7z、加密壓縮檔或遞迴解析巢狀壓縮檔。
## License
MIT

## 1.4.0 新增與變更能力

- Browser 控制路由位於 `/api/experimental/nexum/session/:sessionID/browser`（Session CRUD/關閉、Page 建立、`observe`/`action`、`artifacts`）。未設定 Browser 回傳 `503` `NEXUM_BROWSER_UNAVAILABLE`，越權回傳 `403` `NEXUM_BROWSER_OWNERSHIP_DENIED`。
- HTTP 錯誤主體保留 `errorCode`、`message`、`traceId`，並在有底層原因時附上 `toNexumErrorInfo` 產生的 `error`。
- Session SSE 發布去重後的 `orchestration.task.updated` 與含 `continuationAvailable` 的終態事件。

[Browser Runtime](../../docs/capabilities/browser.zh-TW.md)

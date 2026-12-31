# Nexum chat-Surface — 可嵌入的 ChatSurface UI
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · 繁體中文
本 README 說明 Nexum 的可嵌入的 ChatSurface UI。此套件維持清楚的公開邊界，可與 Nexum 其他 Runtime 層組合使用。
## 安裝

```bash
npm install nexum-ai
```
## 功能說明

本 README 說明 Nexum 的可嵌入的 ChatSurface UI。此套件維持清楚的公開邊界，可與 Nexum 其他 Runtime 層組合使用。

程式碼範例與協議/API 名稱維持原樣，方便直接複製使用。
## 範例

```ts
import type { ChatSurfaceProps } from "nexum-ai/chat-surface"
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"
```

```tsx
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"

export function ChatPanel(props: { sessionID: string; apiBaseUrl: string }) {
  return <ChatSurface sessionID={props.sessionID} client={{ baseUrl: props.apiBaseUrl }} locale="en-US" theme="light" title="Nexum Chat" showHeader={false} />
}
```
## Plugin 模型推理協議

ChatSurface 與主要 Agent 共用同一條 Session SSE 事件流接收 Plugin 模型事件。前端會原樣保留模型提供的推理 `delta`，不會摘要、改寫或捏造推理內容；收到 `plugin.model.reasoning.unavailable` 時，不會顯示虛假的思考內容。

前端協議由 `nexum-ai/chat-surface` 公開匯出：

```ts
import { CHAT_PLUGIN_MODEL_EVENT_TYPES, readChatPluginModelEvent } from "nexum-ai/chat-surface"
```

`plugin.model.started` 會建立暫時的 Plugin 狀態；連續的 `plugin.model.reasoning` 依 `invocationID` 原樣追加；`plugin.model.completed` 或 `plugin.model.failed` 只會結束對應呼叫。`ChatItem.pluginID` 與 `ChatItem.pluginInvocationID` 用來識別來源，Plugin 推理直接顯示在現有訊息時間線，不需要新增抽屜或改變頁面布局。

## 完整參考

完整章節、參數與邊界說明請參閱 [README.md](README.md).


相關連結

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-chat-surface.md](../../docs/modules/nexum-chat-surface.md)
## 檔案附件

支援副檔名：.txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum 支援文字、設定、原始碼、Markdown、CSV、DOC/DOCX、PDF，以及 ZIP、TAR、TAR.GZ、TGZ 壓縮檔。ChatSurface 只有在檔案不超過 64 KiB 且估算內容不超過 8,000 Token 時才會內嵌正文；圖片仍以有大小上限的內嵌多模態附件傳送。

較大的檔案會上傳到 Runtime 管理、按 Session 隔離且與專案 workspace 分離的附件 workspace。上傳採用約 8 MiB 的可恢復二進位分塊、冪等鍵、校驗和驗證與狀態輪詢。Prompt 只攜帶附件引用，不攜帶大量 Base64，也不暴露伺服器絕對路徑。

模型按需透過有界詞法搜尋和檔案/行範圍讀取檢索資源；結果附帶來源中繼資料並受大小上限約束，不會自動把完整檔案放入上下文。目前不支援 OCR、RAR、7z、加密壓縮檔或遞迴解析巢狀壓縮檔。
## License
MIT

## 1.4.0 新增與變更能力

- **任務進度看板**：消費 `orchestration.task.updated` 顯示進度條、計數、圖例、依賴、活動與 `failureCode`；無編排計畫時回退顯示直接子代理進度。
- **確定性合併**：忽略較舊 `updatedAt` 快照、保留任務終態、重新計算計數，畸形事件不影響聊天。
- **結果與錯誤**：依 `continuationAvailable` 區分可/不可續跑失敗，呈現 `goal_supervisor` 狀態與 `goalVerified === true` 完成，不可續跑終態凍結計時並去重終態通知，同時改善向上滾動閃爍。

[Browser Runtime](../../docs/capabilities/browser.zh-TW.md)

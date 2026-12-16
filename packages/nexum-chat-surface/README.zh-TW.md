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
## License
MIT

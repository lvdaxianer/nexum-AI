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
## License
MIT

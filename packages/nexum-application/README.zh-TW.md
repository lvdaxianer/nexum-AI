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
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-application.md](../../docs/modules/nexum-application.md)
- [session-tool-runtime.md](../../docs/zh-CN/examples/session-tool-runtime.md)
- [plugin-integration.md](../../docs/zh-CN/capabilities/plugin-integration.md)
- [plugins.md](../../docs/capabilities/plugins.md)
## License
MIT

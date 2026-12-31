# Browser Runtime

[English](browser.md) · [简体中文](browser.zh-CN.md) · 繁體中文 · [Español](browser.es.md) · [日本語](browser.ja-JP.md) · [한국어](browser.ko-KR.md) · [Português (Brasil)](browser.pt-BR.md)

Browser 是 Nexum 的可選模組，由 Core Browser Contract、Application Runtime/Tool Catalog 與 Integrations Adapter 組成。未設定 `browser` 時，Runtime 不建立 Browser Session、Browser Tool 或額外 MCP 連線。所有 MCP-backed Browser Adapter 與 Passthrough 共用 Application 注入的同一個 MCP Registry。

## Normalized 模式

`normalized` 將選定的 Provider 對應到標準 Browser Tool：`browser_snapshot`、`browser_inspect_batch`、`browser_navigate`、`browser_click`、`browser_fill`、`browser_press`、`browser_scroll`、`browser_wait`、`browser_screenshot`、`browser_console_messages`、`browser_network_requests`、`browser_request` 與 `browser_login`。Adapter capability descriptor 決定實際暴露的工具；未宣告能力回傳 `browser_unsupported_capability`，不會假裝可用。

### 獨立頁面批次巡檢

`browser_inspect_batch` 由 Application 提供，按 URL 順序執行 `navigate -> observe`。只有顯式選擇的 Adapter 同時宣告 `browser.navigate` 與 `browser.observe` 時，才會進入模型 Tool catalog。

Core 排程器（`nexum-ai/core` 的 `createNexumBrowserBatchScheduler` 與 `NEXUM_BROWSER_BATCH_DEFAULTS`）預設限制：每批最多 2 個項目、6 秒時間預算、8 個 admission cost、每個失敗項最多額外重試 1 次。單一 URL 的 admission cost 為 2；重試只作用於當前項目，不重複計算 admission cost。一次工具呼叫可跨多批處理最多 32 個 URL，每個 URL 最長 2,048 字元。

每項回傳 `completed`、`failed` 或 `pending`，附耗時、嘗試次數與觀察結果；單項失敗不丟棄其他結果，整體狀態為 `completed`、`partial` 或 `failed`。外部取消只把尚未開始的項目保留為 `pending`；URL 使用者名稱、密碼、敏感查詢參數與 Fragment 會脫敏。

批次巡檢不合併點擊、填寫、按鍵、登入或任意請求。依賴動態頁面狀態的操作仍為單步工具，必須攜帶最新 `observationID` 與 `revision`。

## Normalized Adapter

| Adapter ID | Provider | Backend | 說明 |
| --- | --- | --- | --- |
| `browser-use-mcp` | browser-use MCP | `headless-remote` | 重用已連線的 MCP Server；基礎動作與截圖由 `tools/list` 決定 |
| `browserbase` | Browserbase | `headless-remote` | 重用宿主 CDP Transport，不提供本機 fallback |

`chrome-devtools`、`browser-use-mcp` 與 `browserbase` 只支援 `normalized` 模式。Adapter 由宿主註冊並以 `adapterSelection` 顯式選擇；Provider 之間不會自動切換，也不會靜默 fallback 到本機瀏覽器。

以 Playwright MCP 為例，MCP Transport 與憑據由宿主提供，Adapter 只引用已連線的 `serverID`：

```ts
import { createNexumBrowserAdapterRegistry, createNexumBrowserArtifactStore } from "nexum-ai/core"
import { createEmbeddedRuntime } from "nexum-ai/application"
import { createPlaywrightMcpBrowserAdapter } from "nexum-ai/integrations"
import type { McpPort } from "nexum-ai/core"

declare const mcp: McpPort
const artifactStore = createNexumBrowserArtifactStore()
const adapter = createPlaywrightMcpBrowserAdapter({ mcp, serverID: "playwright", artifactStore })
const adapters = createNexumBrowserAdapterRegistry({ adapters: [adapter] })

const runtime = createEmbeddedRuntime({
  browser: {
    adapterRegistry: adapters,
    adapterSelection: { adapterID: "playwright-mcp", mode: "normalized" },
    adapterRegistryOwnership: "owned",
    artifactStore,
  },
})
```

`adapterRegistryOwnership` 預設為 `borrowed`。只有 Registry 專屬於目前 Runtime 時才設為 `owned`，讓 `runtime.close()` 在關閉 Browser Session 與 Backend 後關閉 Registry；共享 Registry 不會被單一 Runtime 提前關閉。

每個 Browser Session 綁定 workspace，並可選綁定 owner Session。刪除 owner Nexum Session 時，會先清理其 Browser Page/Session 再移除 MCP Session scope；關閉 Runtime 時按同邊界釋放剩餘資源。Browser Event 透過 `browser.events` 進入 EventSink，截圖等大內容以 `NexumBrowserArtifactStore` 參照回傳。

### 有界診斷、請求與登入

- `browser_console_messages` 與 `browser_network_requests` 回傳最多 500 筆、文字最多 8 KiB 的有界摘要；Network URL 移除使用者名稱、密碼與敏感查詢參數。
- `browser_request` 只允許 HTTP(S) `GET`、`POST`、`PUT`、`PATCH`、`DELETE`，body 上限 64 KiB、逾時上限 30 秒；禁止原始或敏感 Header，回應 Header 會脫敏，超限回應回傳穩定錯誤。
- `browser_login` 只接受 `credentialRef`、可選 `loginURL` 與逾時，不接受密碼、Cookie、Storage 或 Token；真實憑據只在宿主憑據邊界解析。
- 診斷、請求與登入仍經過 Session/Workspace ownership 與 Browser Permission，且只在能力宣告後暴露。Adapter 設定只保存 `credentialRef`（例如 `browserbase/api-key`）；browser-use MCP 的 `browser_login` 必須符合 Adapter 的 `credentialRef`。

## Passthrough 模式

當 MCP Server 沒有標準化 Adapter，或需要供應商專有工具時，只透傳指定 Server：

```ts
const runtime = createEmbeddedRuntime({
  browser: {
    passthrough: {
      serverID: "browser-use",
      scope: { kind: "global" },
    },
  },
})
```

Passthrough 不將原始 MCP Tool 偽裝成 Browser Contract，而是重用 MCP Registry 與 Session Tool Runtime。只有符合 `serverID`、`scope` 與目前 Session 可見性的工具進入目錄；未設定 `browser.passthrough` 時維持一般 MCP 行為。Passthrough 權限身分為 `mcp.call`，資源為 `mcp://<server>/<tool>`，並保持 Session binding 隔離；它不改變 MCP 註冊、OAuth、憑據儲存或重新整理生命週期。

## 安全與能力邊界

- Adapter 由宿主選擇，模型不能切換 Provider，也沒有 fallback。
- 憑據、Cookie、Storage、Authorization header 與 MCP Transport 不進入 Browser Adapter 設定。
- 動作攜帶 snapshot 的 `observationID` 與 `revision`，過期引用回傳 `browser_observation_stale`。
- 供應商專屬或未映射的 MCP 工具保持 Passthrough 身分，不擴張 Core Browser Contract。

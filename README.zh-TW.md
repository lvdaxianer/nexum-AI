# Nexum

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · 繁體中文 · [npm](https://www.npmjs.com/package/nexum-ai) · [文件中心](docs/README.md) · [快速開始](QUICKSTART.md)

[![npm version](https://img.shields.io/npm/v/nexum-ai?label=npm&color=0f9ba8)](https://www.npmjs.com/package/nexum-ai)
[![npm downloads](https://img.shields.io/npm/dm/nexum-ai)](https://www.npmjs.com/package/nexum-ai)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Runtime: Bun >=1.4.4](https://img.shields.io/badge/runtime-Bun%20%3E%3D1.4.4-f9f1e1?logo=bun&logoColor=black)](https://bun.sh)

**UI 無關 · 協議優先 · 可組合**

Nexum 是一個 UI 無關、協議優先、可組合的 Agent Runtime。它將 Runtime 語義、環境配接器、應用程式組合、網路協議和面向使用者的 Surface 拆分開來，讓同一個 Agent 可以被 Web、Desktop、TUI、CLI 或企業內部應用程式重複使用。

Nexum 不是綁定單一 UI 的完整聊天產品，也不是把所有能力塞進一個巨大的 `Agent` 類別。它提供合理的預設組合，同時允許替換模型、儲存、Host、MCP 連線、協議 Client 或 UI。

### 抽象化是核心

每個關注點——語義、儲存、模型、協議、UI——都位於可替換的 Port 之後。你可以在邊界選擇實作來組合 Runtime，而不必 fork 框架。

![Nexum 實錄：權限核准、Goal 模式與平行子代理](docs/assets/readme/goal-permission-subagents.gif)

真實工作台實錄：工具呼叫先暫停等待人工權限核准，接著開啟 Goal 模式自動放行並平行
執行兩個子代理、回收彙整結果——全部由可嵌入的 ChatSurface 呈現。[MP4 版本](docs/assets/readme/goal-permission-subagents.mp4)。

## 特色

![Nexum 子代理：主 Agent 將程式碼審查與冒煙測試平行委派給兩個子 Session](docs/assets/readme/subagent-demo.gif)

一段錄影就能看見完整流程：主 Agent 進行推理、將兩項獨立工作委派給子 Session、追蹤即時狀態並收集最終結果，全部由可嵌入的 ChatSurface 呈現。[MP4 版本](docs/assets/readme/subagent-demo.mp4)。

- **為組合而設計** — Core、Persistence、Integrations、Application、Protocol/Surface 五層架構，每層都位於可替換的 Port 之後；替換模型、儲存、傳輸或 UI 都不需要改動 Runtime 語義。請參閱[模組如何劃分](#模組如何劃分)。
- **子代理平行執行** — 主 Agent 透過 `subagent`、`subagent_fork`、`subagent_collect` 將獨立工作交給子 Session；ChatSurface 即時顯示子代理狀態、唯讀轉錄與收集結果。請參閱[使用子代理](QUICKSTART.md#use-subagents)。
- **重新啟動後仍存活的 Session** — durable inbox 加上有序事件記錄與 SSE cursor，可在崩潰、斷線或部署後從 `lastSequence` 繼續。
- **由 Core 強制執行的權限** — 危險的工具呼叫透過結構化協議暫停等待核准，而不是依賴 prompt 自我約束。
- **按需載入 Tools 與 Skills** — 基於 Skill 的 Function Calling 延遲載入：Session 級工具目錄；MCP、HTTP 和本地 JavaScript 函式共用 `NexumToolBinding` 契約；一等 Plugin 擴充包把 Skill、Function、Workflow 與生命週期 Hook 收斂到單次 `@plugin` 啟用，並內建需求編排 Plugin。
- **Browser Runtime 雙模式** — 可選開啟 `normalized` 標準 Browser Contract 或 MCP `passthrough` 透傳，支援四種明確選擇的適配器（`playwright-mcp`、`chrome-devtools`、`browser-use-mcp`、`browserbase`）與有界自適應的 `browser_inspect_batch` 批量巡檢，並共用同一個 MCP Registry。
- **模型自由** — 透過 HTTP 熱更新 Runtime 模型註冊表，並以兩階段多模態流程處理圖片與文件。
- **一個套件、所有 Surface** — 執行 `npm install nexum-ai` 後，可把 `ChatSurface` 嵌入應用程式，或用同一套 Runtime 提供 CLI、TUI 與 HTTP/SSE。

## 核心概念

- **基於 Skill 的 Function Calling 延遲載入** — 按 Session 解析目錄，Provider 按需載入
- **一等 Plugin 擴充包** — 單次 `@plugin` 啟用解鎖 Skill、Function、Workflow 與 Hook，內建編排 Plugin
- **可復原的編排生命週期** — Runtime 接收 Plugin 驗證後的計畫，持久化 Run/Task/Dispatch/Outbox，建立隔離的子 Session，驗證每個 `WorkerDone`，並在每個 child settlement 後自動喚醒父 Session。父模型回合結束不等於目標完成；最多 8 個子任務受完成屏障約束，直到每項工作都有終態與證據才可完成，重複結算、重新啟動復原與取消都必須冪等收斂；完成的工作會維持 review-ready，直到明確執行 `integrate` 或 `cleanup`。
- **Durable Inbox** — 執行前持久化准入，`lastSequence` 斷點恢復
- **協議級權限強制** — 危險呼叫由 Core 暫停並等待結構化決策
- **Goal Mode** — 按 Session 開啟的監督式自主執行：自動處理 Permission 與 Question，持久化 GoalRun 必須憑驗證證據收斂；普通問答不進入目標循環，OS/Host/Sandbox 硬邊界始終強制

## 為什麼選擇 Nexum

大多數 Agent 框架只提供聊天迴圈，復原、權限、工具與 UI 整合都要自行補上。Nexum 將這些能力提供為可組合的 Runtime 語義：

| 關注點 | 常見 Agent 框架 | Nexum |
| --- | --- | --- |
| 任務中途崩潰或重新啟動 | 記憶體中的迴圈狀態遺失 | durable inbox 與有序事件記錄，可從 `lastSequence` 復原 |
| 危險工具呼叫 | 依賴 prompt 層級的防護 | Core 強制的權限策略與核准協議 |
| 工具暴露 | 每次 prompt 都帶上所有工具 | Session 級工具目錄；Provider 延遲載入 |
| UI 整合 | 框架擁有固定 UI | UI 無關協議；嵌入 `ChatSurface` 或自建 Surface |
| 切換模型 | 修改程式碼並重新部署 | 透過 HTTP 熱更新 Runtime 模型註冊表 |

### 為組合而設計

- Core、Persistence、Integrations、Application、Protocol/Surface 五層都位於可替換 Port 之後。
- 協議優先：版本化的 `nexum.runtime.v1` 契約；Client 只依賴 Protocol，不依賴 Core 或 Server。
- 同一套 Runtime 可支援 Web、Desktop、TUI、CLI 或企業內部應用程式。

### 重新啟動後仍存活的 Session

- 輸入會在執行開始前 durable 地進入可復原的 Session inbox。
- 有序事件和 SSE cursor 讓 UI 在斷線或重新啟動後從 `lastSequence` 繼續。
- Context compaction 產生可復原摘要；Permission 與 Question 會暫停執行，直到收到決定。

![工作台中的權限核准](docs/assets/readme/en-permission.png)

### 按需載入 Tools
- 附件中繼資料也可透過 Tool Resolver Chain 按需貢獻工具：宿主明確註冊 `NexumToolResolver`（`toolResolvers` 或 `runtime.registerToolResolver`），Runtime 在每次模型請求前解析 Session 獨立的綁定；預製 CSV/Document/Spreadsheet Factory 需設定 `dataSource`，匯入套件不自動注入工具
- 預設工作區工具為 `read`/`write`/`delete`/`list`/`search`（`edit` 僅為相容執行別名）；宿主全域內建工具同名時優先於 Function Calling Group/Resolver 工具

- Skill 在 frontmatter 中宣告所需工具；Host Provider 會等到 Session 解析工具目錄時才延遲載入。
- 模型只會看到目前 Session 相關的工具，Skill 變更會在下一次模型請求套用。
- MCP、HTTP 和本地 JavaScript 函式共用 `NexumToolBinding` 契約，以及相同的權限、逾時和取消邊界。一等 Plugin 擴充包把 Skill、Function、Workflow 與生命週期 Hook 收斂到單次 `@plugin` 啟用；內建需求編排 Plugin 把需求拆解為平行子代理，Plugin 模型推理流即時呈現到 UI。

![已驗證 Skill 的註冊表](docs/assets/readme/en-skills.png)

### 模型自由

- Runtime 模型註冊表：透過 HTTP 更新模型、探測能力，並使用可設定 retry 與 backoff 的穩定錯誤碼。
- 兩階段多模態管線：vision model 先解析圖片，再交給 task model；DOCX、PDF、CSV、XLSX 在本地解析。
- 全域 role prompt 與 Session 級 prompt 分離且可組合。

![含多模態 parser 的 Runtime 模型設定](docs/assets/readme/en-model.png)

### 一個套件、所有 Surface

- 只需執行一次 `npm install nexum-ai`，透過具型別的 ESM subpath 按需 import。
- 可嵌入的 `ChatSurface` 支援容器響應式配置、明暗主題與 CSS variable 覆寫，不要求固定頁面排版，並提供可選的 Session 級 Goal mode checkbox。Goal mode 會自動處理 Permission 與 Question，目標完成必須具備驗證證據，並保留 OS、Host 與 Sandbox 硬邊界。
- CLI、TUI 和 HTTP/SSE Server 由同一套 Runtime 提供。

### Browser Runtime：雙模式與批量巡檢

Browser 是明確 opt-in 的模組：未設定 `browser` 時，Runtime 不建立 Browser Session、Browser Tool 或額外 MCP 連線。MCP-backed Adapter 與 Passthrough 共用 Application 注入的同一個 MCP Registry。

- **`normalized` 與 `passthrough` 隔離**：`normalized` 透過 `browser.adapterRegistry` 與 `browser.adapterSelection: { adapterID, mode: "normalized" }` 明確選擇適配器，只向模型暴露 Adapter 宣告能力對應的 `browser_*` 工具，並過濾所選 Server 的原始 MCP 工具；`passthrough`（`browser.passthrough: { serverID, scope? }`）按 Server 與可選 scope 透傳原始 `mcp__...` 工具。Passthrough 呼叫統一以 `mcp.call` 與資源 `mcp://<server>/<tool>` 進入權限策略，並維持 Session binding 隔離。
- **四種 Normalized 適配器**：`playwright-mcp`、`chrome-devtools`、`browser-use-mcp`、`browserbase`（對應 `nexum-ai/integrations` 的 `createPlaywrightMcpBrowserAdapter`、`createChromeDevToolsBrowserAdapter`、`createBrowserUseMcpBrowserAdapter`、`createBrowserbaseBrowserAdapter`）。Adapter 只能由宿主選擇，模型不能自行切換 Provider；失敗時不會靜默 fallback 到其他 Provider 或本地瀏覽器。
- **有界診斷、請求與憑據安全登入**：Console/Network 工具回傳有界脫敏摘要（最多 500 筆、文字最多 8 KiB）；`browser_request` 限制 HTTP(S) 方法、body（≤64 KiB）與逾時（≤30s）並脫敏 Header；`browser_login` 只接受 `credentialRef`，真實憑據在宿主憑據邊界解析。Browser Session 綁定 workspace 與可選 owner Session，owner Session 刪除或 Runtime 關閉時冪等清理。
- **`browser_inspect_batch` 獨立頁面批量巡檢**：僅在明確選擇的 Adapter 同時宣告 `browser.navigate` 與 `browser.observe` 時進入 Tool catalog。它依序執行 `navigate -> observe`，由自適應批處理排程器控制批次邊界（預設每批最多 2 項、6 秒時間預算、8 個 admission cost、每個失敗項最多額外重試 1 次）；單次最多 32 個 URL、每個最長 2048 字元，逐項回傳 `completed`/`failed`/`pending` 與整體 `completed`/`partial`/`failed`。單項失敗不會遺失其他結果，URL 使用者名稱、密碼、敏感查詢參數與 Fragment 會脫敏；點擊、填寫、按鍵、登入等狀態型操作仍使用攜帶最新 `observationID` 與 `revision` 的單步工具。

完整設定、生命週期與安全邊界見 [Browser Runtime](docs/capabilities/browser.zh-TW.md)。

## Nexum 與 Pi、OpenCode、Claude Code 的比較

Pi、OpenCode 和 Claude Code 都是安裝後即可使用的 terminal-first coding Agent。Nexum 則是面向自建 Agent 產品團隊的**可嵌入、協議優先 Agent Runtime**，同時也用同一套 Runtime 提供 CLI、TUI 與 ChatSurface。下表根據 2026 年底的公開資料整理。

| 面向 | Nexum (`nexum-ai`) | Pi (`pi-coding-agent`) | OpenCode | Claude Code |
| --- | --- | --- | --- | --- |
| 主要定位 | UI 無關的 Agent Runtime + 可嵌入 UI | 極簡、可自擴充的 Agent Harness | 功能完整的開源編碼 Agent | 打磨成熟的商用編碼 Agent |
| 授權與成本 | MIT；自備模型 Key | MIT；自備模型 Key | MIT；BYOK、本地模型或 Zen/Go | 閉源商業軟體；Claude 訂閱或 API 計費 |
| 模型支援 | 內建 9 個官方適配器與 50 個模型預設：OpenAI（Responses）、Anthropic（Messages）、DeepSeek、Moonshot/Kimi、Qwen、GLM、MiniMax、Mistral、Gemini；支援 Provider Catalog、自訂相容端點與 HTTP 熱更新 | 15+ Provider；支援工作階段中切換 | 透過 Models.dev 支援 75+ Provider 及本地模型 | Anthropic Claude（API、Bedrock、Vertex） |
| 嵌入與介面 | HTTP/SSE 協議、`ChatSurface` Web Component、CLI/TUI | TUI、print/JSON、RPC、Node 行程內 SDK | TUI、Web/Desktop、IDE/ACP、`@opencode/client` | CLI、IDE 外掛、headless `-p`、Claude Agent SDK（TS/Python） |
| 工具、MCP 與 Skill | 基於 Skill 的 Function Calling 延遲載入（Session 級目錄、Provider 按需載入）；MCP + OAuth；Skill；可選聯網搜尋/讀取；一等 Plugin 擴充包（Skill + Function + Workflow + Hook + Loop Hook），支援 `@plugin` 啟用與自然語言路由；內建需求編排 Plugin；Plugin 模型推理流即時呈現到 UI | 4 個預設工具（`read`/`write`/`edit`/`bash`）；TS 擴充 + Skill；內建/擴充 MCP | 完整工具集、MCP、Skill、外掛 | 完整工具集、MCP、Skill、Hook、外掛 |
| 子代理 | 內建 `subagent`、`subagent_fork`、`subagent_collect` 及即時 UI；需求編排 Plugin 可將需求拆解為平行子 Session，並具持久化編排生命週期：WorkerDone 結算落盤、8 子任務完成屏障、冪等復原與重啟、每次結算後喚醒父 Session | 預設不內建，透過擴充/套件安裝 | 內建主 Agent + 背景子代理 | 內建子代理、fork 子代理、Agent Teams |
| 權限與復原 | Core 強制審批；durable 收件匣 + 有序事件日誌（`lastSequence`） | 預設無審批彈窗；樹狀 JSONL 工作階段（`/tree`） | 權限規則、Build/Plan 模式、本地工作階段快照 | 細緻權限、Hook、Worktree、`/rewind` |
| 執行環境與儲存 | Bun `>=1.4.4`；Memory、File、SQLite 或 PostgreSQL 埠 | Node.js；本地 JSONL 工作階段樹 | 用戶端/伺服器（Bun）+ 本地持久化 | Node.js；本地 + 雲端工作階段 |
| 多模態 | 適配器原生視覺輸入 + 可選兩段式視覺解析；本地解析 DOCX、PDF、CSV、XLSX | 透過所選模型輸入圖片 | 透過所選模型輸入圖片/PDF | 針對 Claude 優化的圖片/PDF 輸入 |
| **優點** | 五層埠架構清晰；版本化協議可被任意 UI/語言驅動；可直接嵌入 `ChatSurface`；官方模型適配器與 Provider Catalog；可插拔資料庫持久化與當機復原；Core 級權限強制；一等 Plugin 擴充包與生命週期 Hook（內建需求編排：WorkerDone 落盤屏障、冪等結算） | 極致精簡（4 個工具 + 極短提示詞），Token 開銷低；可用 TS 擴充原地自改造並透過 npm/git 套件分享；樹狀工作階段分支；TUI/RPC/SDK 模式彈性 | 同類最大開源生態；75+ Provider 與本地模型；TUI、Web、Desktop、IDE/ACP 成熟；用戶端/伺服器架構；內建 Agent、子代理、MCP、Skill | 與 Claude 模型深度協同最佳化；Hook、Skill、Worktree、復原、Agent Teams 打磨成熟；官方 TS/Python Agent SDK；IDE/CI 整合強 |
| **缺點** | 1.0 版本生態尚小；Runtime/Server/CLI 依賴 Bun（尚無 Node.js 伺服器目標）；Provider 目錄規模小於 OpenCode（9 家官方適配、50 個模型 vs 75+）；終端 UI 以實用為主 | 預設不內建子代理和 Plan 模式；預設無權限審批/沙箱（需裝擴充）；本地 JSONL 儲存而非多用戶端服務後端；無嵌入式 Web 聊天 UI | 完整產品 Monorepo 而非輕量嵌入式聊天庫；大版本升級可能破壞伺服器 API（如 2.0 遷移）；模組與儲存替換不如 Nexum 埠化彈性 | 閉源且綁定 Anthropic 模型；不支援任意 OpenAI 相容端點或本地模型；需付費訂閱或 API 預算；Runtime 非開放中立協議 |
| **適合場景** | 自建 Web、桌面端或企業內部 Agent 產品，需要可嵌入聊天 UI、版本化協議、可替換資料庫和工作階段斷點復原 | 想用 TypeScript 自由改造極簡終端 Harness、並壓低系統提示詞開銷的開發者 | 需要成熟、模型無關的開源編碼 Agent，用於日常終端、IDE 或桌面端開發 | 全面採用 Anthropic Claude，希望開箱即用獲得企業級成熟編碼 Agent 的團隊 |

## 為什麼叫 Nexum

`Nexum` 意味著「連結」或「綁定」。這個 Runtime 將 Agent 語義、環境能力、協議與互動 Surface 連接起來。專案的重點是組合與重用這些元件，而不是某一種 UI 或 Agent，因此名稱就叫 Nexum。

## 快速開始

使用 `npm install nexum-ai` 安裝發布套件，接著組合 Runtime 或在 Web 應用程式中嵌入 `ChatSurface`。安裝、模型設定、權限、prompt、子代理與組合範例請參閱**[快速入門指南](QUICKSTART.md)**。

### 建立 Session 時開啟 Goal Mode

建立 Session 時傳入 `goalMode: true` 即可立即開啟 Goal mode；省略此欄位時預設為 `false`：

```ts
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  goalMode: true,
})
```

Goal mode 是帶監督的執行，而不是模型說「完成」就結束。對於持久化 Goal、明確 `successCriteria`、結構化編排驗收條件或未完成子任務，Runtime 會在准入時建立並持久化同一個 `GoalRun`（凍結 `objective` 與 `criteria[]`，只接納驗證邊界回傳的結構化 `evidence[]`）。只有驗證通過、證據非空且所有凍結條件滿足時才允許 `session.completed`；未完成或可復原工作自動續跑同一 GoalRun，連續無進展則進入 `needs_attention`，取消與不可復原失敗停止自動續跑。

普通問答沒有持久化 Goal 時回答完即收斂，不會進入目標自動續跑。預設 Workbench 也已移除普通 Prompt 前的隱式意圖分類模型呼叫，輸入直接進入主模型；需求編排 Plugin 套件仍保留，呼叫方可明確啟用。Goal mode 下，可合理推斷的選擇直接採用預設值，結構化 Question 自動回答，「是否開始執行」類計畫確認視為已授權並直接推進第一步；不可逆外部影響、明確安全邊界或無法推斷的關鍵業務規則仍可暫停等待使用者，OS/Host/Sandbox 硬邊界始終保留。

終態事件透過 `continuationAvailable`（`run.failed`、`session.failed`、`run.settled`）標明是否存在可安全重放的上下文；ChatSurface 將等待使用者輸入、等待權限、復原中、可續跑失敗、不可續跑失敗和目標監督各狀態分開呈現，並在執行進入不可繼續的終態時凍結任務計時。

## Nexum 解決什麼問題

一個 Agent 應用程式通常包含變化速度不同的幾類關注點：

- coding loop、Session、context compaction、權限和 Skills 等 Runtime 語義；
- 模型、檔案、Shell、資料庫、事件和 MCP 等環境能力；
- HTTP、SSE、進程內呼叫等傳輸邊界；
- Web、Desktop、TUI、CLI 或企業系統等呈現 Surface。

Nexum 讓這些關注點保持獨立、可理解且可替換。Core 負責語義，Persistence 與 Integrations 提供環境能力，Application 組合 Runtime，Protocol/Client/Server 暴露邊界，Surface 呈現狀態。

### 結構化錯誤、任務進度看板與權限邊界

- **統一錯誤契約** — Core 匯出 `NexumErrorInfo`、`toNexumErrorInfo`、`isNexumErrorInfo` 與 `NEXUM_ERROR_CODES`、`NEXUM_ERROR_TYPES`、`NEXUM_ERROR_PHASES`、`NEXUM_RECOVERY_ACTIONS`（例如 `NEXUM_MODEL_NETWORK_ERROR` 與保底 `NEXUM_INTERNAL_ERROR`）。終態事件在保留 `failureCode` 的同時攜帶 `error`，HTTP 錯誤主體也可在 `errorCode`、`message`、`traceId` 外包含 `error`。`NexumClientError.error` 提供正規化的安全診斷、重試/恢復標記與恢復動作，不泄露憑據、Prompt 或堆疊。
- **目標結果與續跑判斷** — `session.recovery.pending` 以 `recovery: "goal_supervisor"` 表示監督器接管續跑；只有 `session.completed` 且 `data.goalVerified === true` 才是驗收完成。`run.failed`、`session.failed`、`run.settled` 透過 `continuationAvailable` 標明是否可安全續跑；預設 Workbench 普通 Prompt 不再呼叫隱式意圖分類模型。
- **視覺化任務進度看板** — `orchestration.task.updated` 事件攜帶 `{ planID, task, progress }`。ChatSurface 為編排計畫渲染可折疊進度條與逐項狀態、依賴、活動及失敗摘要；沒有編排計畫時回退顯示直接子代理進度。較舊快照不會覆蓋新狀態或讓終態任務復活。
- **完全存取權限規則** — 明確的全域 `{ action: "*", resource: "*", effect: "allow" }` 規則現在直接放行危險工具，不再降級為詢問，但明確 `deny` 仍優先；OS、Host 與 Sandbox 硬邊界維持強制。

## Nexum 能做什麼

- 串流 coding loop、tool call、結果、繼續執行與終止狀態；
- Session 建立、復原、更新、取消、繼續與並行執行邊界；
- 透過可復原的 Session queue durable 地接收 prompt；
- 具備權限檢查的檔案、Shell、workspace 和 Host 能力；
- 結構化 Question、Permission 請求、安全暫停與繼續；
- project context、message history、context budget、compaction 和 recovery；
- Skill 發現、註冊、驗證、呼叫與更新事件；
- OpenAI-compatible model、模型設定、能力探測與 Provider catalog；
- MCP Server 註冊、發現、呼叫與 OAuth lifecycle 控制；
- 可選開啟的 Browser Runtime：`normalized`/`passthrough` 雙模式、四種宿主選擇的適配器、有界診斷/請求與憑據引用登入、自適應 `browser_inspect_batch` 批量巡檢；
- 可替換的 Memory、Persistence、Event 和 Protocol Port；
- JSON envelope、capabilities、有序事件、SSE 傳遞、穩定錯誤與重新啟動復原。

這些能力適合 coding Agent、企業內部助理、自動化工作台、長時間任務、terminal Agent 和可嵌入聊天元件。

## 模組如何劃分

```text
┌──────────────────────────────────────────────────────────────┐
│ Surface: Web · Chat · CLI · Desktop · TUI · enterprise app   │
│ 版面、互動與狀態投影                                          │
└──────────────────────────────┬───────────────────────────────┘
                               │ Client / Surface Adapter
┌──────────────────────────────▼───────────────────────────────┐
│ Protocol / Transport: Protocol · Client · Server              │
│ 版本化契約、envelope、錯誤、事件與 HTTP/SSE                  │
└──────────────────────────────┬───────────────────────────────┘
                               │ Runtime injection
┌──────────────────────────────▼───────────────────────────────┐
│ Application: Runtime Composer、Skill、Tool、Question 編排     │
└───────────────┬──────────────────────────────┬────────────────┘
                │                              │
┌───────────────▼──────────────┐  ┌────────────▼────────────────┐
│ Core: runtime semantics       │  │ Environment: Persistence     │
│ Loop · Session · Permission   │  │ · Integrations               │
│ Context · Skill · Memory      │  │ File/Memory/SQLite/Model/Host│
└──────────────────────────────┘  └─────────────────────────────┘
```

依賴方向的核心原則是：Core 不 import 實作套件；Persistence 和 Integrations 實作 Port；Application 負責組合；Client 不依賴 Core 或 Server；Surface 不複製 Agent loop。詳細內容請參閱[模組邊界](docs/architecture/module-boundaries.md)。

## 文件直達

按需直接跳轉到對應指南或參考文件；入門導覽請見 [Nexum 文件中心](docs/README.zh-TW.md)。

| 分類 | 直達連結 |
| --- | --- |
| **快速入門** | [快速入門指南（英文）](QUICKSTART.md) · [組合範例目錄](docs/examples/README.zh-CN.md) · [全端聊天應用範例](docs/examples/full-stack-chat.zh-CN.md) |
| **模型與工具** | [模型與執行時](docs/capabilities/model-runtime.zh-TW.md) · [模型適配器與 Token 上限](docs/capabilities/model-adapters.zh-TW.md) · [本地 JS 函式呼叫](docs/capabilities/local-functions.zh-TW.md) · [外部整合](docs/capabilities/integrations.zh-TW.md) · [Browser Runtime](docs/capabilities/browser.zh-TW.md) |
| **Agent 核心能力** | [Session 工作階段](docs/capabilities/session.zh-CN.md) · [事件、SSE 與任務進度](docs/capabilities/events.zh-TW.md) · [上下文與歷史](docs/capabilities/context-and-history.zh-CN.md) · [Skill 能力](docs/capabilities/skills.zh-CN.md) · [MCP 生命週期](docs/capabilities/mcp.zh-CN.md) |
| **擴充與聯網** | [Plugin 接入指南](docs/capabilities/plugin-integration.zh-CN.md) · [Plugin 能力參考（英文）](docs/capabilities/plugins.md) · [可選聯網搜尋（英文）](QUICKSTART.md#optional-web-access) |
| **UI 與互動協議** | [UI 互動協議](docs/ui/interaction-protocol.zh-CN.md) · [Permission 協議](docs/ui/permission.zh-CN.md) · [Question 協議](docs/ui/question.zh-CN.md) · [UI 狀態與可靠性](docs/ui/states.zh-CN.md) · [樣式與主題適配](docs/ui/theming.zh-CN.md) |
| **模組與 API 參考** | [模組文件索引](docs/modules/README.zh-CN.md) · [Core](docs/modules/nexum-core.zh-CN.md) · [Application](docs/modules/nexum-application.zh-CN.md) · [Chat Surface](docs/modules/nexum-chat-surface.zh-CN.md) · [Runtime API 說明](apis/README.zh-TW.md)（[完整契約](apis/nexum.md)） |
| **架構設計** | [模組邊界](docs/architecture/module-boundaries.zh-CN.md) · [執行時流程](docs/architecture/runtime-flow.zh-CN.md) |

部分能力文件提供簡體中文或英文鏡像，點擊頁面頂部語言連結即可切換。

### 事件訂閱、斷線恢復與任務進度面板

事件相關內容已彙總到一篇文件：[事件、SSE 與任務進度](docs/capabilities/events.zh-TW.md)：

- **怎麼訂閱與斷線恢復**：[快速訂閱與游標](docs/capabilities/events.zh-TW.md#2-quick-subscription)（Client `session.events()` 與 `curl -N`），以及 `state.lastSequence`、`Last-Event-ID`、`onGap`、`410` 恢復規則。
- **有哪些進度事件與欄位**：完整目錄（第 4 節）與關鍵欄位（第 5 節），涵蓋 `session.started`、`run.started`、`tool.started` / `tool.completed`、`session.recovery.pending` 等。
- **Goal、Orchestration、task 快照如何組合**：`orchestration.plan.accepted` / `worker_done` / `plan.completed` 屬於 **Execution Journal**（HTTP 拉取，第 6 節）而非 SSE；聚合進度讀 `state.orchestrations.verifiedTasks / totalTasks`，子任務明細讀 `subagent.list`（第 7 節）。
- **可執行的完整範例**：見[任務進度面板完整範例](docs/capabilities/events.zh-TW.md#9-complete-task-progress-panel-example)。

## 長任務穩定性驗證（12 小時目標）

2026-12-16，我們在開啟目標模式、上傳需求文件的同一個持久 Session 中，
對 WorkOS 企業交付情境進行了 12 小時目標長任務穩定性驗證。**12 小時全程 588,425 次請求，服務端 5xx 為零；峰值 RPS 377；資料庫暫停、連線 kill、程序硬殺三類故障全部秒級自愈，健康狀態始終正常。**

> **一句話總結**：單一持久 Session 連續扛住 40–50 並發用戶端 12 小時混合長任務負載，完成 27 個自動批次（每批 5 專案 × 20 任務）且校驗全對，期間注入三次故障均未影響服務連續性。

| 維度 | 指標 | 實測值 | 說明 |
| --- | --- | ---: | --- |
| 服務錯誤 | 5xx 回應 | **0** | 12 小時 588,425 次請求，服務端零錯誤 |
| 請求量 | 累計觀察請求 | **588,425 次** | 採樣器累計值 |
| 吞吐能力 | RPS | **峰值 377** | 40–50 並發長任務混合負載下測得 |
| 並發能力 | 並發用戶端 | **40–50** | 長任務混合負載 |
| 故障復原 | PostgreSQL 暫停 | **8.1–12.1 秒** | 服務健康狀態恢復 |
| 故障復原 | 連線 kill | **約 3 秒** | 連線池等待數恢復為 0 |
| 故障復原 | 程序硬殺 / 優雅重啟 | **4.2–4.3 秒** | 健康狀態保持正常 |
| Session 連續性 | 持久 Session | **1 個** | Runtime 重連與上下文壓縮後恢復原始目標、事實與指標 |
| 長週期執行 | 已完成週期 | **11 個** | 每週期 8 個任務，狀態流轉 8/8 |
| 批次執行 | 自動批次 | **r1–r27 完成，r28 已啟動** | 每批次 5 個專案 × 20 個任務；狀態檢查 100/100，留言 100、標籤 40、里程碑 10、核准 100，不變量 0 |
| 執行狀態 | health / database / inflight / awaiting | `ok` / `up` / `0` / `0` | 執行觀測快照 |
| 計數錯誤 | 總數 / 類型 | **5,230 / 全部 4xx** | 服務端 5xx 為 0 |
| 基礎設施 | PostgreSQL | 16，Docker，連接埠 35432 | `shared_buffers=128MB` |
| 執行堆疊 | API / worker / 主機 | JDK 21 + Spring Boot/Tomcat + HikariCP / Node worker / 10 核心 macOS | Tomcat 200 執行緒；HikariCP 20 個連線 |
| 資源佔用 | 資料庫 / 匯出 / 可用磁碟 | 1.1 GB / 17 GB / 135 GB | 執行觀測快照 |
| 驗證結果 | 自動化測試 | 44/44 通過 | 包含完成任務 restore 修復 |
| 後續項 | 通知計數 | 預期 +2，實際 +1 | 事件語義仍需確認 |

## 專案狀態

Nexum 目前包含可組合的 Core、Persistence、Integrations、Application、Protocol、Server、Client 和 Surface 層。檔案與 SQLite Persistence、HTTP/SSE、CLI、權限、Question、Skills、MCP 及執行復原都有對應的實作或驗證入口。專案會透過可替換的 Port 與版本化協議持續演進。

## 檔案附件

支援副檔名：.txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum 支援文字、設定、原始碼、Markdown、CSV、DOC/DOCX、PDF，以及 ZIP、TAR、TAR.GZ、TGZ 壓縮檔。ChatSurface 只有在檔案不超過 64 KiB 且估算內容不超過 8,000 Token 時才會內嵌正文；圖片仍以有大小上限的內嵌多模態附件傳送。

較大的檔案會上傳到 Runtime 管理、按 Session 隔離且與專案 workspace 分離的附件 workspace。上傳採用約 8 MiB 的可恢復二進位分塊、冪等鍵、校驗和驗證與狀態輪詢。Prompt 只攜帶附件引用，不攜帶大量 Base64，也不暴露伺服器絕對路徑。

模型按需透過有界詞法搜尋和檔案/行範圍讀取檢索資源；結果附帶來源中繼資料並受大小上限約束，不會自動把完整檔案放入上下文。目前不支援 OCR、RAR、7z、加密壓縮檔或遞迴解析巢狀壓縮檔。

## Function Calling 模組

安裝單一公共套件後，可從 `nexum-ai/function-calling` 以及 `/csv`、`/attachment`、`/workspace`、`/git`、`/browser`、`/web`、`/shell`、`/orchestration` 等 Group subpath 匯入協議優先的工具。模組會隨建置預設匯出，但不會自動注入 Agent；宿主必須為目標 Session 明確註冊 Tool 或 Tool Group。CSV 只提供有界、結構化的 `inspect`、`sample`、`query`、`aggregate`，不接受任意 SQL；寫入與執行 Group 必須明確授權 capability。
## License

MIT

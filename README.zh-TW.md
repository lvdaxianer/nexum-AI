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

![Nexum 工作台：串流回答與工具呼叫](docs/assets/readme/en-streaming.png)

## 特色

![Nexum 子代理：主 Agent 將程式碼審查與冒煙測試平行委派給兩個子 Session](docs/assets/readme/subagent-demo.gif)

一段錄影就能看見完整流程：主 Agent 進行推理、將兩項獨立工作委派給子 Session、追蹤即時狀態並收集最終結果，全部由可嵌入的 ChatSurface 呈現。[MP4 版本](docs/assets/readme/subagent-demo.mp4)。

- **為組合而設計** — Core、Persistence、Integrations、Application、Protocol/Surface 五層架構，每層都位於可替換的 Port 之後；替換模型、儲存、傳輸或 UI 都不需要改動 Runtime 語義。請參閱[模組如何劃分](#模組如何劃分)。
- **子代理平行執行** — 主 Agent 透過 `subagent`、`subagent_fork`、`subagent_collect` 將獨立工作交給子 Session；ChatSurface 即時顯示子代理狀態、唯讀轉錄與收集結果。請參閱[使用子代理](QUICKSTART.md#use-subagents)。
- **重新啟動後仍存活的 Session** — durable inbox 加上有序事件記錄與 SSE cursor，可在崩潰、斷線或部署後從 `lastSequence` 繼續。
- **由 Core 強制執行的權限** — 危險的工具呼叫透過結構化協議暫停等待核准，而不是依賴 prompt 自我約束。
- **按需載入 Tools 與 Skills** — Session 級工具目錄；MCP、HTTP 和本地 JavaScript 函式共用 `NexumToolBinding` 契約。
- **模型自由** — 透過 HTTP 熱更新 Runtime 模型註冊表，並以兩階段多模態流程處理圖片與文件。
- **一個套件、所有 Surface** — 執行 `npm install nexum-ai` 後，可把 `ChatSurface` 嵌入應用程式，或用同一套 Runtime 提供 CLI、TUI 與 HTTP/SSE。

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

- Skill 在 frontmatter 中宣告所需工具；Host Provider 會等到 Session 解析工具目錄時才延遲載入。
- 模型只會看到目前 Session 相關的工具，Skill 變更會在下一次模型請求套用。
- MCP、HTTP 和本地 JavaScript 函式共用 `NexumToolBinding` 契約，以及相同的權限、逾時和取消邊界。

![已驗證 Skill 的註冊表](docs/assets/readme/en-skills.png)

### 模型自由

- Runtime 模型註冊表：透過 HTTP 更新模型、探測能力，並使用可設定 retry 與 backoff 的穩定錯誤碼。
- 兩階段多模態管線：vision model 先解析圖片，再交給 task model；DOCX、PDF、CSV、XLSX 在本地解析。
- 全域 role prompt 與 Session 級 prompt 分離且可組合。

![含多模態 parser 的 Runtime 模型設定](docs/assets/readme/en-model.png)

### 一個套件、所有 Surface

- 只需執行一次 `npm install nexum-ai`，透過具型別的 ESM subpath 按需 import。
- 可嵌入的 `ChatSurface` 支援容器響應式配置、明暗主題與 CSS variable 覆寫，不要求固定頁面排版，並提供可選的 Session 級 Goal mode checkbox。Goal mode 會自動核准 ask-only 權限，但仍保留明確 deny 以及 Host/Sandbox 安全檢查。
- CLI、TUI 和 HTTP/SSE Server 由同一套 Runtime 提供。

## Nexum 與 Pi、OpenCode、Claude Code 的比較

Pi、OpenCode 和 Claude Code 都是安裝後即可使用的 terminal-first coding Agent。Nexum 則是面向自建 Agent 產品團隊的**可嵌入、協議優先 Agent Runtime**，同時也用同一套 Runtime 提供 CLI、TUI 與 ChatSurface。

| 面向 | Nexum | Pi | OpenCode | Claude Code |
| --- | --- | --- | --- | --- |
| 主要定位 | UI 無關 Runtime + 可嵌入 UI | 極簡且可擴充的 Agent harness | 完整的開源 coding Agent | 打磨成熟的商用 coding Agent |
| 模型 | OpenAI 相容端點；HTTP 註冊表 | 多個 Provider | 透過 Models.dev 支援多個 Provider | Anthropic Claude |
| Surface | HTTP/SSE、`ChatSurface`、CLI/TUI | TUI、RPC、Node SDK | TUI、Web/Desktop、IDE/ACP | CLI、IDE、headless、SDK |
| Tools、MCP、Skills | Session 級延遲載入；MCP + OAuth | 基本工具與擴充功能 | 完整工具集、MCP、Skills | Tools、MCP、Skills、Hooks、Plugins |
| 權限與復原 | Core 核准、durable inbox、有序事件 | 依賴擴充功能 | 權限規則與 Session snapshot | 細緻權限、Hooks、Worktree、rewind |
| 適合場景 | 自建 Web、Desktop 或企業 Agent 產品 | 極簡 terminal harness | 日常 terminal、IDE 或 Desktop coding | 以 Claude 為核心的團隊 |

## 為什麼叫 Nexum

`Nexum` 意味著「連結」或「綁定」。這個 Runtime 將 Agent 語義、環境能力、協議與互動 Surface 連接起來。專案的重點是組合與重用這些元件，而不是某一種 UI 或 Agent，因此名稱就叫 Nexum。

## 快速開始

使用 `npm install nexum-ai` 安裝發布套件，接著組合 Runtime 或在 Web 應用程式中嵌入 `ChatSurface`。安裝、模型設定、權限、prompt、子代理與組合範例請參閱**[快速入門指南](QUICKSTART.md)**。

## Nexum 解決什麼問題

一個 Agent 應用程式通常包含變化速度不同的幾類關注點：

- coding loop、Session、context compaction、權限和 Skills 等 Runtime 語義；
- 模型、檔案、Shell、資料庫、事件和 MCP 等環境能力；
- HTTP、SSE、進程內呼叫等傳輸邊界；
- Web、Desktop、TUI、CLI 或企業系統等呈現 Surface。

Nexum 讓這些關注點保持獨立、可理解且可替換。Core 負責語義，Persistence 與 Integrations 提供環境能力，Application 組合 Runtime，Protocol/Client/Server 暴露邊界，Surface 呈現狀態。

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

## 文件

請從 [Nexum 文件中心](docs/README.md) 開始。

- [組合範例](docs/examples/README.md)
- [能力](docs/capabilities/session.md)
- [模組 API 索引](docs/modules/README.md)
- [Runtime API 參考](apis/nexum.md)
- [UI 互動協議](docs/ui/interaction-protocol.md)
- [架構](docs/architecture/module-boundaries.md)

所有公開使用頁面都有中文鏡像。請使用頁面頂部的語言連結切換；各版本保留相同的章節、範例、模組名稱和 API 參考。

## 專案狀態

Nexum 目前包含可組合的 Core、Persistence、Integrations、Application、Protocol、Server、Client 和 Surface 層。檔案與 SQLite Persistence、HTTP/SSE、CLI、權限、Question、Skills、MCP 及執行復原都有對應的實作或驗證入口。專案會透過可替換的 Port 與版本化協議持續演進。

## License

MIT

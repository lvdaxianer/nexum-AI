# Nexum integrations — 環境能力配接器
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · 繁體中文
本 README 說明 Nexum 的環境能力配接器。此套件維持清楚的公開邊界，可與 Nexum 其他 Runtime 層組合使用。

內建模型目錄包含 OpenAI、Anthropic、DeepSeek、Moonshot/Kimi、Qwen、GLM、MiniMax、
Mistral、Gemini 共 9 個官方配接器與 50 個 preset。所有 preset 都重用 Core 的協議中立
契約，憑據由使用者提供；自訂配接器仍可透過相同 subpath 註冊。
## 模型容量參數

模型 preset 提供 `contextWindow`（總上下文容量）與可選的
`maxOutputTokens`（已驗證的最大輸出容量）。這些是模型中繼資料，不等同於
Messages 協定的 `maxTokens`；後者預設為 `8,192`，並序列化為上游的
`max_tokens`。詳見[模型適配器容量參考](../../docs/capabilities/model-adapters.zh-TW.md)。

## 安裝

```bash
npm install nexum-ai
```
## 功能說明

本 README 說明 Nexum 的環境能力配接器。此套件維持清楚的公開邊界，可與 Nexum 其他 Runtime 層組合使用。

程式碼範例與協議/API 名稱維持原樣，方便直接複製使用。
## 範例

```ts
import {
  createNexumIntegrationProtocolRegistry,
  createNexumOfficialModelAdapterRegistry,
  createNexumOfficialProviderCatalog,
} from "nexum-ai/integrations/model-adapters"

const protocols = createNexumIntegrationProtocolRegistry()
const adapters = createNexumOfficialModelAdapterRegistry({ protocolRegistry: protocols })
const catalog = createNexumOfficialProviderCatalog({ config: modelConfig })
```

```ts
import { createOpenAICompatibleModelPort, createLocalHostAdapter } from "nexum-ai/integrations"

const model = createOpenAICompatibleModelPort({ baseUrl, apiKey, model })
const host = createLocalHostAdapter({ directory: process.cwd() })
```
## 完整參考

完整章節、參數與邊界說明請參閱 [README.md](README.md).


相關連結

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-integrations.md](../../docs/modules/nexum-integrations.md)
## 檔案附件

支援副檔名：.txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum 支援文字、設定、原始碼、Markdown、CSV、DOC/DOCX、PDF，以及 ZIP、TAR、TAR.GZ、TGZ 壓縮檔。ChatSurface 只有在檔案不超過 64 KiB 且估算內容不超過 8,000 Token 時才會內嵌正文；圖片仍以有大小上限的內嵌多模態附件傳送。

較大的檔案會上傳到 Runtime 管理、按 Session 隔離且與專案 workspace 分離的附件 workspace。上傳採用約 8 MiB 的可恢復二進位分塊、冪等鍵、校驗和驗證與狀態輪詢。Prompt 只攜帶附件引用，不攜帶大量 Base64，也不暴露伺服器絕對路徑。

模型按需透過有界詞法搜尋和檔案/行範圍讀取檢索資源；結果附帶來源中繼資料並受大小上限約束，不會自動把完整檔案放入上下文。目前不支援 OCR、RAR、7z、加密壓縮檔或遞迴解析巢狀壓縮檔。
## License
MIT

## 1.4.0 新增與變更能力

- `nexum-ai/integrations` 匯出四種 normalized Adapter 工廠：`createPlaywrightMcpBrowserAdapter`、`createChromeDevToolsBrowserAdapter`、`createBrowserUseMcpBrowserAdapter`、`createBrowserbaseBrowserAdapter`，對應 `playwright-mcp`、`chrome-devtools`、`browser-use-mcp`、`browserbase`。
- Adapter 只能由宿主選擇，不會自動切換 Provider 或回退本機瀏覽器；MCP Adapter 重用現有 `McpPort`/MCP Registry。
- 模型 Adapter（`chat-completions`、`messages`、`responses`）將網路、認證、逾時、限流與上游錯誤分類為穩定錯誤碼，並對診斷與憑據脫敏。

[Browser Runtime](../../docs/capabilities/browser.zh-TW.md)

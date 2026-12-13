# Nexum integrations — 環境能力配接器
[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · 繁體中文
本 README 說明 Nexum 的環境能力配接器。此套件維持清楚的公開邊界，可與 Nexum 其他 Runtime 層組合使用。

內建模型目錄包含 OpenAI、Anthropic、DeepSeek、Moonshot/Kimi、Qwen、GLM、MiniMax、
Mistral、Gemini 共 9 個官方配接器與 50 個 preset。所有 preset 都重用 Core 的協議中立
契約，憑據由使用者提供；自訂配接器仍可透過相同 subpath 註冊。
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
} from "@nexum/integrations/model-adapters"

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
## License
MIT

# Nexum integrations — 環境能力アダプター
[English](README.md) · [简体中文](README.zh-CN.md) · 日本語 · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
この README では Nexum の 環境能力アダプター を説明します。公開境界を明確に保ち、Nexum の他の Runtime 層と組み合わせて利用できます。

組み込みモデルカタログには、OpenAI、Anthropic、DeepSeek、Moonshot/Kimi、Qwen、
GLM、MiniMax、Mistral、Gemini の 9 公式アダプターと 50 個のプリセットが含まれます。
すべて Core のプロトコル中立な契約を再利用し、認証情報は利用者が提供します。
カスタムアダプターも同じ subpath から登録できます。
## モデル容量パラメータ

モデル preset は `contextWindow`（総コンテキスト容量）と、任意の
`maxOutputTokens`（検証済みの最大出力容量）を公開します。これはモデルメタデータであり、
Messages プロトコルの `maxTokens` とは異なります。後者のデフォルトは `8,192` で、上流の
`max_tokens` としてシリアライズされます。詳しくは[モデルアダプター容量リファレンス](../../docs/capabilities/model-adapters.ja-JP.md)を参照してください。

## インストール

```bash
npm install nexum-ai
```
## 機能説明

この README では Nexum の 環境能力アダプター を説明します。公開境界を明確に保ち、Nexum の他の Runtime 層と組み合わせて利用できます。

コード例とプロトコル/API 名称はそのまま保持しているため、そのままコピーして利用できます。
## 例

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
## 完全なリファレンス

章、パラメーター、境界の詳細は [README.md](README.md).


関連リンク

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-integrations.md](../../docs/modules/nexum-integrations.md)
## License
MIT

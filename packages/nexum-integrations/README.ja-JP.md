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
## 完全なリファレンス

章、パラメーター、境界の詳細は [README.md](README.md).


関連リンク

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-integrations.md](../../docs/modules/nexum-integrations.md)
## ファイル添付

対応拡張子: .txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum はテキスト、設定、ソースコード、Markdown、CSV、DOC/DOCX、PDF に加え、ZIP、TAR、TAR.GZ、TGZ アーカイブをサポートします。ChatSurface は 64 KiB 以下かつ推定 8,000 Token 以下のファイルだけをインライン化し、画像はサイズ制限付きのインラインマルチモーダル添付として扱います。

大きなファイルは Runtime が管理する Session 単位の添付 workspace にアップロードされ、プロジェクト workspace とは分離されます。約 8 MiB の再開可能なバイナリチャンク、冪等キー、チェックサム検証、状態ポーリングを使い、Prompt には添付参照だけを渡します。

モデルは必要なときだけ有界の語彙検索とファイル/行範囲読み取りで取得します。結果にはソースメタデータと上限があり、完全なファイルを自動的にコンテキストへ入れません。OCR、RAR、7z、暗号化アーカイブ、再帰的なネスト解析は未対応です。
## License
MIT

## 1.4.0 の新機能・変更

- `nexum-ai/integrations` は `createPlaywrightMcpBrowserAdapter`、`createChromeDevToolsBrowserAdapter`、`createBrowserUseMcpBrowserAdapter`、`createBrowserbaseBrowserAdapter`（ID: `playwright-mcp`、`chrome-devtools`、`browser-use-mcp`、`browserbase`）を公開します。
- Adapter はホストのみが選択し、Provider 自動切替やローカルブラウザ fallback はありません。MCP ベースの Adapter は既存 `McpPort`/MCP Registry を再利用します。
- モデル Adapter（`chat-completions`、`messages`、`responses`）はネットワーク・認証・タイムアウト・レート制限・上流障害を安定したコードへ分類し、診断をマスキングします。

[Browser Runtime](../../docs/capabilities/browser.ja-JP.md)

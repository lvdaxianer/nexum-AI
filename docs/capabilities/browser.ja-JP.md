# Browser Runtime

[English](browser.md) · [简体中文](browser.zh-CN.md) · [繁體中文](browser.zh-TW.md) · [Español](browser.es.md) · 日本語 · [한국어](browser.ko-KR.md) · [Português (Brasil)](browser.pt-BR.md)

Browser は Nexum のオプションモジュールで、Core の Browser Contract、Application の Runtime/Tool Catalog、Integrations の Adapter で構成されます。`browser` 未設定時に Runtime が Browser Session、Browser Tool、追加 MCP 接続を作ることはありません。MCP-backed Browser Adapter と Passthrough は、Application が注入する単一の MCP Registry を共有します。

## Normalized モード

`normalized` は選択された Provider を標準 Browser Tool（`browser_snapshot`、`browser_inspect_batch`、`browser_navigate`、`browser_click`、`browser_fill`、`browser_press`、`browser_scroll`、`browser_wait`、`browser_screenshot`、`browser_console_messages`、`browser_network_requests`、`browser_request`、`browser_login`）へ対応付けます。Adapter の capability descriptor が公開するツールを決め、未対応の能力は `browser_unsupported_capability` を返します。

### 独立 URL のバッチ巡回

`browser_inspect_batch` は URL ごとに `navigate -> observe` を順番に実行します。明示的に選択した Adapter が `browser.navigate` と `browser.observe` の両方を宣言する場合だけ、モデルの Tool catalog に登場します。

Core のスケジューラ（`nexum-ai/core` の `createNexumBrowserBatchScheduler` と `NEXUM_BROWSER_BATCH_DEFAULTS`）の既定上限は、1 バッチ最大 2 件、6 秒の時間予算、admission cost 8、失敗項目ごとの追加再試行最大 1 回です。URL 1 件の admission cost は 2 で、再試行は現在の項目だけを再実行し admission cost を追加しません。1 回のツール呼び出しは複数バッチをまたいで最大 32 件、各 2,048 文字までの URL を処理できます。

各項目は経過時間・試行回数・観察結果とともに `completed`、`failed`、`pending` を返します。1 件の失敗で他の結果を捨てず、全体状態は `completed`、`partial`、`failed` のいずれかになります。外部キャンセルでは未開始の項目だけが `pending` に残り、URL のユーザー名・パスワード・機密クエリ・フラグメントはマスクされます。

バッチは click、fill、press、login や任意リクエストを結合しません。動的なページ状態に依存する操作は最新の `observationID` と `revision` を持つ単一ステップのままです。

## Normalized Adapter

| Adapter ID | Provider | Backend | 説明 |
| --- | --- | --- | --- |
| `browser-use-mcp` | browser-use MCP | `headless-remote` | 接続済み MCP Server を再利用し、基本操作とスクショは `tools/list` に従う |
| `browserbase` | Browserbase | `headless-remote` | ホストの CDP Transport を再利用し、ローカル fallback なし |

`chrome-devtools`、`browser-use-mcp`、`browserbase` は `normalized` モードのみ対応です。Adapter はホストが登録し `adapterSelection` で明示的に選択します。Provider の自動切り替えやローカルブラウザへの暗黙フォールバックはありません。

Playwright MCP の例では、MCP Transport と認証情報はホスト側に置き、Adapter は接続済みの `serverID` だけを参照します：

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

`adapterRegistryOwnership` の既定値は `borrowed` です。Registry がこの Runtime 専用の場合だけ `owned` にすると、`runtime.close()` が Browser Session と Backend の後に Registry を閉じます。共有 Registry が途中で閉じられることはありません。

各 Browser Session は workspace と任意の owner Session に紐付きます。owner Nexum Session 削除時は MCP Session scope を外す前に Browser Page/Session を閉じ、Runtime 終了時にも同じ境界で残りのリソースを解放します。Browser Event は `browser.events` で EventSink に入り、スクリーンショットなどの大きな内容は `NexumBrowserArtifactStore` の参照として返ります。

### 上限付き診断・リクエスト・ログイン

- `browser_console_messages` と `browser_network_requests` は最大 500 件・テキスト最大 8 KiB の要約を返し、Network URL からユーザー名・パスワード・機密クエリを除去します。
- `browser_request` は HTTP(S) の `GET`、`POST`、`PUT`、`PATCH`、`DELETE` のみを許可し、body は最大 64 KiB、タイムアウトは最大 30 秒です。生の Header や機密 Header は拒否し、応答 Header はマスク、超過応答は安定したエラーになります。
- `browser_login` は `credentialRef`、任意の `loginURL`、タイムアウトだけを受け付け、パスワード・Cookie・Storage・Token は受け付けません。実際の秘密情報はホストの資格情報境界内で解決されます。
- いずれも Session/Workspace ownership と Browser Permission を通り、宣言された能力だけが公開されます。Adapter 設定に保存するのは `credentialRef`（例: `browserbase/api-key`）だけで、browser-use MCP の `browser_login` もこの `credentialRef` と一致する必要があります。

## Passthrough モード

標準化 Adapter がない MCP Server やベンダー固有ツールが必要な場合は、指定した Server だけを透過します：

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

Passthrough は生の MCP Tool を Browser Contract に偽装せず、MCP Registry と Session Tool Runtime を再利用します。`serverID`、`scope`、現在の Session の可視性に一致するツールだけがカタログに入り、設定がなければ通常の MCP 動作のままです。権限識別子は `mcp://<server>/<tool>` に対する `mcp.call` で、Session binding の分離を保ちます。MCP 登録、OAuth、Credential Store、Tool 更新のライフサイクルは変えません。

## セキュリティと能力の境界

- Adapter はホストが選択し、モデルによる Provider 切り替えや fallback はありません。
- 資格情報、Cookie、Storage、Authorization header、MCP Transport は Adapter 設定に入りません。
- 操作は snapshot の `observationID` と `revision` を持ち、古い参照は `browser_observation_stale` を返します。
- ベンダー固有または未マッピングの MCP Tool は Core の Browser Contract を拡張せず Passthrough に留めます。

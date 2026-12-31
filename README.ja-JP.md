# Nexum

[English](README.md) · [简体中文](README.zh-CN.md) · 日本語 · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md) · [npm](https://www.npmjs.com/package/nexum-ai) · [ドキュメント](docs/README.md) · [クイックスタート](QUICKSTART.md)

[![npm version](https://img.shields.io/npm/v/nexum-ai?label=npm&color=0f9ba8)](https://www.npmjs.com/package/nexum-ai)
[![npm downloads](https://img.shields.io/npm/dm/nexum-ai)](https://www.npmjs.com/package/nexum-ai)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Runtime: Bun >=1.4.4](https://img.shields.io/badge/runtime-Bun%20%3E%3D1.4.4-f9f1e1?logo=bun&logoColor=black)](https://bun.sh)

**UI 非依存 · プロトコル優先 · コンポーザブル**

Nexum は、UI 非依存・プロトコル優先・コンポーザブルな Agent Runtime です。ランタイムのセマンティクス、環境アダプター、アプリケーション構成、ネットワークプロトコル、ユーザー向け Surface を分離し、同じ Agent を Web、Desktop、TUI、CLI、社内アプリケーションで再利用できます。

Nexum は特定の UI に結び付いた完成済みチャット製品でも、すべての機能を一つの巨大な `Agent` クラスに詰め込むものでもありません。実用的なデフォルトを提供しながら、モデル、ストレージ、Host、MCP 接続、プロトコルクライアント、UI を置き換えられます。

### 抽象化が中核

セマンティクス、ストレージ、モデル、プロトコル、UI などの関心事は、すべて交換可能な Port の背後にあります。フレームワークを fork するのではなく、境界で実装を選んで Runtime を構成します。

![Nexum ライブデモ: 権限承認、Goal モード、並列サブエージェント](docs/assets/readme/goal-permission-subagents.gif)

実際のワークベンチでの記録: ツール呼び出しが構造化された権限承認のために一時停止し、
その後 Goal モードが並列サブエージェントを自律実行して結果を回収します——すべて
埋め込み可能な ChatSurface で描画されています。[MP4 版](docs/assets/readme/goal-permission-subagents.mp4)。

## ハイライト

![Nexum のサブエージェント: 親 Agent がコードレビューとスモークテストを二つの子 Session に並列委譲](docs/assets/readme/subagent-demo.gif)

一つの録画で全体像が分かります。メイン Agent が推論し、独立した二つの子 Session に作業を委譲し、ライブ状態を追跡して最終結果を収集します。すべてが埋め込み可能な ChatSurface に表示されます。[MP4 版](docs/assets/readme/subagent-demo.mp4)。

- **設計段階からコンポーザブル** — Core、Persistence、Integrations、Application、Protocol/Surface の五つの層が交換可能な Port の背後にあります。ランタイムのセマンティクスを変えずにモデル、ストレージ、トランスポート、UI を交換できます。[モジュール境界](#モジュールの分割)を参照してください。
- **サブエージェントの並列実行** — メイン Agent は `subagent`、`subagent_fork`、`subagent_collect` で子 Session に独立した作業を委譲できます。ChatSurface は子のライブ状態、読み取り専用のトランスクリプト、収集結果を表示します。[サブエージェントの利用](QUICKSTART.md#use-subagents)を参照してください。
- **再起動後も存続する Session** — durable inbox と順序付きイベントログ、SSE cursor により、クラッシュ、切断、デプロイ後も `lastSequence` から再開できます。
- **Core が強制する権限** — 危険なツール呼び出しは、プロンプトに任せず、構造化された承認プロトコルで一時停止・再開できます。
- **オンデマンドの Tools と Skills** — Skill 主導のレイジー Function Calling により、Session 単位のツールカタログを使い、MCP、HTTP、ローカル JavaScript 関数が一つの `NexumToolBinding` 契約を共有します。Skill、Function、Workflow、ライフサイクル Hook を一つの `@plugin` アクティベーションにまとめた第一級 Plugin パッケージを備え、requirement orchestration Plugin を内蔵します。
- **Browser Runtime の二つのモード** — オプトインの `normalized`（標準 Browser Contract）と MCP `passthrough` に対応し、明示的に選ぶ 4 つのアダプター（`playwright-mcp`、`chrome-devtools`、`browser-use-mcp`、`browserbase`）と、上限と予算を持つ適応型の `browser_inspect_batch` 一括検査を、単一の共有 MCP Registry 上で提供します。
- **モデルの自由** — HTTP 経由でランタイムのモデルレジストリを更新でき、画像とドキュメントを二段階のマルチモーダル解析にかけられます。
- **一つのパッケージですべての Surface** — `npm install nexum-ai` の後、`ChatSurface` をアプリケーションに埋め込むことも、同じ Runtime から CLI、TUI、HTTP/SSE を提供することもできます。

## 中核コンセプト

- **Skill 主導のレイジー Function Calling** — Session 単位でカタログを解決し、Provider は必要になるまで遅延
- **第一級 Plugin パッケージ** — `@plugin` 一括アクティベーションで Skill・Function・Workflow・ライフサイクル Hook を開放、オーケストレーション Plugin を内蔵
- **復旧可能なオーケストレーションライフサイクル** — Plugin の検証済み計画を Runtime が受け取り、Run/Task/Dispatch/Outbox と隔離された子 Session を永続化し、各 `WorkerDone` を検証します。各 child の settlement 後に親 Session を自動 wake し、親のモデル回の終了を目標完了とはみなしません。最大 8 件の並列 barrier と証拠付き終端を満たすまで継続し、重複 settlement、再起動復旧、取消はすべて冪等に収束します。完了した作業は明示的な `integrate` または `cleanup` まで review-ready に保持します。
- **Durable Inbox** — 実行前に受信を永続化し、`lastSequence` からクラッシュ後も再開
- **プロトコル強制の権限** — 危険呼び出しは Core が一時停止し、構造化された承認を待機
- **Goal Mode** — Session 単位で有効にする監督付き自律実行。Permission と Question を自動処理し、永続化された GoalRun は検証証拠で収束します。通常の質問応答は目標ループに入らず、OS/Host/Sandbox のハード境界も維持されます

## なぜ Nexum なのか

多くの Agent フレームワークはチャットループだけを提供し、復旧、権限、ツール、UI 統合は利用者に委ねます。Nexum はこれらをコンポーザブルなランタイムセマンティクスとして提供します。

| 関心事 | 一般的な Agent フレームワーク | Nexum |
| --- | --- | --- |
| タスク中のクラッシュや再起動 | メモリ上のループ状態を失う | durable inbox と順序付きイベントログから `lastSequence` で復旧 |
| 危険なツール呼び出し | プロンプトレベルのガードレール | Core が強制する権限ポリシーと承認プロトコル |
| ツールの公開範囲 | 毎回すべてのツールをプロンプトへ渡す | Session 単位のツールカタログと遅延ロード Provider |
| UI 統合 | フレームワーク固有の UI | UI 非依存のプロトコル、埋め込み可能な `ChatSurface` |
| モデル切り替え | コード変更と再デプロイ | HTTP で更新できるランタイムモデルレジストリ |

### コンポーザブルな設計

- Core、Persistence、Integrations、Application、Protocol/Surface の五層構成
- プロトコル優先: バージョン付き `nexum.runtime.v1` 契約。Client は Core や Server ではなく Protocol に依存
- 同じ Runtime で Web、Desktop、TUI、CLI、社内アプリケーションを提供

### 再起動後も存続する Session

- 入力は実行開始前に復旧可能な Session inbox へ durable に受け付けられます
- 順序付きイベントと SSE cursor により、切断や再起動後も `lastSequence` から再開できます
- Context compaction は復旧可能な要約を作り、Permission と Question は判断が届くまで実行を一時停止します

![ワークベンチでの権限承認](docs/assets/readme/en-permission.png)

### オンデマンドでロードされる Tools
- 添付メタデータは Tool Resolver Chain によるオンデマンド提供にも使えます：ホストが `NexumToolResolver` を明示登録（`toolResolvers` または `runtime.registerToolResolver`）すると、Runtime が各モデルリクエスト前に Session 単位の binding を解決します（ビルド済み Factory には `dataSource` が必須で、インポートで自動注入はされません）
- デフォルトのワークスペースツールは `read`/`write`/`delete`/`list`/`search`（`edit` は互換実行エイリアスのみ）で、ホストの組み込みツール名は同名の Function Calling ツールより優先されます

- Skill は frontmatter で必要なツールを宣言し、Host Provider は Session がツールカタログを解決するまで遅延ロードされます
- モデルには現在の Session に関係するツールだけが見え、Skill の変更は次のモデルリクエストで反映されます
- MCP、HTTP、ローカル JavaScript 関数が、権限、タイムアウト、キャンセル境界を含む同じ `NexumToolBinding` 契約を共有します。第一級 Plugin パッケージは Skill、Function、Workflow、ライフサイクル Hook を一つの `@plugin` アクティベーションにまとめ、組み込み requirement-orchestration Plugin が要件を並列サブエージェントに分解し、Plugin モデル推論を UI にリアルタイムストリーミングします

![検証済み Skill のレジストリ](docs/assets/readme/en-skills.png)

### モデルの自由

- ランタイムモデルレジストリを HTTP で更新し、能力を検査し、設定可能な retry と backoff を伴う安定したエラーコードを利用できます
- 二段階のマルチモーダルパイプラインでは、vision model が画像を解析してから task model に渡します。DOCX、PDF、CSV、XLSX はローカルで解析されます
- グローバルの role prompt と Session ごとの prompt は分離され、組み合わせ可能です

![マルチモーダル parser を含むランタイムモデル設定](docs/assets/readme/en-model.png)

### 一つのパッケージですべての Surface

- `npm install nexum-ai` 一度で、型付き ESM subpath から必要なものだけ import できます
- 埋め込み可能な `ChatSurface` はコンテナに応じたレイアウト、ライト/ダークテーマ、CSS variable 上書きに対応し、固定ページレイアウトを要求しません。Session ごとの Goal mode は Permission と Question を自動処理し、Goal 完了には検証証拠を必須とし、OS・Host・Sandbox のハード境界を維持します。
- CLI、TUI、HTTP/SSE Server を同じ Runtime から提供できます

### Browser Runtime：二つのモードと一括ページ検査

Browser は明示的なオプトインモジュールです。`browser` を設定しなければ、Runtime は Browser Session、Browser Tool、追加の MCP 接続を一切作成しません。MCP-backed Adapter と Passthrough は、Application が注入した同じ MCP Registry を共有します。

- **`normalized` と `passthrough` の分離**：`normalized` は `browser.adapterRegistry` と `browser.adapterSelection: { adapterID, mode: "normalized" }` で選んだ Adapter の宣言済み能力に対応する `browser_*` だけをモデルに公開し、選択した Server の生の MCP Tool をカタログから除外します。`passthrough`（`browser.passthrough: { serverID, scope? }`）は、標準 mapping がない Server やベンダー固有機能のために、元の `mcp__...` Tool を `serverID` と任意の `scope` で透過します。Passthrough 呼び出しは `mcp.call` とリソース `mcp://<server>/<tool>` に正規化されて権限ポリシーに入り、Session binding の隔離を維持します。
- **4 つの Normalized アダプター**：`playwright-mcp`、`chrome-devtools`、`browser-use-mcp`、`browserbase`（`nexum-ai/integrations` の `createPlaywrightMcpBrowserAdapter`、`createChromeDevToolsBrowserAdapter`、`createBrowserUseMcpBrowserAdapter`、`createBrowserbaseBrowserAdapter`）。Adapter はホストだけが選択でき、モデルが Provider を切り替えることはできません。失敗時に別の Provider やローカルブラウザへ黙って fallback することもありません。
- **上限付き診断・リクエストと安全なログイン**：Console/Network Tool は上限とマスキング済みの要約（最大 500 件、テキスト最大 8 KiB）を返します。`browser_request` は HTTP(S) メソッド、body（≤64 KiB）、タイムアウト（≤30 秒）を制限し、Header をマスキングします。`browser_login` は `credentialRef` のみを受け付け、実際の認証情報はホストの Credential 境界で解決されます。Browser Session は workspace と任意の owner Session に紐づき、owner Session 削除時や Runtime 終了時に冪等にクリーンアップされます。
- **`browser_inspect_batch` による独立 URL の一括検査**：選択した Adapter が `browser.navigate` と `browser.observe` の両方を明示している場合だけ Tool catalog に載ります。順番に `navigate -> observe` を実行し、Core の適応型スケジューラがバッチ境界（デフォルト：最大 2 項目、6 秒の時間予算、8 admission cost、失敗項目ごとに最大 1 回の追加リトライ）を制御します。1 回の呼び出しで最大 32 URL（各 URL 最大 2048 文字）を扱い、項目ごとの `completed`/`failed`/`pending` と全体の `completed`/`partial`/`failed` を返します。1 項目の失敗で他の成功結果は失われず、URL のユーザー名・パスワード・機密クエリ・Fragment はマスキングされます。クリック、入力、キー操作、ログインなど状態依存の操作は、最新の `observationID` と `revision` を伴う単一ステップ Tool のままです。

詳細な設定、ライフサイクル、安全境界は [Browser Runtime](docs/capabilities/browser.ja-JP.md) を参照してください。

## Nexum と Pi、OpenCode、Claude Code の比較

Pi、OpenCode、Claude Code はすぐに使える terminal-first の coding Agent です。Nexum は自分の Agent 製品を構築するチーム向けの、**埋め込み可能でプロトコル優先の Agent Runtime** で、同じ Runtime から CLI、TUI、ChatSurface も提供します。以下は 2026 年末時点の公開ドキュメントに基づく比較です。

| 観点 | Nexum (`nexum-ai`) | Pi (`pi-coding-agent`) | OpenCode | Claude Code |
| --- | --- | --- | --- | --- |
| 主な目的 | UI 非依存の Agent Runtime + 埋め込み UI | 最小で自己拡張可能な Agent Harness | 機能豊富な OSS coding Agent | 洗練された商用 coding Agent |
| ライセンスと費用 | MIT。モデルキーは持ち込み | MIT。モデルキーは持ち込み | MIT。BYOK、ローカルモデル、または Zen/Go | プロプライエタリ。Claude サブスクまたは API 従量課金 |
| モデル対応 | OpenAI（Responses）、Anthropic（Messages）、DeepSeek、Moonshot/Kimi、Qwen、GLM、MiniMax、Mistral、Gemini の 9 公式アダプターと 50 モデルプリセットを内蔵。Provider Catalog、カスタム互換エンドポイント、HTTP ホット更新に対応 | 15+ プロバイダー。セッション中の切り替えに対応 | Models.dev 経由で 75+ プロバイダーとローカルモデル | Anthropic Claude（API、Bedrock、Vertex） |
| 埋め込みと Surface | HTTP/SSE プロトコル、`ChatSurface` Web Component、CLI/TUI | TUI、print/JSON、RPC、Node プロセス内 SDK | TUI、Web/Desktop、IDE/ACP、`@opencode/client` | CLI、IDE 拡張、headless `-p`、Claude Agent SDK（TS/Python） |
| Tools・MCP・Skills | Skill 主導のレイジー Function Calling（Session 単位カタログ、Provider は解決まで遅延）。MCP + OAuth。Skills。オプションの Web 検索/取得。第一級 Plugin パッケージ（Skill + Function + Workflow + Hook + Loop Hook）。`@plugin` アクティベーションと自然言語ルーティング対応。組み込み requirement-orchestration Plugin。Plugin モデル推論を UI にリアルタイムストリーミング | 4 つの標準ツール（`read`/`write`/`edit`/`bash`）。TS 拡張 + Skills。組み込み/拡張 MCP | 完全なツールセット、MCP、Skills、プラグイン | 完全なツールセット、MCP、Skills、Hooks、プラグイン |
| サブエージェント | `subagent`、`subagent_fork`、`subagent_collect` とライブ UI を内蔵。requirement-orchestration Plugin が要件を並列子 Session に分解。持久化オーケストレーション ライフサイクル：WorkerDone 決済の永続化、8 子タスク完了バリア、冪等な復旧・再起動、決済ごとの親 Session 再開 | 標準未搭載。拡張/パッケージで追加 | 組み込みメイン Agent + バックグラウンドサブエージェント | 組み込みサブエージェント、fork サブエージェント、Agent Teams |
| 権限と復旧 | Core 強制の承認。durable inbox + 順序付きイベントログ（`lastSequence`） | 標準で承認ポップアップなし。ツリー構造の JSONL セッション（`/tree`） | 権限ルール、Build/Plan モード、ローカルスナップショット | きめ細かな権限、Hooks、Worktree、`/rewind` |
| ランタイムと保存 | Bun `>=1.4.4`。Memory、File、SQLite、PostgreSQL のポート | Node.js。ローカル JSONL セッションツリー | クライアント/サーバー（Bun）+ ローカル永続化 | Node.js。ローカル + クラウドセッション |
| マルチモーダル | アダプターによるネイティブ Vision 入力 + オプションの 2 段階 Vision 解析。DOCX、PDF、CSV、XLSX をローカル解析 | 選択モデル経由の画像入力 | 選択モデル経由の画像/PDF 入力 | Claude 向けに最適化された画像/PDF 入力 |
| **長所** | 明快な 5 層ポート構成。任意の UI/言語から駆動できるバージョン付きプロトコル。`ChatSurface` をそのまま埋め込み可能。公式モデルアダプター + Provider Catalog。クラッシュ復旧付き差し替え可能な DB 永続化。Core 強制の権限。第一級 Plugin パッケージとライフサイクル Hook（組み込み requirement orchestration：永続化 WorkerDone バリア、冪等決済） | 4 ツールと極小プロンプトによる極限のミニマリズムでトークン消費を抑制。TS 拡張でその場で自己改造し npm/git パッケージで共有可能。ツリー型セッション分岐。柔軟な TUI/RPC/SDK | 同カテゴリ最大の OSS エコシステム。75+ プロバイダーとローカルモデル。成熟した TUI、Web、Desktop、IDE/ACP。クライアント/サーバー構成。Agent、サブエージェント、MCP、Skills 内蔵 | Claude モデルとの緊密な共同最適化。Hooks、Skills、Worktree、rewind、Agent Teams が洗練。公式 TS/Python Agent SDK。強力な IDE/CI 連携 |
| **短所** | 1.0 でエコシステムはまだ小さい。Runtime/Server/CLI は Bun 必須（Node.js サーバー未対応）。Provider カタログは OpenCode より小規模（公式 9 社、50 モデル vs 75+）。ターミナル UI は実用重視 | サブエージェントと Plan モードは標準未搭載。権限ゲートやサンドボックスは標準なし（拡張が必要）。複数クライアント向けバックエンドではなくローカル JSONL 保存。埋め込み Web チャット UI なし | 軽量な埋め込みチャットライブラリではなくフル製品の Monorepo。2.0 のような大型更新でサーバー API の互換性が壊れる場合あり。モジュール/保存先の差し替えは Nexum のポート設計ほど柔軟ではない | クローズドソースで Anthropic モデルに依存。任意の OpenAI 互換やローカルモデルは不可。有料プランまたは API 予算が必要。Runtime はオープンで中立なプロトコルではない |
| **最適な用途** | 埋め込みチャット UI、バージョン付きプロトコル、差し替え可能な DB、耐久性のある復旧を備えた自社 Web/Desktop/社内 Agent 製品の構築 | 最小限のプロンプトオーバーヘッドで TypeScript から自由に改造できるターミナルハーネスを求める開発者 | 日常のターミナル、IDE、Desktop 開発で使う成熟したモデル非依存の OSS coding Agent | Anthropic Claude を全面的に採用し、最も洗練されたエンタープライズ向け Agent を即日使いたいチーム |

## なぜ Nexum という名前なのか

`Nexum` は「接続」や「結合」を意味します。Agent のセマンティクス、環境の能力、プロトコル、インタラクション Surface を接続する Runtime です。特定の UI や Agent の種類ではなく、部品の構成と再利用が目的なので、名前は単に Nexum としています。

## クイックスタート

`npm install nexum-ai` でパッケージをインストールし、Runtime を構成するか、Web アプリケーションに `ChatSurface` を埋め込みます。インストール、モデル設定、権限、prompt、サブエージェント、構成例は **[Quick Start Guide](QUICKSTART.md)** を参照してください。

### Goal Mode で Session を作成する

Session の作成時に `goalMode: true` を渡すと、すぐに Goal mode が有効になります。
省略した場合のデフォルトは `false` です。

```ts
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  goalMode: true,
})
```

Goal mode は監督付きの実行であり、モデルが「完了した」と答えただけで終わるものではありません。永続化 Goal、明示的な `successCriteria`、構造化オーケストレーションの受入条件、未完了の子タスクがある場合、Runtime は admission 時に 1 つの永続化 `GoalRun` を作成して使い続けます（`objective` と `criteria[]` を凍結し、`evidence[]` は検証境界が返す構造化事実だけを受理）。検証合格・証拠非空・凍結条件すべて充足の場合だけ `session.completed` が許可され、未完了または復旧可能な作業は同じ GoalRun で自動再開します。連続して進捗がなければ `needs_attention` になり、キャンセルや復旧不能な失敗では自動再開を停止します。

永続化 Goal を持たない通常の質問応答は、回答後にそのまま終了し、目標の自動ループに入りません。デフォルト Workbench でも通常 Prompt の前に走っていた暗黙の意図分類モデル呼び出しはなくなり、入力は直接メインモデルへ渡ります（requirement-orchestration Plugin は残っており、呼び出し側が明示的に有効化できます）。Goal mode では、合理的に推定できる選択はデフォルト値を採用して記録し、構造化 Question は自動回答され、「実行を開始してよいか」という計画確認は実行許可済みとして最初のステップへ進みます。取り消せない外部影響、明示的な安全境界、推定不可能な重要な業務ルールではユーザーを待つことができ、OS/Host/Sandbox のハード境界も維持されます。

終端イベントは `continuationAvailable`（`run.failed`、`session.failed`、`run.settled`）で安全に再開できるコンテキストの有無を伝えます。ChatSurface はユーザー入力待ち、権限待ち、復旧中、再開可能な失敗、再開不能な失敗、Goal 監督の各理由を別の状態として表示し、自動継続できない終端状態でタスクのタイマーを停止します。

## Nexum が解決する問題

Agent アプリケーションには、変化する速度の異なる関心事が含まれます。

- coding loop、Session、context compaction、権限、Skills などのランタイムセマンティクス
- モデル、ファイル、Shell、データベース、イベント、MCP などの環境能力
- HTTP、SSE、プロセス内呼び出しなどの transport 境界
- Web、Desktop、TUI、CLI、業務システムなどの presentation Surface

Nexum はこれらを独立して理解・交換できるようにします。Core はセマンティクスを持ち、Persistence と Integrations は環境能力を提供し、Application は Runtime を構成し、Protocol/Client/Server は境界を公開し、Surface は状態を表示します。

### 構造化エラー・タスク進捗パネル・権限境界

- **型付きエラー契約** — Core は `NexumErrorInfo`、`toNexumErrorInfo`、`isNexumErrorInfo` と `NEXUM_ERROR_CODES`、`NEXUM_ERROR_TYPES`、`NEXUM_ERROR_PHASES`、`NEXUM_RECOVERY_ACTIONS` を公開します（例: `NEXUM_MODEL_NETWORK_ERROR`、フォールバック `NEXUM_INTERNAL_ERROR`）。終端イベントは `failureCode` と併せて `error` を持ち、HTTP エラー応答も `errorCode`、`message`、`traceId` に加えて `error` を返せます。`NexumClientError.error` は認証情報・プロンプト・スタックを含まない安全な診断と `retryable`、`recoverable`、`recoveryAction` を提供します。
- **Goal の終端と継続** — `session.recovery.pending` は監督付き継続を `recovery: "goal_supervisor"` で表し、検証済み完了は `session.completed` かつ `data.goalVerified === true` の場合だけです。`run.failed`、`session.failed`、`run.settled` の `continuationAvailable` が安全に再開できるかを示します。既定 Workbench の通常プロンプトで暗黙の意図分類モデル呼び出しは行われません。
- **タスク進捗パネル** — `orchestration.task.updated` は `{ planID, task, progress }` を運びます。ChatSurface は折りたたみ可能な進捗バーとタスクごとの状態・依存関係・アクティビティ・失敗情報を表示し、オーケストレーションプランがなければ直接の子エージェント進捗を表示します。古いスナップショットで新しい状態や終端タスクを上書きしません。
- **完全アクセス権限ルール** — 明示的なグローバル `{ action: "*", resource: "*", effect: "allow" }` ルールは危険ツールを `ask` に落とさず許可しますが、明示的な `deny` が優先されます。OS・Host・Sandbox のハード境界は維持されます。

## Nexum でできること

- ストリーミング coding loop、tool call、結果、継続、終端状態
- Session の作成、復旧、更新、キャンセル、継続、並行実行境界
- 復旧可能な Session queue による durable prompt admission
- 権限チェック付きの file、Shell、workspace、Host capability
- 構造化された Question、Permission request、安全な一時停止
- project context、message history、context budget、compaction、recovery
- Skill の発見、登録、検証、呼び出し、更新イベント
- OpenAI-compatible model、model 設定、capability probe、Provider catalog
- MCP Server の登録、discovery、call、OAuth lifecycle
- オプションの Browser Runtime（`normalized`/`passthrough` 二モード、ホストが選ぶ 4 アダプター、上限付き診断・リクエストと `credentialRef` ログイン、適応型 `browser_inspect_batch`）
- 交換可能な Memory、Persistence、Event、Protocol Port
- JSON envelope、capability discovery、ordered event、SSE、stable error、restart recovery

これらは coding Agent、社内アシスタント、自動化ワークベンチ、長時間ジョブ、terminal Agent、埋め込みチャットコンポーネントに利用できます。

## モジュールの分割

```text
┌──────────────────────────────────────────────────────────────┐
│ Surface: Web · Chat · CLI · Desktop · TUI · enterprise app   │
│ レイアウト、操作、状態の投影                                 │
└──────────────────────────────┬───────────────────────────────┘
                               │ Client / Surface Adapter
┌──────────────────────────────▼───────────────────────────────┐
│ Protocol / Transport: Protocol · Client · Server              │
│ バージョン付き契約、envelope、error、event、HTTP/SSE          │
└──────────────────────────────┬───────────────────────────────┘
                               │ Runtime injection
┌──────────────────────────────▼───────────────────────────────┐
│ Application: Runtime Composer、Skill、Tool、Question          │
│ orchestration                                                 │
└───────────────┬──────────────────────────────┬────────────────┘
                │                              │
┌───────────────▼──────────────┐  ┌────────────▼────────────────┐
│ Core: runtime semantics       │  │ Environment: Persistence     │
│ Loop · Session · Permission   │  │ · Integrations               │
│ Context · Skill · Memory      │  │ File/Memory/SQLite/Model/Host│
└──────────────────────────────┘  └─────────────────────────────┘
```

依存方向の原則は、Core が実装パッケージを import しないこと、Persistence と Integrations が Port を実装すること、Application が構成を担うこと、Client が Core や Server に依存しないこと、Surface が Agent loop を複製しないことです。詳細は [モジュール境界](docs/architecture/module-boundaries.md) を参照してください。

## ドキュメント直接リンク

必要なガイドやリファレンスへ直接移動できます。順序立てて学ぶ場合は [Nexum ドキュメントセンター](docs/README.ja-JP.md) をご覧ください。

| カテゴリ | 直接リンク |
| --- | --- |
| **はじめに** | [クイックスタート（英語）](QUICKSTART.md) · [構成例一覧](docs/examples/README.zh-CN.md) · [フルスタックチャット例](docs/examples/full-stack-chat.zh-CN.md) |
| **モデルとツール** | [モデルとランタイム](docs/capabilities/model-runtime.ja-JP.md) · [モデルアダプターと Token 上限](docs/capabilities/model-adapters.ja-JP.md) · [ローカル JS 関数](docs/capabilities/local-functions.ja-JP.md) · [外部連携](docs/capabilities/integrations.ja-JP.md) · [Browser Runtime](docs/capabilities/browser.ja-JP.md) |
| **Agent の中核機能** | [Session](docs/capabilities/session.zh-CN.md) · [イベント、SSE とタスク進捗](docs/capabilities/events.ja-JP.md) · [コンテキストと履歴](docs/capabilities/context-and-history.zh-CN.md) · [Skills](docs/capabilities/skills.zh-CN.md) · [MCP ライフサイクル](docs/capabilities/mcp.zh-CN.md) |
| **拡張と Web アクセス** | [Plugin 統合ガイド](docs/capabilities/plugin-integration.zh-CN.md) · [Plugin 機能リファレンス（英語）](docs/capabilities/plugins.md) · [オプションの Web 検索（英語）](QUICKSTART.md#optional-web-access) |
| **UI とインタラクション** | [UI インタラクションプロトコル](docs/ui/interaction-protocol.zh-CN.md) · [Permission](docs/ui/permission.zh-CN.md) · [Question](docs/ui/question.zh-CN.md) · [UI 状態と信頼性](docs/ui/states.zh-CN.md) · [スタイルとテーマ](docs/ui/theming.zh-CN.md) |
| **パッケージと API リファレンス** | [モジュール API 索引](docs/modules/README.zh-CN.md) · [Core](docs/modules/nexum-core.zh-CN.md) · [Application](docs/modules/nexum-application.zh-CN.md) · [Chat Surface](docs/modules/nexum-chat-surface.zh-CN.md) · [Runtime API 案内](apis/README.ja-JP.md)（[完全な契約](apis/nexum.md)） |
| **アーキテクチャ** | [モジュール境界](docs/architecture/module-boundaries.zh-CN.md) · [ランタイムフロー](docs/architecture/runtime-flow.zh-CN.md) |

機能ドキュメントは中国語（簡体字）または英語のミラーがあります。各ページ上部の言語リンクで切り替えられます。

### イベント購読・切断復旧・タスク進捗パネル

イベント関連の説明は 1 つのページ [イベント、SSE とタスク進捗](docs/capabilities/events.ja-JP.md) にまとめられています：

- **購読と切断復旧**：[クイック購読とカーソル](docs/capabilities/events.ja-JP.md#2-quick-subscription)（Client `session.events()` と `curl -N`）、および `state.lastSequence`・`Last-Event-ID`・`onGap`・`410` の復旧ルール。
- **進捗イベントとフィールド**：完全なカタログ（第 4 節）と主要フィールド（第 5 節）。`session.started`、`run.started`、`tool.started` / `tool.completed`、`session.recovery.pending` などを網羅。
- **Goal / Orchestration / task スナップショットの組み合わせ**：`orchestration.plan.accepted` / `worker_done` / `plan.completed` は SSE ではなく **Execution Journal**（HTTP 取得、第 6 節）のレコードです。集計進捗は `state.orchestrations.verifiedTasks / totalTasks`、子タスク明細は `subagent.list` で取得します（第 7 節）。
- **実行可能な完全な例**：[タスク進捗パネルの完全な例](docs/capabilities/events.ja-JP.md#9-complete-task-progress-panel-example) を参照してください。

## 長時間タスクの安定性検証（12 時間目標）

2026-12-16、Goal Mode を有効にし、要件ドキュメントを添付した同一の永続
Session で、WorkOS の企業向け配信シナリオに対する 12 時間目標の長時間タスク
安定性検証を実施しました。**12 時間で 588,425 リクエストを処理し、サーバー側 5xx はゼロ、RPS はピーク 377。PostgreSQL 一時停止・接続 kill・強制終了の 3 種類の障害注入はすべて秒単位で自己回復し、ヘルスは常に正常を維持しました。**

> **要約**: 単一の永続 Session が 40–50 同時クライアントの長時間タスク混合負荷を 12 時間にわたって処理し、27 ラウンド（1 ラウンド 5 プロジェクト × 20 タスク）をすべての検証合格で完了。3 回の障害注入もユーザーへの影響ゼロで耐え抜いています。

| 寸法 | 指標 | 実測値 | 説明 |
| --- | --- | ---: | --- |
| サービスエラー | 5xx 応答 | **0** | 12 時間・588,425 リクエストでサーバーエラーなし |
| リクエスト量 | 観測リクエスト | **588,425** | サンプラー累計 |
| スループット | RPS | **ピーク 377** | 40–50 同時クライアントの混合負荷下で測定 |
| 並列性 | 同時クライアント | **40–50** | 長時間タスク混合負荷 |
| 障害復旧 | PostgreSQL 一時停止 | **8.1–12.1 秒** | サービスヘルスが復旧 |
| 障害復旧 | 接続 kill | **約 3 秒** | 接続プール待機数が 0 に復帰 |
| 障害復旧 | 強制終了 / グレースフル再起動 | **4.2–4.3 秒** | ヘルスは正常を維持 |
| Session の継続性 | 永続 Session | **1 Session** | Runtime 再接続とコンテキスト圧縮後に目標・事実・メトリクスを復元 |
| 長時間サイクル | 完了サイクル | **11** | 1 サイクル 8 タスク、状態遷移 8/8 |
| バッチ実行 | 自動ラウンド | **r1–r27 完了、r28 開始** | 1 ラウンド 5 プロジェクト × 20 タスク、状態検証 100/100、コメント 100、タグ 40、マイルストーン 10、承認 100、不変条件違反 0 |
| 実行状態 | health / database / inflight / awaiting | `ok` / `up` / `0` / `0` | 実行観測スナップショット |
| カウントエラー | 合計 / 種別 | **5,230 / すべて 4xx** | サービス側 5xx は 0 |
| インフラ | PostgreSQL | 16、Docker、ポート 35432 | `shared_buffers=128MB` |
| 実行スタック | API / worker / ホスト | JDK 21 + Spring Boot/Tomcat + HikariCP / Node worker / 10 コア macOS | Tomcat 200 スレッド、HikariCP 20 接続 |
| リソース使用量 | DB / エクスポート / 空きディスク | 1.1 GB / 17 GB / 135 GB | 実行観測スナップショット |
| 検証結果 | 自動テスト | 44/44 成功 | 完了タスク restore 修正を含む |
| フォローアップ | 通知件数 | 期待値 +2、実測 +1 | イベント意味論を継続確認 |

## プロジェクトの状態

Nexum には現在、Core、Persistence、Integrations、Application、Protocol、Server、Client、Surface のコンポーザブルな層が含まれています。File/SQLite Persistence、HTTP/SSE、CLI、権限、Question、Skills、MCP、実行復旧には実装または検証の入口があります。プロジェクトは交換可能な Port とバージョン付きプロトコルを通じて発展しています。

## ファイル添付

対応拡張子: .txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum はテキスト、設定、ソースコード、Markdown、CSV、DOC/DOCX、PDF に加え、ZIP、TAR、TAR.GZ、TGZ アーカイブをサポートします。ChatSurface は 64 KiB 以下かつ推定 8,000 Token 以下のファイルだけをインライン化し、画像はサイズ制限付きのインラインマルチモーダル添付として扱います。

大きなファイルは Runtime が管理する Session 単位の添付 workspace にアップロードされ、プロジェクト workspace とは分離されます。約 8 MiB の再開可能なバイナリチャンク、冪等キー、チェックサム検証、状態ポーリングを使い、Prompt には添付参照だけを渡します。

モデルは必要なときだけ有界の語彙検索とファイル/行範囲読み取りで取得します。結果にはソースメタデータと上限があり、完全なファイルを自動的にコンテキストへ入れません。OCR、RAR、7z、暗号化アーカイブ、再帰的なネスト解析は未対応です。

## Function Calling モジュール

単一の公開パッケージをインストールし、`nexum-ai/function-calling` と `/csv`、`/attachment`、`/workspace`、`/git`、`/browser`、`/web`、`/shell`、`/orchestration` の Group subpath からプロトコル優先の Tool を import できます。ビルドには含まれますが Agent へ自動注入されず、対象 Session に Tool または Tool Group を明示登録します。CSV は任意 SQL ではなく、有界な構造化 `inspect`、`sample`、`query`、`aggregate` を提供し、write/execute Group には明示的な capability が必要です。
## License

MIT

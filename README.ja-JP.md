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

![Nexum ワークベンチ: ストリーミング回答とツール呼び出し](docs/assets/readme/en-streaming.png)

## ハイライト

![Nexum のサブエージェント: 親 Agent がコードレビューとスモークテストを二つの子 Session に並列委譲](docs/assets/readme/subagent-demo.gif)

一つの録画で全体像が分かります。メイン Agent が推論し、独立した二つの子 Session に作業を委譲し、ライブ状態を追跡して最終結果を収集します。すべてが埋め込み可能な ChatSurface に表示されます。[MP4 版](docs/assets/readme/subagent-demo.mp4)。

- **設計段階からコンポーザブル** — Core、Persistence、Integrations、Application、Protocol/Surface の五つの層が交換可能な Port の背後にあります。ランタイムのセマンティクスを変えずにモデル、ストレージ、トランスポート、UI を交換できます。[モジュール境界](#モジュールの分割)を参照してください。
- **サブエージェントの並列実行** — メイン Agent は `subagent`、`subagent_fork`、`subagent_collect` で子 Session に独立した作業を委譲できます。ChatSurface は子のライブ状態、読み取り専用のトランスクリプト、収集結果を表示します。[サブエージェントの利用](QUICKSTART.md#use-subagents)を参照してください。
- **再起動後も存続する Session** — durable inbox と順序付きイベントログ、SSE cursor により、クラッシュ、切断、デプロイ後も `lastSequence` から再開できます。
- **Core が強制する権限** — 危険なツール呼び出しは、プロンプトに任せず、構造化された承認プロトコルで一時停止・再開できます。
- **オンデマンドの Tools と Skills** — Session 単位のツールカタログを使い、MCP、HTTP、ローカル JavaScript 関数が一つの `NexumToolBinding` 契約を共有します。
- **モデルの自由** — HTTP 経由でランタイムのモデルレジストリを更新でき、画像とドキュメントを二段階のマルチモーダル解析にかけられます。
- **一つのパッケージですべての Surface** — `npm install nexum-ai` の後、`ChatSurface` をアプリケーションに埋め込むことも、同じ Runtime から CLI、TUI、HTTP/SSE を提供することもできます。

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

- Skill は frontmatter で必要なツールを宣言し、Host Provider は Session がツールカタログを解決するまで遅延ロードされます
- モデルには現在の Session に関係するツールだけが見え、Skill の変更は次のモデルリクエストで反映されます
- MCP、HTTP、ローカル JavaScript 関数が、権限、タイムアウト、キャンセル境界を含む同じ `NexumToolBinding` 契約を共有します

![検証済み Skill のレジストリ](docs/assets/readme/en-skills.png)

### モデルの自由

- ランタイムモデルレジストリを HTTP で更新し、能力を検査し、設定可能な retry と backoff を伴う安定したエラーコードを利用できます
- 二段階のマルチモーダルパイプラインでは、vision model が画像を解析してから task model に渡します。DOCX、PDF、CSV、XLSX はローカルで解析されます
- グローバルの role prompt と Session ごとの prompt は分離され、組み合わせ可能です

![マルチモーダル parser を含むランタイムモデル設定](docs/assets/readme/en-model.png)

### 一つのパッケージですべての Surface

- `npm install nexum-ai` 一度で、型付き ESM subpath から必要なものだけ import できます
- 埋め込み可能な `ChatSurface` はコンテナに応じたレイアウト、ライト/ダークテーマ、CSS variable 上書きを備え、固定ページレイアウトを要求しません。Session ごとの Goal mode では ask-only 権限を自動承認できますが、明示的な deny と Host/Sandbox の安全チェックは維持されます
- CLI、TUI、HTTP/SSE Server を同じ Runtime から提供できます

## Nexum と Pi、OpenCode、Claude Code の比較

Pi、OpenCode、Claude Code はすぐに使える terminal-first の coding Agent です。Nexum は自分の Agent 製品を構築するチーム向けの、**埋め込み可能でプロトコル優先の Agent Runtime** です。同じ Runtime から CLI、TUI、ChatSurface も提供します。比較は公開ドキュメントに基づく概要です。

| 観点 | Nexum | Pi | OpenCode | Claude Code |
| --- | --- | --- | --- | --- |
| 主な目的 | UI 非依存 Runtime と埋め込み UI | 最小で拡張可能な Agent harness | 完成度の高い OSS coding Agent | 洗練された商用 coding Agent |
| モデル | OpenAI 互換 endpoint、HTTP 更新 | 多数の Provider | Models.dev 経由で多数の Provider | Anthropic Claude |
| Surface | HTTP/SSE、`ChatSurface`、CLI/TUI | TUI、RPC、Node SDK | TUI、Web/Desktop、IDE/ACP | CLI、IDE、headless、SDK |
| Tools/MCP/Skills | Session 単位の遅延ロード、MCP + OAuth | 少数の標準ツール、拡張機能 | 完全なツールセット、MCP、Skills | ツール、MCP、Skills、Hooks、Plugins |
| 復旧と権限 | Core 強制の承認、durable inbox、イベントログ | 拡張機能に依存 | 権限ルールと Session snapshot | 細かな権限、Hooks、Worktree、rewind |
| 最適な用途 | 自分の Web、Desktop、社内 Agent 製品 | 最小の terminal harness | 日常の端末、IDE、Desktop coding | Claude 中心の企業利用 |

## なぜ Nexum という名前なのか

`Nexum` は「接続」や「結合」を意味します。Agent のセマンティクス、環境の能力、プロトコル、インタラクション Surface を接続する Runtime です。特定の UI や Agent の種類ではなく、部品の構成と再利用が目的なので、名前は単に Nexum としています。

## クイックスタート

`npm install nexum-ai` でパッケージをインストールし、Runtime を構成するか、Web アプリケーションに `ChatSurface` を埋め込みます。インストール、モデル設定、権限、prompt、サブエージェント、構成例は **[Quick Start Guide](QUICKSTART.md)** を参照してください。

## Nexum が解決する問題

Agent アプリケーションには、変化する速度の異なる関心事が含まれます。

- coding loop、Session、context compaction、権限、Skills などのランタイムセマンティクス
- モデル、ファイル、Shell、データベース、イベント、MCP などの環境能力
- HTTP、SSE、プロセス内呼び出しなどの transport 境界
- Web、Desktop、TUI、CLI、業務システムなどの presentation Surface

Nexum はこれらを独立して理解・交換できるようにします。Core はセマンティクスを持ち、Persistence と Integrations は環境能力を提供し、Application は Runtime を構成し、Protocol/Client/Server は境界を公開し、Surface は状態を表示します。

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

## ドキュメント

[Nexum Documentation Center](docs/README.md) から始めてください。

- [Composition examples](docs/examples/README.md)
- [Capabilities](docs/capabilities/session.md)
- [Module API index](docs/modules/README.md)
- [Runtime API reference](apis/nexum.md)
- [UI interaction protocols](docs/ui/interaction-protocol.md)
- [Architecture](docs/architecture/module-boundaries.md)

すべての公開利用ページには中国語ミラーがあります。ページ上部の言語リンクで切り替えられます。

## プロジェクトの状態

Nexum には現在、Core、Persistence、Integrations、Application、Protocol、Server、Client、Surface のコンポーザブルな層が含まれています。File/SQLite Persistence、HTTP/SSE、CLI、権限、Question、Skills、MCP、実行復旧には実装または検証の入口があります。プロジェクトは交換可能な Port とバージョン付きプロトコルを通じて発展しています。

## License

MIT

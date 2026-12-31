# Nexum application — Runtime の構成
[English](README.md) · [简体中文](README.zh-CN.md) · 日本語 · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
この README では Nexum の Runtime の構成 を説明します。公開境界を明確に保ち、Nexum の他の Runtime 層と組み合わせて利用できます。
## インストール

```bash
npm install nexum-ai
```
## 機能説明

この README では Nexum の Runtime の構成 を説明します。公開境界を明確に保ち、Nexum の他の Runtime 層と組み合わせて利用できます。

コード例とプロトコル/API 名称はそのまま保持しているため、そのままコピーして利用できます。
## 例

```ts
import { createEmbeddedRuntime } from "nexum-ai/application"
import type { ModelPort } from "nexum-ai/core"

declare const model: ModelPort
const runtime = createEmbeddedRuntime({ model, defaultAgentMode: "plan" })
const session = await runtime.sessionService.create({
  directory: process.cwd(),
  name: "demo",
  mode: "build",
})
await runtime.codingLoop.run({ sessionID: session.sessionID, text: "检查当前项目" })
```
## 完全なリファレンス

章、パラメーター、境界の詳細は [README.md](README.md).


## Plugin モデルストリーム

Plugin のモデルサービスは、プロトコルに依存しない `reasoning`、`text`、`completed` の非同期増分を返す `NexumPluginModelPort.stream` を提供します。完全な可観測性が必要な Plugin は `stream` を利用し、`complete` は既存統合向けの便利なコレクターとして利用できます。ホストは Provider の実際の reasoning 増分を転送し、メイン Agent と共有する Session イベントストリームへ `plugin.model.*` イベントを公開します。Plugin は Provider の reasoning を独自の要約で置き換えてはいけません。

Provider が reasoning 増分を返さない場合、ホストは `plugin.model.reasoning.unavailable` を公開し、思考過程を作りません。UI は `plugin.model.*` と `data.pluginID` で区別しながら、Plugin の推論をメイン Agent と同じ画面に表示できます。

関連リンク

- [README.md](../../README.md)
- [README.md](../../docs/README.ja-JP.md)
- [nexum.md](../../apis/nexum.ja-JP.md)
- [nexum-application.md](../../docs/modules/nexum-application.ja-JP.md)
- [session-tool-runtime.md](../../docs/examples/session-tool-runtime.ja-JP.md)
- [plugin-integration.md](../../docs/capabilities/plugin-integration.ja-JP.md)
- [plugins.md](../../docs/capabilities/plugins.ja-JP.md)
## ファイル添付

対応拡張子: .txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum はテキスト、設定、ソースコード、Markdown、CSV、DOC/DOCX、PDF に加え、ZIP、TAR、TAR.GZ、TGZ アーカイブをサポートします。ChatSurface は 64 KiB 以下かつ推定 8,000 Token 以下のファイルだけをインライン化し、画像はサイズ制限付きのインラインマルチモーダル添付として扱います。

大きなファイルは Runtime が管理する Session 単位の添付 workspace にアップロードされ、プロジェクト workspace とは分離されます。約 8 MiB の再開可能なバイナリチャンク、冪等キー、チェックサム検証、状態ポーリングを使い、Prompt には添付参照だけを渡します。

モデルは必要なときだけ有界の語彙検索とファイル/行範囲読み取りで取得します。結果にはソースメタデータと上限があり、完全なファイルを自動的にコンテキストへ入れません。OCR、RAR、7z、暗号化アーカイブ、再帰的なネスト解析は未対応です。
## ツールとオンデマンド読み込み

- **デフォルトのワークスペースツール**：Application は Session ワークスペース内に限定して `read`、`write`、`delete`、`list`、`search` をデフォルト登録し、Host Port と Permission Policy を通します（`read`/`list`/`search` は `read` 権限、`write`/`delete` は `write` 権限）。旧 `edit` は互換実行エイリアスのみです。
- **添付メタデータによるツールの遅延解決**：`NexumRuntimeOptions.toolResolvers` または `runtime.registerToolResolver(...)` で `nexum-ai/function-calling/...` の Factory を登録します。Runtime は各モデルリクエスト前に添付メタデータ（`ready` 状態、ドット付き拡張子、MIME、サイズ）から Session 単位でカタログを解決します。
- **実行器と同名の優先順位**：`dataSource` 未設定の Factory はツールを提供しません。ホストのグローバル組み込みツール名（`attachment_search`/`attachment_read` など）は同名の Function Calling Group/Resolver ツールより優先され、スキーマが切り替わることはありません。詳しくは[Function Calling ガイド](../../packages/nexum-function-calling/README.ja-JP.md)。

## License
MIT

## 1.4.0 の新機能・変更

- `NexumRuntimeOptions.browser` はオプトインです。`adapterRegistry` + `adapterSelection` で normalized Adapter を選び、`passthrough` は `serverID`/`scope` で MCP ツールを絞り込みます。どちらも同一 MCP Registry を共有し、`browser_inspect_batch` は `browser.navigate` と `browser.observe` の両方がある時だけ公開されます。
- 編成の進捗は `NexumOrchestrationState` に投影され、指紋で重複排除した `orchestration.task.updated`（`{ planID, task, progress }`）として発行されます。

[Browser Runtime](../../docs/capabilities/browser.ja-JP.md)

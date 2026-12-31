# Nexum core — UI 非依存のランタイムセマンティクス
[English](README.md) · [简体中文](README.zh-CN.md) · 日本語 · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
この README では Nexum の UI 非依存のランタイムセマンティクス を説明します。公開境界を明確に保ち、Nexum の他の Runtime 層と組み合わせて利用できます。
## インストール

```bash
npm install nexum-ai
```
## 機能説明

この README では Nexum の UI 非依存のランタイムセマンティクス を説明します。公開境界を明確に保ち、Nexum の他の Runtime 層と組み合わせて利用できます。

コード例とプロトコル/API 名称はそのまま保持しているため、そのままコピーして利用できます。
## 例

```ts
import { createNexumCodingLoop, createNexumSessionService } from "nexum-ai/core"

const sessions = createNexumSessionService({
  store,
  executionStore,
  directoryValidator,
  defaultAgentMode: "plan",
})
const loop = createNexumCodingLoop({ model, sessions, tools, permission, context })
```
## 完全なリファレンス

章、パラメーター、境界の詳細は [README.md](README.md).


関連リンク

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-core.md](../../docs/modules/nexum-core.md)
## ファイル添付

対応拡張子: .txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum はテキスト、設定、ソースコード、Markdown、CSV、DOC/DOCX、PDF に加え、ZIP、TAR、TAR.GZ、TGZ アーカイブをサポートします。ChatSurface は 64 KiB 以下かつ推定 8,000 Token 以下のファイルだけをインライン化し、画像はサイズ制限付きのインラインマルチモーダル添付として扱います。

大きなファイルは Runtime が管理する Session 単位の添付 workspace にアップロードされ、プロジェクト workspace とは分離されます。約 8 MiB の再開可能なバイナリチャンク、冪等キー、チェックサム検証、状態ポーリングを使い、Prompt には添付参照だけを渡します。

モデルは必要なときだけ有界の語彙検索とファイル/行範囲読み取りで取得します。結果にはソースメタデータと上限があり、完全なファイルを自動的にコンテキストへ入れません。OCR、RAR、7z、暗号化アーカイブ、再帰的なネスト解析は未対応です。
## License
MIT

## 1.4.0 の新機能・変更

- **統一エラー**: `NexumErrorInfo`、`toNexumErrorInfo`、`isNexumErrorInfo` と `NEXUM_ERROR_CODES`、`NEXUM_ERROR_TYPES`、`NEXUM_ERROR_PHASES`、`NEXUM_RECOVERY_ACTIONS`（30 コード、`NEXUM_MODEL_NETWORK_ERROR`・`NEXUM_INTERNAL_ERROR` を含む）を公開。診断はホワイトリスト制で秘密情報やスタックを含みません。
- **GoalRun と Supervisor**: `decideNexumGoalSupervisor`、`createNexumGoalCriteria`、`replayNexumGoalRun` が永続化された Goal を管理します。判定は `continue`、`recover`、`completed`、`blocked`、`cancelled`、`needs_attention`（無進展の既定閾値 3）で、検証合格・証拠非空・凍結基準すべて合格の時だけ完了します。
- **Browser**: `createNexumBrowserAdapterRegistry`、`createNexumBrowserBatchScheduler`、`NEXUM_BROWSER_BATCH_DEFAULTS` を公開。`browser_inspect_batch` は上限付きバッチ（2 件・6 秒・`maxActionsPerBatch` 8・再試行 1 回）で動き、状態依存操作は `observationID`/`revision` を伴う単一ステップのままです。

[Browser Runtime](../../docs/capabilities/browser.ja-JP.md)

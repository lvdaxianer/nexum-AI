# Nexum protocol — バージョン付きデータとイベント契約
[English](README.md) · [简体中文](README.zh-CN.md) · 日本語 · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
この README では Nexum の バージョン付きデータとイベント契約 を説明します。公開境界を明確に保ち、Nexum の他の Runtime 層と組み合わせて利用できます。
## インストール

```bash
npm install nexum-ai
```
## 機能説明

この README では Nexum の バージョン付きデータとイベント契約 を説明します。公開境界を明確に保ち、Nexum の他の Runtime 層と組み合わせて利用できます。

コード例とプロトコル/API 名称はそのまま保持しているため、そのままコピーして利用できます。
## 例

```ts
import { NEXUM_API_PREFIX, NEXUM_PROTOCOL_VERSION, type NexumEvent } from "nexum-ai/protocol"

console.log(NEXUM_PROTOCOL_VERSION, NEXUM_API_PREFIX)
function consume(event: NexumEvent) { /* 按事件类型更新 UI */ }
```
## 完全なリファレンス

章、パラメーター、境界の詳細は [README.md](README.md).


## Plugin モデル推論プロトコル

`nexum.plugin-model.v1` は、Plugin がモデルを呼び出す際に Provider の実際のストリームを公開する方法を定義します。ホストは Provider が返した空でない reasoning 増分をそのまま `plugin.model.reasoning` として公開し、ホスト側の要約で置き換えたり、Provider が返していない思考過程を作ったりしてはいけません。

ライフサイクルは `plugin.model.started`、0 個以上の `plugin.model.reasoning`/`plugin.model.text`、最後に `plugin.model.completed` または `plugin.model.failed` です。reasoning 増分がなかった場合は `reason: "not_returned"` を持つ `plugin.model.reasoning.unavailable` を公開します。各イベントには `pluginID` と `invocationID` が含まれ、`runID` と `executionID` で親 Loop と関連付けます。

これらのイベントは既存の Session イベントストリームと SSE エンドポイントを再利用します。クライアントは `plugin.model.*` と `data.pluginID` で区別しながら、メイン Agent のイベントと同じ画面に表示できます。

関連リンク

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-protocol.md](../../docs/modules/nexum-protocol.md)
## ファイル添付

対応拡張子: .txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum はテキスト、設定、ソースコード、Markdown、CSV、DOC/DOCX、PDF に加え、ZIP、TAR、TAR.GZ、TGZ アーカイブをサポートします。ChatSurface は 64 KiB 以下かつ推定 8,000 Token 以下のファイルだけをインライン化し、画像はサイズ制限付きのインラインマルチモーダル添付として扱います。

大きなファイルは Runtime が管理する Session 単位の添付 workspace にアップロードされ、プロジェクト workspace とは分離されます。約 8 MiB の再開可能なバイナリチャンク、冪等キー、チェックサム検証、状態ポーリングを使い、Prompt には添付参照だけを渡します。

モデルは必要なときだけ有界の語彙検索とファイル/行範囲読み取りで取得します。結果にはソースメタデータと上限があり、完全なファイルを自動的にコンテキストへ入れません。OCR、RAR、7z、暗号化アーカイブ、再帰的なネスト解析は未対応です。
## License
MIT

## 1.4.0 の新機能・変更

- `NexumProtocolError` は Core に依存しない公開 DTO（`code`、`type`、`message`、`retryable`、`recoverable`、`recoveryAction`、`phase`、`fingerprint`、`diagnostics` 等）で、`NexumErrorPayload` は `errorCode` に加えて任意の `error` を持ちます。
- `NexumRunTerminalEventData` と `NexumRunSettledEventData` は `error` と `continuationAvailable` を持ち、`session.recovery.pending` は `goal_supervisor` に対応します。
- `orchestration.task.updated` は `NexumOrchestrationTaskUpdatedEventData`（`planID`、`task`、`progress`）で表され、Browser / `BrowserInspectBatch*` 型も公開されます。

[Browser Runtime](../../docs/capabilities/browser.ja-JP.md)

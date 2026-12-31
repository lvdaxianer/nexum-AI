# Nexum chat-Surface — 埋め込み可能な ChatSurface UI
[English](README.md) · [简体中文](README.zh-CN.md) · 日本語 · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
この README では Nexum の 埋め込み可能な ChatSurface UI を説明します。公開境界を明確に保ち、Nexum の他の Runtime 層と組み合わせて利用できます。
## インストール

```bash
npm install nexum-ai
```
## 機能説明

この README では Nexum の 埋め込み可能な ChatSurface UI を説明します。公開境界を明確に保ち、Nexum の他の Runtime 層と組み合わせて利用できます。

コード例とプロトコル/API 名称はそのまま保持しているため、そのままコピーして利用できます。
## 例

```ts
import type { ChatSurfaceProps } from "nexum-ai/chat-surface"
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"
```

```tsx
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"

export function ChatPanel(props: { sessionID: string; apiBaseUrl: string }) {
  return <ChatSurface sessionID={props.sessionID} client={{ baseUrl: props.apiBaseUrl }} locale="en-US" theme="light" title="Nexum Chat" showHeader={false} />
}
```
## Plugin モデル推論プロトコル

ChatSurface はメイン Agent と同じ Session SSE イベントストリームから Plugin モデルイベントを受け取ります。モデルが返した推論 `delta` は要約・書き換え・捏造をせず、そのまま表示します。`plugin.model.reasoning.unavailable` の場合も偽の思考内容は追加しません。

フロントエンドプロトコルは `nexum-ai/chat-surface` から公開されています。

```ts
import { CHAT_PLUGIN_MODEL_EVENT_TYPES, readChatPluginModelEvent } from "nexum-ai/chat-surface"
```

`plugin.model.started` は一時的な Plugin 状態を作成し、連続する `plugin.model.reasoning` は `invocationID` ごとにそのまま連結します。`plugin.model.completed` または `plugin.model.failed` は該当する呼び出しだけを終了します。`ChatItem.pluginID` と `ChatItem.pluginInvocationID` で発生元を識別し、追加のドロワーやレイアウト変更なしで既存のメッセージタイムラインに表示します。

## 完全なリファレンス

章、パラメーター、境界の詳細は [README.md](README.md).


関連リンク

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-chat-surface.md](../../docs/modules/nexum-chat-surface.md)
## ファイル添付

対応拡張子: .txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum はテキスト、設定、ソースコード、Markdown、CSV、DOC/DOCX、PDF に加え、ZIP、TAR、TAR.GZ、TGZ アーカイブをサポートします。ChatSurface は 64 KiB 以下かつ推定 8,000 Token 以下のファイルだけをインライン化し、画像はサイズ制限付きのインラインマルチモーダル添付として扱います。

大きなファイルは Runtime が管理する Session 単位の添付 workspace にアップロードされ、プロジェクト workspace とは分離されます。約 8 MiB の再開可能なバイナリチャンク、冪等キー、チェックサム検証、状態ポーリングを使い、Prompt には添付参照だけを渡します。

モデルは必要なときだけ有界の語彙検索とファイル/行範囲読み取りで取得します。結果にはソースメタデータと上限があり、完全なファイルを自動的にコンテキストへ入れません。OCR、RAR、7z、暗号化アーカイブ、再帰的なネスト解析は未対応です。
## License
MIT

## 1.4.0 の新機能・変更

- **進捗パネル**: `orchestration.task.updated` から進捗バー・件数・凡例・依存関係・活動・`failureCode` を描画し、計画がなければ直接の子エージェント進捗を表示します。
- **決定的マージ**: 古い `updatedAt` を無視し、タスク終端状態を保護し、不正なイベントを無視してもチャットを継続します。
- **結果表示**: `continuationAvailable` による再開可否、`goal_supervisor` の状態、`goalVerified === true` を分けて表示し、再開不可の終端でタイマーを停止して通知を重複させません。

[Browser Runtime](../../docs/capabilities/browser.ja-JP.md)

# Nexum surface-Adapter — UI とプロトコルの境界
[English](README.md) · [简体中文](README.zh-CN.md) · 日本語 · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)
この README では Nexum の UI とプロトコルの境界 を説明します。公開境界を明確に保ち、Nexum の他の Runtime 層と組み合わせて利用できます。
## インストール

```bash
npm install nexum-ai
```
## 機能説明

この README では Nexum の UI とプロトコルの境界 を説明します。公開境界を明確に保ち、Nexum の他の Runtime 層と組み合わせて利用できます。

コード例とプロトコル/API 名称はそのまま保持しているため、そのままコピーして利用できます。
## 例

```ts
import { createChatProtocolAdapter } from "nexum-ai/surface-adapter"

const adapter = createChatProtocolAdapter({ baseUrl: "http://127.0.0.1:4097" })
const history = await adapter.loadHistory({ sessionID })
```

```ts
import type { NexumFetch } from "nexum-ai/client"
import { createChatProtocolAdapter } from "nexum-ai/surface-adapter"

const authenticatedFetch: NexumFetch = async (input, init) => {
  const headers = new Headers(init?.headers)
  headers.set("Authorization", `Bearer ${await getAccessToken()}`)

  return globalThis.fetch(input, { ...init, headers })
}

const adapter = createChatProtocolAdapter({
  baseUrl: "https://api.example.com",
  fetch: authenticatedFetch,
})
```
## 完全なリファレンス

章、パラメーター、境界の詳細は [README.md](README.md).


関連リンク

- [README.md](../../README.md)
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-surface-adapter.md](../../docs/modules/nexum-surface-adapter.md)
## ファイル添付

対応拡張子: .txt、.md、.properties、.json、.yaml/.yml、.js/.ts、.py、.java、.go、.rs、.c/.cpp、.css/.html/.xml、.csv、.doc/.docx、.pdf、.zip、.tar、.tar.gz、.tgz。


Nexum はテキスト、設定、ソースコード、Markdown、CSV、DOC/DOCX、PDF に加え、ZIP、TAR、TAR.GZ、TGZ アーカイブをサポートします。ChatSurface は 64 KiB 以下かつ推定 8,000 Token 以下のファイルだけをインライン化し、画像はサイズ制限付きのインラインマルチモーダル添付として扱います。

大きなファイルは Runtime が管理する Session 単位の添付 workspace にアップロードされ、プロジェクト workspace とは分離されます。約 8 MiB の再開可能なバイナリチャンク、冪等キー、チェックサム検証、状態ポーリングを使い、Prompt には添付参照だけを渡します。

モデルは必要なときだけ有界の語彙検索とファイル/行範囲読み取りで取得します。結果にはソースメタデータと上限があり、完全なファイルを自動的にコンテキストへ入れません。OCR、RAR、7z、暗号化アーカイブ、再帰的なネスト解析は未対応です。
## License
MIT

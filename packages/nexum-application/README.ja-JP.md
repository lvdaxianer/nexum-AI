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
- [README.md](../../docs/README.md)
- [nexum.md](../../apis/nexum.md)
- [nexum-application.md](../../docs/modules/nexum-application.md)
- [session-tool-runtime.md](../../docs/zh-CN/examples/session-tool-runtime.md)
- [plugin-integration.md](../../docs/zh-CN/capabilities/plugin-integration.md)
- [plugins.md](../../docs/capabilities/plugins.md)
## License
MIT

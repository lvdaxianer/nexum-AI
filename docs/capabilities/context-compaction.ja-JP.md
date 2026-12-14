# コンテキスト圧縮

[English](context-compaction.md) · [简体中文](context-compaction.zh-CN.md) · [繁體中文](context-compaction.zh-TW.md) · [한국어](context-compaction.ko-KR.md) · [Español](context-compaction.es.md) · [Português (Brasil)](context-compaction.pt-BR.md)

Nexum はモデルへのリクエスト前に、モデルから見える入力をローカルで推定し、しきい値に達したら先にコンテキストを圧縮します。しきい値はモデルのコンテキストウィンドウから動的に求め、プロバイダーの tokenizer やリモートの token 計算 API は呼び出しません。

## デフォルトポリシー

```text
outputReserve = 有効で contextWindow より小さい maxOutputTokens
                それ以外は floor(contextWindow × 20%)
effectiveContext = contextWindow - outputReserve
threshold = min(effectiveContext, max(8000, floor(effectiveContext × 80%)))
```

`16,000` のウィンドウでは `10,240`、`32,000` のウィンドウで最大出力が `4,000` なら `22,400` がしきい値です。有効なウィンドウが不明または無効な場合は、フォールバックのコンテキストを `256,000 token` とし、その 30% にあたる `76,800 token` を出力用に予約し、しきい値は `143,360 token` になります。これらはポリシー値であり、プロバイダーの実際の tokenizer や上限を表すものではありません。

## カウント範囲

ローカル推定には、システム・ユーザー・アシスタントのメッセージ、思考、ツール呼び出しと結果、ツール定義、tool choice、添付ファイル、プロトコルのオーバーヘッドを含めます。画像・音声・ファイルは base64 のバイト数をそのままテキストとして数えず、上限付きの推定を使います。アダプターやプロトコル固有の推定器も同期・ローカルでなければなりません。

これは課金用の usage ではなく、圧縮を開始するための保守的な推定です。

## アダプターと UI

アダプターは検証済みの `contextWindow` と `maxOutputTokens` を preset に提供できます。アプリケーションはそれを Session のモデルスナップショットへ保存し、Core が各ステップで利用します。不明または不正な値は安全にフォールバックします。正の `compactionThreshold` は明示的に上書きでき、`0`・負数・非有限値は自動圧縮を無効にします。コンテキスト溢れからの回復では強制圧縮が可能です。

圧縮中の画面は既存の思考・進捗アニメーションを再利用し、空白だけを表示してはいけません。古いスナップショットには容量情報がない場合がありますが、`256,000 token` のコンテキストと `76,800 token` の出力予約で互換動作します。

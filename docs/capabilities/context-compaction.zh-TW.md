# 上下文壓縮

[English](context-compaction.md) · [简体中文](context-compaction.zh-CN.md) · [日本語](context-compaction.ja-JP.md) · [한국어](context-compaction.ko-KR.md) · [Español](context-compaction.es.md) · [Português (Brasil)](context-compaction.pt-BR.md)

Nexum 會在模型請求前於本機估算模型可見輸入，達到門檻時先壓縮上下文。門檻依模型視窗動態計算，不呼叫供應商 tokenizer 或遠端 token 計算介面。

## 預設策略

```text
outputReserve = 有效且小於 contextWindow 的 maxOutputTokens
                否則 floor(contextWindow × 20%)
effectiveContext = contextWindow - outputReserve
threshold = min(effectiveContext, max(8000, floor(effectiveContext × 80%)))
```

例如：`16,000` 視窗的門檻是 `10,240`；`32,000` 視窗並保留 `4,000` 輸出時，門檻是 `22,400`。未知或無效視窗假定總上下文為 `256,000 token`，預留 `76,800 token`（30%）輸出，所得壓縮門檻為 `143,360 token`；這些是政策值，不是供應商 tokenizer 或真實視窗的宣告。

## 計算範圍

本機估算包含系統、使用者、助手文字、思考內容、工具呼叫、工具結果、工具定義、工具選擇、附件與協定開銷。圖片、音訊和檔案使用有界估算，不把 base64 長度直接視為普通文字。適配器或協定可提供更精確的本機估算，但不得連網。

估算用於准入與壓縮，不用於計費；它可能與供應商 usage 不同，並且刻意偏保守。

## 適配器協定與界面

適配器可在 preset 宣告已驗證的 `contextWindow` 和 `maxOutputTokens`。應用層會將它們寫入 Session 模型快照，Core 在後續步驟使用快照。未知或非法值安全回退，不需要遠端 token API。

正數 `compactionThreshold` 可覆蓋自動值；`0`、負數或非有限值關閉自動壓縮；上下文溢位仍可強制壓縮。壓縮期間介面應沿用既有的思考/進度動畫，不應只顯示空白。舊快照沒有容量欄位時使用 `256,000 token` 上下文與 `76,800 token` 輸出預留。

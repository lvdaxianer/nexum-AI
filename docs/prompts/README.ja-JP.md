# Nexum プロンプト構成と関係マトリックス

[English](README.md) · [简体中文](README.zh-CN.md) · 日本語 · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

この文書は、Nexum のプロンプト、コンテキスト、Tool Definition の関係を説明する独立したリファレンスです。各層の責務、スコープ、注入時期、永続化、上書き規則、モデル主導の subAgent 委譲を定義します。

## 基本原則

Nexum はすべての指示を一つの巨大なプロンプトに連結しません。モデル呼び出しの前に、Runtime が次の情報を独立したソースとして組み立てます。

```text
製品コンテキスト
  + 組み込みデフォルト role ポリシー
  + カスタム global role
  + Session prompt
  + 言語ポリシー
  + Agent mode ポリシー
  + 有効化された Skill
  + プロジェクトコンテキスト
  + canonical history と現在の入力
  + Tool Definitions
  = 1 回のモデルリクエスト
```

- 組み込みデフォルト role は Runtime の基準であり、カスタム role で削除されません。
- カスタム global role は追加されます。製品の役割、文体、言語、チーム規約に使用します。
- Session prompt は一つの Session のタスク範囲と出力形式を定義します。
- モデルが複雑さを理解して委譲を選択し、Runtime は方針と `subagent` / `subagent_fork` の可用性、実行、権限、復旧を保証します。
- Tool Definition は system prompt ではありませんが、モデルが実行できる操作を決めるリクエストの一部です。

## プロンプト関係マトリックス

| 層 | ソース | 責務 | スコープ | 注入 | 永続化 | 上書き規則 | source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 製品コンテキスト | `packages/nexum-core/src/prompts/product-context.txt` | 製品境界と Runtime の意味 | すべての Runtime / Session | 毎回 | なし | 基盤層 | `runtime:product-context` |
| 組み込み default role | `packages/nexum-core/src/prompts/default-role.txt` | 役割、分解、複雑さ判定、subAgent 協業、検証 | すべての Runtime / Session | 毎回 | なし | カスタム role で削除不可 | `runtime:default-role` |
| カスタム global role | `rolePrompt.update({ prompt })` | 共通の役割、文体、言語、規約 | 一つの Runtime の全 Session | 毎回 | Role Prompt Store | default role に追加 | `runtime:custom-role` |
| Session prompt | `sessionPrompt` / `session.update` | 現在の範囲、制約、出力形式 | 一つの Session | Session の毎回 | Session メタデータ | Runtime 層を置換しない | `session:prompt` |
| 言語ポリシー | `language-*.txt` | 出力言語と推論言語 | 一つの Session | Session の毎回 | locale/profile | locale で選択 | `runtime:language-profile` |
| Agent mode | `agent-mode-plan.txt` | Plan モードの制限と計画ファイル | 現在の実行 | Plan のみ | mode は保存、本文は一時的 | 有効時のみ | `runtime:agent-mode` |
| Skill 指示 | Skill の `SKILL.md` | 専門ワークフローと境界 | 現在の Prompt で有効化 | Skill 解決後 | 登録情報のみ通常保存 | 権限と有効化が必要 | `skill:<skill-id>` |
| プロジェクトコンテキスト | Project Context Port | リポジトリの事実、規則、参照 | 現在のプロジェクト / Session | 必要に応じて | 原則なし | ソース設定に従う | ソース固有 ID |
| canonical history | Message Store | 過去の user / assistant / tool と永続的 system 事実 | 一つの Session | 毎回 | あり | 一時 prompt では置換しない | message source |
| 現在の入力 | `prompt({ text })` | 今回のタスク | 一つの Prompt | admission 後 | あり | 該当なし | user message |
| 動的 Runtime prompt | step 上限、継続、添付、圧縮 | 実行状態への対応 | 現在の step / run | 条件成立時のみ | 圧縮 summary のみ durable | Runtime 状態で決定 | Runtime ID |
| Tool Definition | Local / Skill / MCP / Plugin registry | 操作、引数、境界 | Session / 現在のリクエスト | 各 step 前 | なし | orchestration tool は削除不可 | tool name |

## 論理的な注入順序

```text
1. runtime:product-context
2. runtime:default-role
3. runtime:custom-role       （設定時）
4. session:prompt             （設定時）
5. runtime:language-profile
6. runtime:agent-mode         （Plan のみ）
7. skill:<skill-id>           （有効化時）
8. プロジェクトコンテキスト
9. canonical history + 現在の入力

Tool Definitions は messages とは別に渡される:
read / write / edit / shell / Skill / MCP / Plugin / subagent / subagent_fork
```

これは責務の順序です。圧縮や復旧によって history の実際のシリアライズ順は変わる場合があります。

## subAgent 委譲の流れ

```text
複雑なタスク
  -> default role が注入される
  -> モデルが複雑さと独立した境界を理解する
  -> subagent / subagent_fork を呼び出す
  -> Tool と権限を検証する
  -> 独立した child Session を作成する
  -> 子タスクを実行し、結果を通知する
  -> 親モデルが比較、検証、統合する
```

これは固定キーワード判定ではなく、モデル主導の Tool Calling です。Runtime は default role を常に残し、明示的な Workflow catalog があっても orchestration tool を保持し、子 Session の権限・取消・復旧・結算を管理します。

## 要件を置く場所

| 要件 | 推奨層 | 例 |
| --- | --- | --- |
| 全タスク共通の原則 | default role / Runtime policy | 複雑な作業を分解し検証する |
| チーム共通の習慣 | custom global role | 日本語で回答する |
| 現在のタスク範囲 | Session prompt | core だけを変更する |
| 専門ワークフロー | Skill | migration review |
| リポジトリの事実と規則 | Project context | `AGENTS.md` |
| 今回の目的 | Current Prompt | ログインを実装する |
| 実行可能な能力 | Tool / Plugin / MCP | ファイル、Shell、subAgent |

## デバッグチェックリスト

subAgent が呼ばれない場合は、次を確認します。

1. `subagent` capability が有効か。
2. リクエストに `runtime:default-role` があるか。
3. default role に複雑さ判定と委譲規則があるか。
4. Tool catalog に `subagent` / `subagent_fork` があるか。
5. 選択したモデルが Tool Calling に対応しているか。
6. 権限、並列数、深さ、timeout、親 Session 状態で拒否されていないか。

## 実装参照

- [default role](../../packages/nexum-core/src/prompts/default-role.txt)
- [Coding Loop](../../packages/nexum-core/src/index.ts)
- [Local Tools](../../packages/nexum-application/src/local-tools.ts)
- [Session Tool catalog](../../packages/nexum-application/src/session-tool-runtime.ts)

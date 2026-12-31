# `nexum-ai/core`

[English](nexum-core.md) · [简体中文](nexum-core.zh-CN.md) · [日本語](nexum-core.ja-JP.md) · [한국어](nexum-core.ko-KR.md) · [Español](nexum-core.es.md) · [Português (Brasil)](nexum-core.pt-BR.md) · [繁體中文](nexum-core.zh-TW.md)

Import types and ports from `nexum-ai/core`.

## Responsibility

Core is the UI-agnostic Agent runtime. It defines the domain ports and rules
for Models, Tools, Permissions, Questions, Sessions, Context, Memory, Skills,
Hosts, and MCP, and owns the Coding Loop, function calling, compaction, and
recovery semantics.

## Public API concepts

| API | Important input | Use |
| --- | --- | --- |
| `ModelPort.prompt(input)` | `sessionID`, `text`, `messages`, `tools`, `signal` | Stream one model request |
| `NexumCodingLoop.run(input)` | `sessionID`, `text` | Run a task with tools and interactions |
| `NexumSessionService.create(input)` | `directory`, optional `name` | Create a Session |
| `ToolPort.execute(request)` | Session, tool, action, resource, input | Execute an authorized tool request |
| `createNexumToolResolverChain` | `NexumToolResolver` list (`resolverID`, optional `priority`, `resolve(context)`) | Resolve isolated per-request Tool bindings from Session and attachment metadata; also exported from `nexum-ai/core/tools` |
| `NexumRolePromptStore.update(prompt)` | `prompt` | Update the Runtime role prompt |

The Coding Loop assembles history, role prompt, Skills, and project context into
the model-visible messages. A user's task is `text`; it is not the role prompt.

## Port boundaries

`ModelPort` streams model output, `ToolPort` executes approved tools,
`PermissionPort` handles decisions, `SessionStore` and `MessageStore` persist
state, and `HostPort`/`MemoryPort`/`McpPort` connect environment capabilities.
Application and Integration modules provide the default implementations.

Core must not depend on HTTP, a UI, a concrete model SDK, or a concrete
Persistence adapter. See [module boundaries](../architecture/module-boundaries.md).

## Runtime semantics in one request

The Coding Loop receives a Session ID and user `text`, reloads canonical
history, adds the Runtime role prompt, project context, Skills, and allowed
tools, then performs one explicit model step. Tool calls, Permission, Question,
compaction, retry, cancellation, and terminal states are emitted as facts for
the Protocol and Surface layers.

`ModelPort`, `ToolPort`, `PermissionPort`, `SessionStore`, `MessageStore`,
`HostPort`, `MemoryPort`, and `McpPort` are replacement boundaries. Core owns
their contracts and domain errors, not their external implementations.

## 1.4.0 の新機能・変更

- **統一エラー**: `NexumErrorInfo`、`toNexumErrorInfo`、`isNexumErrorInfo` と `NEXUM_ERROR_CODES`、`NEXUM_ERROR_TYPES`、`NEXUM_ERROR_PHASES`、`NEXUM_RECOVERY_ACTIONS`（30 コード、`NEXUM_MODEL_NETWORK_ERROR`・`NEXUM_INTERNAL_ERROR` を含む）を公開。診断はホワイトリスト制で秘密情報やスタックを含みません。
- **GoalRun と Supervisor**: `decideNexumGoalSupervisor`、`createNexumGoalCriteria`、`replayNexumGoalRun` が永続化された Goal を管理します。判定は `continue`、`recover`、`completed`、`blocked`、`cancelled`、`needs_attention`（無進展の既定閾値 3）で、検証合格・証拠非空・凍結基準すべて合格の時だけ完了します。
- **Browser**: `createNexumBrowserAdapterRegistry`、`createNexumBrowserBatchScheduler`、`NEXUM_BROWSER_BATCH_DEFAULTS` を公開。`browser_inspect_batch` は上限付きバッチ（2 件・6 秒・`maxActionsPerBatch` 8・再試行 1 回）で動き、状態依存操作は `observationID`/`revision` を伴う単一ステップのままです。
- **権限**: グローバル `{ action: "*", resource: "*", effect: "allow" }` は危険ツールの `ask` 降格を防ぎ、明示 `deny` は引き続き優先されます。永続 Goal のない通常の質問は回答で終わり、計画承認後は OS/Host/Sandbox 境界内で即実行に進みます。

[Browser Runtime](../capabilities/browser.ja-JP.md)

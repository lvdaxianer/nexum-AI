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

## 1.4.0 新增與變更能力

- **統一錯誤契約**：匯出 `NexumErrorInfo`、`toNexumErrorInfo`、`isNexumErrorInfo` 與 `NEXUM_ERROR_CODES`、`NEXUM_ERROR_TYPES`、`NEXUM_ERROR_PHASES`、`NEXUM_RECOVERY_ACTIONS`（30 個錯誤碼，含 `NEXUM_MODEL_NETWORK_ERROR` 與保底 `NEXUM_INTERNAL_ERROR`）。診斷欄位採白名單，不含憑據、Prompt 或堆疊。
- **GoalRun 與監督器**：`decideNexumGoalSupervisor`、`createNexumGoalCriteria`、`replayNexumGoalRun` 支撐持久化 `GoalRun`（`goal.started`、`goal.criteria.frozen`、`goal.evidence.recorded`、`goal.decision`）。決策為 `continue`、`recover`、`completed`、`blocked`、`cancelled`、`needs_attention`（預設無進展閾值 3）；只有驗證通過、證據非空且所有凍結條件通過才完成。
- **Browser 基礎能力**：匯出 `createNexumBrowserAdapterRegistry`、`createNexumBrowserBatchScheduler`、`NEXUM_BROWSER_BATCH_DEFAULTS`。`browser_inspect_batch` 分批執行獨立 URL 的 `navigate -> observe`（預設每批 2 項、6 秒、`maxActionsPerBatch` 8、重試 1 次）；狀態操作仍為單步並檢查 `observationID`/`revision`。
- **權限與目標邊界**：全域 `{ action: "*", resource: "*", effect: "allow" }` 直接放行危險工具，不再降級為 `ask`，明確 `deny` 仍優先。無持久 Goal 的一般問答不進入目標迴圈，計畫確認後直接推進，OS/Host/Sandbox 硬邊界不變。

[Browser Runtime](../capabilities/browser.zh-TW.md)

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

## Release 1.4.0 capabilities

- **Unified errors**: `NexumErrorInfo`, `toNexumErrorInfo`, `isNexumErrorInfo` and the `NEXUM_ERROR_CODES`, `NEXUM_ERROR_TYPES`, `NEXUM_ERROR_PHASES`, `NEXUM_RECOVERY_ACTIONS` constants classify failures safely (30 codes including `NEXUM_MODEL_NETWORK_ERROR` and fallback `NEXUM_INTERNAL_ERROR`). Diagnostics are whitelisted and never include credentials, prompts, or stacks.
- **GoalRun and Supervisor**: `decideNexumGoalSupervisor`, `createNexumGoalCriteria`, and `replayNexumGoalRun` back durable `GoalRun` state. Facts (`goal.started`, `goal.criteria.frozen`, `goal.evidence.recorded`, `goal.decision`) freeze objective/criteria and accept only verification-boundary evidence. Decisions are `continue`, `recover`, `completed`, `blocked`, `cancelled`, and `needs_attention` (default no-progress threshold: 3). Only verified non-empty evidence plus all frozen criteria passing permits verified completion.
- **Browser primitives**: Core exports `createNexumBrowserAdapterRegistry`, `createNexumBrowserBatchScheduler`, and `NEXUM_BROWSER_BATCH_DEFAULTS`. `browser_inspect_batch` batches independent `navigate -> observe` work (defaults: 2 items, 6 s, maxActionsPerBatch 8, 1 retry); stateful actions stay single-step with `observationID`/`revision`.
- **Permissions**: a global `{ action: "*", resource: "*", effect: "allow" }` rule bypasses dangerous-tool `ask` downgrades, while explicit `deny` still wins. Plain questions without a durable Goal do not enter the goal loop; plan confirmation advances directly to execution, within hard OS/Host/Sandbox boundaries.

[Browser Runtime](../capabilities/browser.md)

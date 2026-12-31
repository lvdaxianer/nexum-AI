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

## Novidades da versão 1.4.0

- **Erros unificados**: `NexumErrorInfo`, `toNexumErrorInfo`, `isNexumErrorInfo` e as constantes `NEXUM_ERROR_CODES`, `NEXUM_ERROR_TYPES`, `NEXUM_ERROR_PHASES`, `NEXUM_RECOVERY_ACTIONS` (30 códigos como `NEXUM_MODEL_NETWORK_ERROR` e `NEXUM_INTERNAL_ERROR`). Diagnóstico por lista de permissões, sem credenciais, prompts ou stacks.
- **GoalRun e Supervisor**: `decideNexumGoalSupervisor`, `createNexumGoalCriteria` e `replayNexumGoalRun` gerenciam fatos duráveis (`goal.started`, `goal.criteria.frozen`, `goal.evidence.recorded`, `goal.decision`). Decisões `continue`, `recover`, `completed`, `blocked`, `cancelled`, `needs_attention` (limite de falta de progresso padrão 3); só conclui com verificação aprovada, evidência não vazia e critérios congelados atendidos.
- **Browser**: `createNexumBrowserAdapterRegistry`, `createNexumBrowserBatchScheduler` e `NEXUM_BROWSER_BATCH_DEFAULTS`; `browser_inspect_batch` usa lotes limitados (2 itens, 6 s, `maxActionsPerBatch` 8, 1 repetição) e ações com estado continuam em passo único com `observationID`/`revision`.
- **Permissões**: `{ action: "*", resource: "*", effect: "allow" }` global evita rebaixamento para `ask`, mas `deny` explícito vence. Perguntas comuns sem Goal durável terminam ao responder, e plano aprovado segue direto dentro de OS/Host/Sandbox.

[Browser Runtime](../capabilities/browser.pt-BR.md)

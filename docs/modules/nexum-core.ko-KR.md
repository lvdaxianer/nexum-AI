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

## 1.4.0 새 기능 및 변경

- **통합 오류**: `NexumErrorInfo`, `toNexumErrorInfo`, `isNexumErrorInfo`와 `NEXUM_ERROR_CODES`, `NEXUM_ERROR_TYPES`, `NEXUM_ERROR_PHASES`, `NEXUM_RECOVERY_ACTIONS`(30개 코드, `NEXUM_MODEL_NETWORK_ERROR`·`NEXUM_INTERNAL_ERROR` 포함)를 공개합니다. 진단 필드는 화이트리스트 방식으로 자격 증명·프롬프트·스택을 포함하지 않습니다.
- **GoalRun과 Supervisor**: `decideNexumGoalSupervisor`, `createNexumGoalCriteria`, `replayNexumGoalRun`이 영속적 GoalRun을 관리합니다. 결정은 `continue`, `recover`, `completed`, `blocked`, `cancelled`, `needs_attention`(기본 무진전 임계값 3)이며 검증 통과·증거 비어 있지 않음·동결 기준 모두 충족 시에만 완료됩니다.
- **Browser**: `createNexumBrowserAdapterRegistry`, `createNexumBrowserBatchScheduler`, `NEXUM_BROWSER_BATCH_DEFAULTS`를 제공합니다. `browser_inspect_batch`는 제한된 배치(2개, 6초, `maxActionsPerBatch` 8, 재시도 1회)로 실행되고 상태 변경 작업은 `observationID`/`revision`을 가진 단일 단계로 유지됩니다.
- **권한**: 전역 `{ action: "*", resource: "*", effect: "allow" }`는 위험 도구의 `ask` 강등을 막지만 명시적 `deny`가 우선합니다. 영속 Goal이 없는 일반 질문은 답변 후 종료되고 계획 승인 후 OS/Host/Sandbox 경계 안에서 바로 실행합니다.

[Browser Runtime](../capabilities/browser.ko-KR.md)

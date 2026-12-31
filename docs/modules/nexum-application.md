# `nexum-ai/application`

[English](nexum-application.md) · [简体中文](nexum-application.zh-CN.md) · [日本語](nexum-application.ja-JP.md) · [한국어](nexum-application.ko-KR.md) · [Español](nexum-application.es.md) · [Português (Brasil)](nexum-application.pt-BR.md) · [繁體中文](nexum-application.zh-TW.md)

Import from the one published package: `nexum-ai/application`.

## Responsibility

Application is Nexum's Runtime Composer. It combines Core ports, Persistence
stores, and Integration adapters into a runnable Runtime with Session, Coding
Loop, Skill, Tool, Question, Permission, and Event services. It is not an HTTP
API and does not render UI.

## Public API

```ts
import { createLocalRuntime } from "nexum-ai/application"

const runtime = createLocalRuntime({ dataDirectory: ".nexum" })
const session = await runtime.sessionService.create({ directory: process.cwd() })
await runtime.close()
```

| API | Use |
| --- | --- |
| `createEmbeddedRuntime(options?)` | In-memory runtime, embedding, and short-lived tasks |
| `createLocalRuntime(options?)` | File-backed local runtime and restart recovery |
| `createSqliteRuntime(options?)` | SQLite transactions and durable recovery |
| `createDefaultRuntime` | Alias for the local default runtime |
| `createNexumQuestionPort`, `createNexumSkillRegistry`, `createNexumToolRegistry` | Compose application services |
| `createNexumSessionToolRuntime` | Resolve Skill Tool declarations into a lazy Session catalog |
| `NexumRuntime.registerToolResolver` / `NexumRuntimeOptions.toolResolvers` | Register metadata-driven `NexumToolResolver`s for per-model-request lazy Tool bindings |

### Common options

| Option | Meaning |
| --- | --- |
| `model` | Inject a custom `ModelPort` |
| `modelConfig` | Store and load model configuration |
| `rolePrompt` | Runtime-level system instruction |
| `rolePromptFile` | File used to store the role prompt |
| `dataDirectory` | File Persistence directory |
| `databasePath` | SQLite database path |
| `host`, `sandbox` | File/Shell capabilities and safety boundary |
| `skillRoot` | Optional managed Skill storage root; defaults to the current user's home directory, explicit values must be absolute |
| `builtins` | Builtin Skill `{ name, path }` entries installed into `<skillRoot>/.nexum/skills` |
| `skillToolProviders` | Host-registered local, MCP, HTTP, or other Skill Tool Providers |
| `mcp` | Inject an MCP port |
| `loopHooks` | Optional host `NexumLoopHookPort` run before Plugin Loop Hooks (Plugin `runtimeMessages` first, host messages second), before dynamic Tool catalog resolution |
| `persistence` | Replace the complete default storage composition |

The most common members are `sessionService`, `codingLoop`, `sessionToolRuntime`, `rolePrompt`,
`permissionBroker`, `questionPort`, `eventHub`, and `messageStore`. See the
[Session guide](../capabilities/session.md) for the next call after creating a
Runtime.

### Session Skill runtime

The Runtime also composes `sessionSkillRuntime` from the Core
`NexumSessionSkillBindingStore` Port, the global Skill Registry, and the
Permission Port. It provides `list`, `enable`, `disable`, and digest
`reconcile` operations. `enable` validates a ready global Skill and evaluates
`skill.use` in the target Session; every model request then reconciles and
injects enabled Session Skills automatically.

This service has no Persistence implementation knowledge. `createEmbeddedRuntime`
can use the in-memory Port, `createLocalRuntime` uses the File Port, and
`createSqliteRuntime` uses the SQLite Port. The PostgreSQL package is currently
not-ready but keeps the same composition contract. Session Skill state is
Session-scoped; global Skill registration remains Runtime-scoped, and explicit
`@skill` references remain prompt-scoped.

## Runtime and port mapping

| Application member | Composed from | Responsibility |
| --- | --- | --- |
| `sessionService`, `codingLoop` | Core + stores + Model/Host | Session lifecycle and execution |
| `permissionBroker`, `questionPort` | Core + interaction/policy stores | Pending interactions and replies |
| `skillRegistry`, `skillInvocation`, `toolRegistry` | Core + Skill/Host | Discovery, permission, and execution |
| `sessionSkillRuntime` | Core binding Port + Skill Registry + Permission | Session Skill selection, digest reconciliation, and automatic invocation input |
| `eventHub`, `messageStore` | Persistence | Event delivery and message history |
| `modelConfig`, `rolePrompt`, `modelProbe` | Persistence + Integrations | Model setup, role prompt, and probing |
| `memory`, `host`, `mcp` | Persistence/Integrations | Context memory, files, and external capabilities |

Application is the layer that composes these pieces. Server maps the result to
Protocol; a UI must not depend on Application's internal composition objects.

## Subagent runtime

Application composes Core's `NexumSubagentCoordinator` and registers the local
`subagent` and `subagent_fork` tools. A tool returns an activation receipt as
soon as the child is admitted; Core owns parent/child validation, depth and
concurrency limits, idempotency, cancellation, and recovery. The child keeps
its own Session history and event stream. The parent receives only safe
`subagent.*` summary events, so a ChatSurface never copies the child transcript
into the parent conversation.

From the user's perspective, the main Agent can delegate through ordinary
natural language, such as “Start a subagent to implement the login page and
add tests.” The model chooses `subagent` or `subagent_fork` through Tool
Calling after Application exposes the definitions; Application validates the
tool input and Core runs the child. This is not a fixed keyword matcher and
`@subagent` is not a special mention. If the Subagent Runtime is not
configured, the tools are not exposed and natural language alone cannot create
a child.

File, SQLite, and PostgreSQL runtime creators wire their corresponding
Persistence subagent store. Startup recovery scans `starting` and `running`
entries asynchronously and retries only within the configured recovery budget.
Children that cannot continue or exhaust the budget become `inactive`; the
parent Session is not failed. Recovery is best effort and does not delay Server
readiness.

This preserves the dependency boundary: Schema feeds Core and Protocol, Core
and Protocol feed Server, and Client/ChatSurface use Protocol APIs without
depending on Core, stores, or child transcript internals.

## Choosing a Runtime creator

Use `createEmbeddedRuntime()` for in-process experiments and short-lived tasks,
`createLocalRuntime()` for a local application that needs file recovery, and
`createSqliteRuntime()` for a Server or a transactional durable store. Start
with a creator and replace an option only when a boundary really needs to
change.

## Release 1.4.0 capabilities

- `NexumRuntimeOptions.browser` is opt-in. `browser.adapterRegistry` + `browser.adapterSelection` select one normalized adapter; `browser.passthrough` filters raw MCP tools by `serverID` and optional `scope`. Both share the single injected MCP Registry, and `browser_inspect_batch` appears only when the adapter declares `browser.navigate` and `browser.observe`.
- Orchestration progress is projected to `NexumOrchestrationState` and published as `orchestration.task.updated` with `{ planID, task, progress }`, deduplicated by state/task fingerprint. Blocked dependency propagation and safe `activity` / `failureCode` summaries keep Surface consumers read-only and bounded.
- Goal-supervised recovery emits `session.recovery.pending` with `recovery: "goal_supervisor"` (`verification_incomplete`, `no_progress`, or `unrecoverable_failure`) and schedules continuation of the same GoalRun when recoverable. Default Workbench no longer performs an implicit intent-classification model call before normal prompts; requirement-orchestration remains an explicit plugin.

[Browser Runtime](../capabilities/browser.md)

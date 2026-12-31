# Nexum

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md) · [npm](https://www.npmjs.com/package/nexum-ai) · [Documentation](docs/README.md) · [Quick start](QUICKSTART.md)

[![npm version](https://img.shields.io/npm/v/nexum-ai?label=npm&color=0f9ba8)](https://www.npmjs.com/package/nexum-ai)
[![npm downloads](https://img.shields.io/npm/dm/nexum-ai)](https://www.npmjs.com/package/nexum-ai)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Runtime: Bun >=1.4.4](https://img.shields.io/badge/runtime-Bun%20%3E%3D1.4.4-f9f1e1?logo=bun&logoColor=black)](https://bun.sh)

**UI-agnostic · Protocol-first · Composable**

Nexum is a UI-agnostic, protocol-first, composable Agent Runtime. It separates
runtime semantics, environment adapters, application composition, network
protocols, and user-facing Surfaces so one Agent can be reused by Web,
Desktop, TUI, CLI, or an internal application.

Nexum is not a complete chat product tied to one UI, and it is not a giant
`Agent` class containing every capability. It provides sensible defaults while
letting you replace the model, storage, host, MCP connection, protocol client,
or UI.

### Abstraction is the core

Every concern — semantics, storage, model, protocol, UI — lives behind a
replaceable port. You compose a Runtime by choosing implementations at the
boundary, never by forking a framework.

![Nexum live demo: permission approval, Goal mode, and parallel subagents](docs/assets/readme/goal-permission-subagents.gif)

One real workbench recording: a tool call pauses for structured permission approval,
then Goal mode runs parallel subagents autonomously and collects their results — all
rendered by the embeddable ChatSurface. [MP4 version](docs/assets/readme/goal-permission-subagents.mp4).

## Highlights

![Subagents in Nexum: the parent Agent delegates code review and smoke tests
to two child Sessions running in parallel](docs/assets/readme/subagent-demo.gif)

One recording, the whole story: the main Agent reasons, delegates two
independent child Sessions, tracks their live states, and collects the final
results — all rendered by the embeddable ChatSurface.
[MP4 version](docs/assets/readme/subagent-demo.mp4).

- **Composable by design** — five layers (Core, Persistence, Integrations,
  Application, Protocol/Surface), each behind a replaceable port; swap the
  model, storage, transport, or UI without touching runtime semantics. See
  [module boundaries](#how-the-modules-are-divided).
- **Parallel subagents** — the main Agent delegates independent work to child
  Sessions (`subagent`, `subagent_fork`, `subagent_collect`); ChatSurface shows
  live child states, read-only transcripts, and collected results. See
  [Use Subagents](QUICKSTART.md#use-subagents).
- **Sessions that survive restarts** — durable inbox plus an ordered event log
  with SSE cursors; resume from `lastSequence` after a crash, disconnect, or
  deploy.
- **Core-enforced permissions** — dangerous tool calls pause for approval
  through a structured protocol instead of trusting the prompt.
- **Tools and Skills on demand** — Skill-driven lazy Function Calling: Session-scoped tool catalogs; MCP, HTTP, and
  local JavaScript functions share one `NexumToolBinding` contract; first-class
  Plugin packages with lifecycle Hooks and a built-in orchestration plugin.
- **Durable orchestration lifecycle** — Plugin analysis hands a validated plan to Runtime, which starts isolated child Sessions, persists Run/Task/Dispatch/Outbox state, validates each `WorkerDone`, wakes the parent after each settlement, and resumes safely after restart. A completed model round is not goal completion: up to 8 children remain behind a barrier until every required task has terminal evidence; duplicate settlement, recovery, and cancellation are idempotent, and completed work stays review-ready until explicit `integrate` or `cleanup`.
- **Browser Runtime, two modes** — opt-in `normalized` Browser Contract tools or
  MCP `passthrough`, four explicitly selected adapters (`playwright-mcp`,
  `chrome-devtools`, `browser-use-mcp`, `browserbase`), and bounded adaptive
  `browser_inspect_batch` page inspection over one shared MCP Registry.
- **Model freedom** — hot-update the runtime model registry over HTTP;
  two-stage multimodal parsing for images and documents.
- **One package, every surface** — `npm install nexum-ai`, then embed
  `ChatSurface` in your app or ship CLI, TUI, and HTTP/SSE from the same
  runtime.

## Core concepts

Nexum ships its differentiators as named runtime semantics — capabilities you
can point to, not implementation details:

| Concept | What it means |
| --- | --- |
| **Skill-driven lazy Function Calling** | Skills declare needed tools in frontmatter; each Session resolves its own Function Calling catalog and host Providers stay lazy until that moment. The model never sees tools it cannot use. |
| **First-class Plugin packages** | One `@plugin` activation unlocks a bundle of Skills, Functions, Workflows, and lifecycle Hooks; the entry module loads only after activation. The built-in requirement-orchestration plugin decomposes requirements into parallel subagent Sessions, and plugin model reasoning streams to the UI in real time. |
| **Durable inbox** | Prompt admission is durable before execution starts; after a crash, disconnect, or deploy, the Session resumes from the ordered event log at `lastSequence`. |
| **Protocol-enforced permissions** | Dangerous tool calls pause the run and wait for a structured decision; safety checks live in Core, not in the prompt. |
| **Session-scoped state** | Tool catalogs, Skills, Plugins, and prompts resolve per Session — switching Sessions switches the entire capability set. |
| **Goal Mode** | A per-Session autonomous switch that auto-handles Permissions and Questions; OS/Host/Sandbox hard boundaries remain enforced and completion still requires verification evidence. |

## Why Nexum

Most agent frameworks hand you a chat loop and leave recovery, permissions,
tools, and UI integration to you. Nexum ships those concerns as composable
runtime semantics:

| Concern | Typical agent framework | Nexum |
| --- | --- | --- |
| Crash or restart mid-task | In-memory loop state is lost | Durable inbox and ordered event log resume from `lastSequence` |
| Dangerous tool call | Prompt-level guardrails | Core-enforced permission policies with a pause/resume approval protocol |
| Tool exposure | Every tool in every prompt | Skill-driven lazy Function Calling: Session-scoped catalogs; Providers load lazily |
| UI integration | Framework-owned UI | UI-agnostic protocol; embed `ChatSurface` or build your own Surface |
| Switching models | Code changes and redeploy | Runtime model registry, hot-updated over HTTP |

### Composable by design

- Five layers — Core, Persistence, Integrations, Application, and
  Protocol/Surface — each behind a replaceable port
- Protocol-first: versioned `nexum.runtime.v1` contracts; clients depend on
  Protocol, never on Core or Server
- One runtime serves Web, Desktop, TUI, CLI, or an internal application

### Sessions that survive restarts

- Durable prompt admission: input lands in a recoverable Session inbox before
  execution starts
- Ordered events with SSE cursors resume from `lastSequence` after a
  disconnect or restart — a UI never reconstructs state from text
- Context compaction produces recoverable summaries; Permission and Question
  requests pause execution until a decision arrives

![Permission approval in the workbench](docs/assets/readme/en-permission.png)

### Tools loaded on demand
- Attachment metadata also drives lazy tools through the Tool Resolver Chain:
  hosts register `NexumToolResolver`s via `toolResolvers` or
  `runtime.registerToolResolver(...)` and Runtime resolves Session-isolated
  bindings per model request (prebuilt CSV/Document/Spreadsheet factories
  require a configured `dataSource`; imports never inject tools)
- Default workspace tools are `read`/`write`/`delete`/`list`/`search` (`edit` is a
  legacy execution alias only); host built-in names take precedence over
  Function Calling duplicates

- Skills declare the tools they need in frontmatter; host Providers stay lazy
  until a Session resolves its tool catalog
- The model only sees tools relevant to the current Session, and Skill changes
  apply at the next model request
- MCP, HTTP, and local JavaScript functions share one `NexumToolBinding`
  contract and one permission, timeout, and cancellation boundary
- First-class Plugin packages combine Skills, Functions, Workflows, and
  lifecycle Hooks behind one `@plugin` activation; the built-in
  requirement-orchestration plugin decomposes requirements into parallel
  subagents, and plugin model reasoning streams to the UI in real time

![Skill registry with validated Skills](docs/assets/readme/en-skills.png)

### Model freedom

- Runtime model registry: hot-update models over HTTP, probe capabilities,
  and rely on stable error codes with configurable retry and backoff
- Two-stage multimodal pipeline: a vision model parses images before the task
  model sees the prompt; DOCX, PDF, CSV, and XLSX are parsed locally
- Global role prompt and per-Session prompt stay separate and composable

![Runtime model configuration with a multimodal parser](docs/assets/readme/en-model.png)

### One package, every surface

- `npm install nexum-ai` once and import only what you need through typed ESM
  subpaths
- Embeddable `ChatSurface` component: container-responsive, light/dark themes,
  CSS-variable overrides, no fixed page layout, and an optional per-Session Goal
  mode checkbox that automatically handles Permissions and Questions while keeping
  explicit denies and Host/Sandbox safety checks enforced
- CLI, TUI, and an HTTP/SSE Server ship from the same runtime

### Browser Runtime: two modes and batch inspection

Browser is explicitly opt-in: without `browser` configuration, Runtime creates no
Browser Session, Browser Tool, or extra MCP connection. MCP-backed adapters and
passthrough share the single MCP Registry injected by Application.

- **`normalized` vs. `passthrough`**: `normalized` maps an explicitly chosen adapter
  (`browser.adapterRegistry` + `browser.adapterSelection: { adapterID, mode: "normalized" }`)
  to capability-gated `browser_*` tools and hides that server's raw MCP tools from the
  model catalog. `passthrough` (`browser.passthrough: { serverID, scope? }`) exposes
  original `mcp__...` tools for servers without a normalized mapping or for vendor-specific
  features. Passthrough calls use the standard permission identity `mcp.call` on
  `mcp://<server>/<tool>` and preserve Session binding isolation.
- **Four normalized adapters**: `playwright-mcp`, `chrome-devtools`, `browser-use-mcp`,
  and `browserbase` (`createPlaywrightMcpBrowserAdapter`, `createChromeDevToolsBrowserAdapter`,
  `createBrowserUseMcpBrowserAdapter`, `createBrowserbaseBrowserAdapter` from
  `nexum-ai/integrations`). Only the host selects the adapter; the model cannot switch
  providers, and failures never silently fall back to another provider or a local browser.
- **Bounded diagnostics, requests, and credential-safe login**: console and network tools
  return capped, redacted summaries (up to 500 entries, 8 KiB text); `browser_request`
  allows bounded HTTP(S) methods, bodies (≤64 KiB), and timeouts (≤30s) with header
  redaction; `browser_login` accepts only `credentialRef`, resolved inside the host
  credential boundary. Browser sessions are bound to workspace and optional owner Session,
  with idempotent cleanup when the owner Session or Runtime closes.
- **`browser_inspect_batch` for independent URLs**: exposed only when the selected adapter
  explicitly declares `browser.navigate` and `browser.observe`. It runs ordered
  `navigate -> observe` across bounded adaptive batches (defaults: ≤2 items, 6s budget,
  8 admission cost, at most 1 retry per failed item), accepts up to 32 URLs (≤2,048 chars
  each), and returns per-item `completed` / `failed` / `pending` plus an overall
  `completed` / `partial` / `failed` status. One failed URL does not discard other results,
  URL credentials, sensitive query parameters, and fragments are redacted, and stateful
  actions (click, fill, press, login) stay single-step with `observationID` and `revision`.

See [Browser Runtime](docs/capabilities/browser.md) for full
configuration, lifecycle, and security boundaries.

## Nexum vs. Pi, OpenCode, and Claude Code

Pi, OpenCode, and Claude Code are terminal-first coding agents you install and
use out of the box. Nexum is an **embeddable, protocol-first Agent Runtime**
for teams building their own agent products — while still shipping a usable
CLI, TUI, and Chat Surface from the same runtime. Nexum's runtime semantics
draw heavily on OpenCode's design, but package them as replaceable ports rather
than a single product. The table below summarizes the trade-offs based on
public documentation as of late 2026.

| Dimension | Nexum (`nexum-ai`) | Pi (`pi-coding-agent`) | OpenCode | Claude Code |
| --- | --- | --- | --- | --- |
| Primary focus | UI-agnostic Agent Runtime + embeddable UI | Minimal, self-extensible agent harness | Full-featured open-source coding agent | Polished commercial coding agent |
| License & cost | MIT; bring your own model key | MIT; bring your own model key | MIT; BYOK, local models, or Zen/Go | Proprietary; Claude subscription or API usage |
| Model providers | 9 official adapters and 50 built-in presets for OpenAI (Responses), Anthropic (Messages), DeepSeek, Moonshot/Kimi, Qwen, GLM, MiniMax, Mistral, and Gemini; Provider Catalog; custom compatible endpoints; HTTP hot-update registry | 15+ providers; mid-session switching | 75+ providers via Models.dev, including local models | Anthropic Claude (API, Bedrock, Vertex) |
| Embedding & surfaces | HTTP/SSE protocol, `ChatSurface` Web Component, CLI/TUI | TUI, print/JSON, RPC, in-process Node SDK | TUI, Web/Desktop, IDE/ACP, `@opencode/client` | CLI, IDE extensions, headless `-p`, Claude Agent SDK (TS/Python) |
| Tools, MCP & Skills | Skill-driven lazy Function Calling (Session-scoped catalogs; Providers lazy until resolved); MCP + OAuth; Skills; optional Web search/fetch; first-class Plugin packages (Skills + Functions + Workflows + Hooks + Loop Hooks) with `@plugin` activation and natural-language routing; built-in requirement-orchestration plugin; plugin model reasoning streams live to the UI | 4 core tools (`read`, `write`, `edit`, `bash`); TypeScript extensions + Skills; built-in/extension MCP | Full toolset, MCP, Skills, plugins | Full toolset, MCP, Skills, Hooks, plugins |
| Subagents | Built-in `subagent`, `subagent_fork`, `subagent_collect` with live UI; requirement-orchestration plugin decomposes requirements into parallel child Sessions behind a durable completion barrier — persisted WorkerDone settlement, idempotent recovery/restart, parent resume after each settlement | Not built in; add via extensions/packages | Built-in primary + background subagents | Built-in subagents, fork subagents, agent teams |
| Permissions & recovery | Core-enforced approvals; durable inbox + ordered event log (`lastSequence`) | No approval popups by default; tree-structured JSONL sessions (`/tree`) | Permission rules, Build/Plan modes, local session snapshots | Granular permissions, Hooks, worktrees, `/rewind` |
| Runtime & storage | Bun `>=1.4.4`; Memory, File, SQLite, or PostgreSQL ports | Node.js; local JSONL session trees | Client/server (Bun) + local persistence | Node.js; local + cloud sessions |
| Multimodal | Native vision via model adapters; optional two-stage vision parsing; local DOCX, PDF, CSV, XLSX | Image input through the selected model | Image/PDF input through the selected model | Image/PDF input tuned for Claude |
| **Pros** | Clean five-layer ports; versioned protocol any UI/language can drive; drop-in `ChatSurface`; official model adapters + Provider Catalog; pluggable DB persistence with crash recovery; Core-enforced permissions; first-class Plugin packages with lifecycle hooks and durable requirement orchestration (persisted WorkerDone barrier, idempotent settlement) | Radical minimalism (4 tools, tiny prompt) keeps token overhead low; self-modify via TypeScript extensions + npm/git packages; tree-structured session branching; flexible TUI/RPC/SDK modes | Largest open-source ecosystem here; 75+ providers + local models; mature TUI, Web, Desktop, IDE/ACP; client/server service; built-in agents, subagents, MCP, Skills | Tight model–harness co-optimization for Claude; polished Hooks, Skills, worktrees, rewind, agent teams; official TS/Python Agent SDK; strong IDE/CI integrations |
| **Cons** | Young 1.0 ecosystem; Runtime/Server/CLI require Bun (no Node.js server target yet); smaller provider catalog than OpenCode (9 official adapters, 50 presets vs 75+); terminal UI is functional rather than best-in-class | No built-in subagents or plan mode; no permission gates or sandboxing by default (extensions required); local JSONL storage rather than a multi-client service backend; no embeddable web chat UI | Full product monorepo rather than a lightweight embeddable chat library; major upgrades can break server API consumers (e.g. 2.0); module/storage swaps are more opinionated than Nexum's ports | Closed source and tied to Anthropic models; no arbitrary OpenAI-compatible or local models; paid plan or API budget required; runtime is not an open, vendor-neutral protocol |
| **Best for** | Building your own web, desktop, or internal agent product with an embeddable chat UI, versioned protocol, swappable DB, and durable recovery | Developers who want a minimal terminal harness to customize in TypeScript with minimal prompt overhead | Everyday terminal, IDE, or desktop coding with a mature, model-agnostic open-source agent | Teams committed to Anthropic Claude who want the most polished, enterprise-ready agent out of the box |

## Why the name Nexum?

`Nexum` means “connection” or “binding”. The runtime connects Agent semantics,
environment capabilities, protocols, and interaction Surfaces. The name stays
simply Nexum because the project is about composing and reusing these parts,
not about one UI or one kind of Agent.

## Quick start

Install the published package with `npm install nexum-ai`, then compose a
Runtime or embed `ChatSurface` in your application. For installation, model
configuration, permissions, prompts, subagents, and composition examples, see
the **[Quick Start Guide](QUICKSTART.md)**.

### Create a Session with Goal Mode

Pass `goalMode: true` when creating a Session to enable Goal mode immediately;
omitting the field keeps the default `false`:

```ts
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  goalMode: true,
})
```

Goal mode is supervised execution, not a promise to trust the next model
answer. At Prompt admission Runtime creates one durable `GoalRun` and reuses it
for every automatic continuation:

| GoalRun field | Source of truth |
| --- | --- |
| `objective` | The exact admitted `prompt.text`, recorded by `goal.started`; model summaries cannot replace it. |
| `criteria[]` | Explicit Goal `successCriteria`, plus structured orchestration task/delegation acceptance criteria; the source is frozen in `goal.criteria.frozen`. Planner/system criterion sources are reserved for future adapters and are not treated as evidence. |
| progress | Derived from verifier observations, orchestration state, and the running Session. It is not inferred from the model's “done” text. |
| `evidence[]` | Only structured verifier/tool/test/worker facts returned through the verification boundary; recorded as `goal.evidence.recorded`. |
| `lastDecision`, `noProgressCount` | The deterministic Supervisor's `goal.decision` facts and stable observation fingerprint. |

The Supervisor allows `session.completed` only when verification passed, evidence
is non-empty, and every frozen criterion is passed. Incomplete or recoverable
work automatically resumes the same GoalRun; cancellation and unrecoverable
failure stop continuation; repeated identical observations become
`needs_attention` instead of looping forever. ChatSurface shows these states as
checking, continuing, recovering, needs attention, and verified completion.

GoalRun supervision applies to durable Goals, explicit `successCriteria`,
structured orchestration acceptance criteria, and unfinished child work. Plain
questions without a durable Goal converge once answered instead of looping; the
default Workbench no longer runs an implicit intent-classification model call
before normal prompts (the requirement-orchestration plugin remains available
for explicit opt-in). In Goal mode, reasonable defaults are applied for
inferable choices, structured Questions are auto-answered, and an approved plan
continues straight to execution without asking whether to start. Hard OS, Host,
and Sandbox boundaries still apply.

Terminal outcomes are projected separately from failure text: waiting for user
input, waiting for permission, recovering, retryable vs. non-replayable failure
(via `continuationAvailable` on `run.failed`, `session.failed`, and `run.settled`),
and Goal supervision reasons each get their own status and next action.
ChatSurface freezes task timers once a run reaches a non-continuable terminal
state.

## What problem does Nexum solve?

An Agent application normally contains several concerns that change at
different speeds:

- runtime semantics such as coding loops, Sessions, context compaction,
  permissions, and Skills;
- environment capabilities such as models, files, Shell, databases, events,
  and MCP;
- transport boundaries such as HTTP, SSE, and in-process calls;
- presentation surfaces such as Web, Desktop, TUI, CLI, or a business system.

Nexum keeps these concerns independently understandable and replaceable. Core
owns semantics, Persistence and Integrations provide environment capabilities,
Application composes a runtime, Protocol/Client/Server expose a boundary, and
Surface packages render the state for users.

### Structured errors, task progress, and permission boundaries

- **Typed error contract** — Core exports `NexumErrorInfo`, `toNexumErrorInfo`, `isNexumErrorInfo`, and the `NEXUM_ERROR_CODES`, `NEXUM_ERROR_TYPES`, `NEXUM_ERROR_PHASES`, `NEXUM_RECOVERY_ACTIONS` sets (for example `NEXUM_MODEL_NETWORK_ERROR` and fallback `NEXUM_INTERNAL_ERROR`). Terminal events carry `error` alongside legacy `failureCode`, and HTTP error bodies may include `error` alongside `errorCode`, `message`, and `traceId`. `NexumClientError.error` exposes normalized safe diagnostics, retryability, recoverability, and recovery action without credentials, prompts, or stacks.
- **Goal outcomes and continuation** — `session.recovery.pending` uses `recovery: "goal_supervisor"` for supervised continuation; verified completion is signaled by `session.completed` with `data.goalVerified === true`. Terminal `run.failed`, `session.failed`, and `run.settled` payloads expose `continuationAvailable` so callers do not offer unsafe manual retries. Default Workbench prompts skip implicit intent-classification model calls.
- **Task progress panel** — `orchestration.task.updated` events carry `{ planID, task, progress }`. ChatSurface renders a collapsible progress bar and per-task status, dependency, activity, and failure summary for orchestration plans, and falls back to direct subagent progress when no orchestration plan exists. Older snapshots cannot overwrite newer task state or revive terminal tasks.
- **Full-access permission rule** — an explicit global `{ action: "*", resource: "*", effect: "allow" }` rule now bypasses dangerous-tool `ask` downgrades, while explicit `deny` rules still take precedence. OS, Host, and Sandbox hard boundaries remain enforced.

## What can Nexum do?

Nexum provides:

- streaming coding loops, tool calls, results, continuation, and terminal states;
- Session creation, recovery, update, cancellation, continuation, and concurrency boundaries;
- durable prompt admission through a recoverable Session queue;
- file, Shell, workspace, and host capabilities with permission checks;
- structured Questions, Permission requests, and safe interaction pauses;
- project context, message history, context budgets, compaction, and recovery;
- Skill discovery, registration, validation, invocation, and update events;
- OpenAI-compatible models, model configuration, capability probing, and provider catalogs;
- MCP server registration, discovery, calls, and OAuth lifecycle control;
- optional Browser Runtime with `normalized`/`passthrough` modes, four host-selected adapters, bounded diagnostics/requests/credential-safe login, and adaptive `browser_inspect_batch` inspection;
- replaceable Memory, Persistence, Event, and Protocol ports;
- JSON envelopes, capabilities, ordered events, SSE delivery, stable errors, and restart recovery.

These capabilities fit coding Agents, internal assistants, automation workbenches,
long-running jobs, terminal Agents, and embedded chat components.

## How the modules are divided

```text
┌──────────────────────────────────────────────────────────────┐
│ Surface: Web · Chat · CLI · Desktop · TUI · enterprise app   │
│ layout, interaction, and state projection                    │
└──────────────────────────────┬───────────────────────────────┘
                               │ Client / Surface Adapter
┌──────────────────────────────▼───────────────────────────────┐
│ Protocol / Transport: Protocol · Client · Server              │
│ versioned contracts, envelopes, errors, events, and HTTP/SSE  │
└──────────────────────────────┬───────────────────────────────┘
                               │ Runtime injection
┌──────────────────────────────▼───────────────────────────────┐
│ Application: Runtime Composer, Skill, Tool, and Question      │
│ orchestration                                                 │
└───────────────┬──────────────────────────────┬────────────────┘
                │                              │
┌───────────────▼──────────────┐  ┌────────────▼────────────────┐
│ Core: runtime semantics       │  │ Environment: Persistence     │
│ Loop · Session · Permission   │  │ · Integrations               │
│ Context · Skill · Memory      │  │ file/memory/SQLite/Model/Host│
└──────────────────────────────┘  └─────────────────────────────┘
```

The dependency rule is simple: Core does not import implementation packages;
Persistence and Integrations implement ports; Application composes them;
Client depends on Protocol rather than Core or Server; Surface packages render
protocol state rather than reimplementing the Agent loop.

See [module boundaries](docs/architecture/module-boundaries.md) and the
[module index](docs/modules/README.md) for the detailed map.

The same map is available in the [Chinese README mirror](README.zh-CN.md).

## Documentation quick links

Jump directly to the guide or reference you need, or start at the
[documentation hub](docs/README.md) for a guided learning path.

| Category | Direct links |
| --- | --- |
| **Getting started** | [Quick Start](QUICKSTART.md) · [Composition examples](docs/examples/README.md) · [Full-stack chat tutorial](docs/examples/full-stack-chat.md) |
| **Models & tools** | [Model runtime](docs/capabilities/model-runtime.md) · [Model adapters & token limits](docs/capabilities/model-adapters.md) · [Local JS functions](docs/capabilities/local-functions.md) · [External integrations](docs/capabilities/integrations.md) · [Browser Runtime](docs/capabilities/browser.md) |
| **Agent capabilities** | [Session](docs/capabilities/session.md) · [Events, SSE & task progress](docs/capabilities/events.md) · [Context & history](docs/capabilities/context-and-history.md) · [Skills](docs/capabilities/skills.md) · [MCP lifecycle](docs/capabilities/mcp.md) |
| **Extensibility** | [Plugin integration guide](docs/capabilities/plugin-integration.md) · [Plugin capabilities](docs/capabilities/plugins.md) · [Web access](QUICKSTART.md#optional-web-access) |
| **UI & interaction** | [Interaction protocol](docs/ui/interaction-protocol.md) · [Permission](docs/ui/permission.md) · [Question](docs/ui/question.md) · [UI states](docs/ui/states.md) · [Styling & theming](docs/ui/theming.md) |
| **Packages & reference** | [Module API index](docs/modules/README.md) · [Core](docs/modules/nexum-core.md) · [Application](docs/modules/nexum-application.md) · [Chat Surface](docs/modules/nexum-chat-surface.md) · [Runtime API](apis/nexum.md) |
| **Architecture** | [Module boundaries](docs/architecture/module-boundaries.md) · [Runtime flow](docs/architecture/runtime-flow.md) |

Every public usage page has a Chinese mirror. Use the language link at the top
of a page to switch languages.

### Event subscription, recovery, and task progress panels

All event-related guidance lives in one consolidated page: [Events, SSE, and Task Progress](docs/capabilities/events.md):

- **Subscribe and reconnect**: [Quick subscription and cursors](docs/capabilities/events.md#2-quick-subscription) (Client `session.events()` and `curl -N`), plus `state.lastSequence`, `Last-Event-ID`, `onGap`, and `410` recovery rules.
- **Progress events and payloads**: full catalog (section 4) and progress-critical fields (section 5), including `session.started`, `run.started`, `tool.started` / `tool.completed`, and `session.recovery.pending`.
- **Combining Goal / Orchestration / task snapshots**: note that `orchestration.plan.accepted` / `worker_done` / `plan.completed` are **Execution Journal** facts pulled over HTTP (section 6), not SSE events. Read aggregate progress from `state.orchestrations.verifiedTasks / totalTasks` and per-child detail from `subagent.list` (section 7).
- **Runnable progress panel example**: see the [complete task progress panel example](docs/capabilities/events.md#9-complete-task-progress-panel-example) combining SSE, `state`, `subagent.list`, and Journal with cross-Run recovery.

## Long-task stability validation (12-hour target)

On 2026-12-16, a 12-hour-target long-task stability validation was run for a
WorkOS enterprise-delivery scenario in one persistent Session with Goal Mode
enabled and a requirements document attached. **Across 12 hours, 588,425 requests
were served with zero server-side 5xx errors and a peak of 377 RPS; three injected
failure classes (PostgreSQL pause, connection kill, hard process kill) all
self-recovered in seconds with health stable throughout.**

> **TL;DR**: one persistent Session sustained a 40–50 concurrent-client mixed
> long-task workload for 12 hours, completed 27 automated rounds (5 projects ×
> 20 tasks each) with every check passing, and survived three injected failures
> with no user-visible impact.

| Dimension | Metric | Observed value | Notes |
| --- | --- | ---: | --- |
| Service errors | 5xx responses | **0** | Zero server errors across 588,425 requests in 12 hours |
| Request volume | Observed requests | **588,425** | Sampler total |
| Throughput | RPS | **Peak 377** | Measured under a 40–50 concurrent mixed long-task workload |
| Concurrency | Concurrent clients | **40–50** | Mixed long-task workload |
| Recovery | PostgreSQL pause | **8.1–12.1 s** | Service health recovered |
| Recovery | Connection kill | **About 3 s** | Connection pool returned to 0 waiting |
| Recovery | Hard kill / graceful restart | **4.2–4.3 s** | Health remained OK |
| Session continuity | Persistent Session | **1 Session** | Runtime reconnect and context compaction recovered the original goal, facts, and metrics |
| Long-cycle execution | Completed cycles | **11** | 8 tasks per cycle; state flow 8/8 |
| Batch execution | Automated rounds | **r1–r27 complete; r28 started** | 5 projects × 20 tasks per round; 100/100 state checks, 100 comments, 40 tags, 10 milestones, 100 approvals, 0 invariant violations |
| Runtime state | health / database / inflight / awaiting | `ok` / `up` / `0` / `0` | Stable observation snapshot |
| Counted errors | Total / class | **5,230 / all 4xx** | No service-side 5xx |
| Infrastructure | PostgreSQL | 16, Docker, port 35432 | `shared_buffers=128MB` |
| Runtime stack | API / worker / host | JDK 21 + Spring Boot/Tomcat + HikariCP / Node worker / 10-core macOS | Tomcat 200 threads; HikariCP 20 connections |
| Resource footprint | Database / exports / free disk | 1.1 GB / 17 GB / 135 GB | Observation snapshot |
| Verification | Automated tests | 44/44 passed | Completed-task restore correction included |
| Follow-up | Notification count | Expected +2, observed +1 | Event semantics remain under review |

## Project status

Nexum currently includes composable Core, Persistence, Integrations,
Application, Protocol, Server, Client, and Surface layers, with file and SQLite
Persistence, HTTP/SSE, CLI, permissions, Questions, Skills, MCP, and execution
recovery covered by implementations or verification entry points. The project
continues to evolve through replaceable ports and versioned protocols.

## File attachments

Supported extensions: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .xlsx, .doc/.docx, .pdf, .zip, .tar, .tar.gz, and .tgz.


Nexum accepts text, configuration, source-code, Markdown, CSV, XLSX, DOC/DOCX, and PDF files, plus ZIP, TAR, TAR.GZ, and TGZ archives. XLSX workbooks are parsed locally by sheet and indexed for bounded search and reads. ChatSurface keeps a file inline only when it is at most 64 KiB and its estimated content is at most 8,000 tokens; images remain bounded inline multimodal attachments.

Larger files are uploaded to a Runtime-managed, Session-scoped attachment workspace separate from the project workspace. Uploads use resumable binary chunks of about 8 MiB, idempotency keys, checksum validation, and status polling. The Prompt carries only an attachment reference, never a large Base64 payload or the server's absolute path.

Models retrieve resources on demand through bounded lexical search and file/line-range reads. Results include source metadata and are capped per call; full-file contents are not placed into context automatically. OCR, RAR, 7z, encrypted archives, and recursive nested-archive extraction are not supported.

## Function Calling modules

Install the single public package and import the protocol-first tools through `nexum-ai/function-calling` or its group subpaths such as `/csv`, `/attachment`, `/workspace`, `/git`, `/browser`, `/web`, `/shell`, and `/orchestration`. The package is included in builds but does not inject tools into an Agent automatically: register a Tool or Tool Group explicitly for the target Session. CSV access is bounded and structured (`inspect`, `sample`, `query`, `aggregate`) without arbitrary SQL; write and execute groups require explicit capabilities.
## License

MIT

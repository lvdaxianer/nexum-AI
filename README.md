# Nexum

[中文](README.zh-CN.md) · [npm](https://www.npmjs.com/package/nexum-ai) · [Documentation](docs/README.md) · [Quick start](docs/examples/full-stack-chat.md)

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

![Nexum workbench: streaming answer with tool calls](docs/assets/readme/en-streaming.png)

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
  [Use Subagents](#use-subagents).
- **Sessions that survive restarts** — durable inbox plus an ordered event log
  with SSE cursors; resume from `lastSequence` after a crash, disconnect, or
  deploy.
- **Core-enforced permissions** — dangerous tool calls pause for approval
  through a structured protocol instead of trusting the prompt.
- **Tools and Skills on demand** — Session-scoped tool catalogs; MCP, HTTP, and
  local JavaScript functions share one `NexumToolBinding` contract.
- **Model freedom** — hot-update the runtime model registry over HTTP;
  two-stage multimodal parsing for images and documents.
- **One package, every surface** — `npm install nexum-ai`, then embed
  `ChatSurface` in your app or ship CLI, TUI, and HTTP/SSE from the same
  runtime.

## Why Nexum

Most agent frameworks hand you a chat loop and leave recovery, permissions,
tools, and UI integration to you. Nexum ships those concerns as composable
runtime semantics:

| Concern | Typical agent framework | Nexum |
| --- | --- | --- |
| Crash or restart mid-task | In-memory loop state is lost | Durable inbox and ordered event log resume from `lastSequence` |
| Dangerous tool call | Prompt-level guardrails | Core-enforced permission policies with a pause/resume approval protocol |
| Tool exposure | Every tool in every prompt | Session-scoped tool catalogs; Providers load lazily |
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

- Skills declare the tools they need in frontmatter; host Providers stay lazy
  until a Session resolves its tool catalog
- The model only sees tools relevant to the current Session, and Skill changes
  apply at the next model request
- MCP, HTTP, and local JavaScript functions share one `NexumToolBinding`
  contract and one permission, timeout, and cancellation boundary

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
  mode checkbox that automatically approves ask-only permissions while keeping
  explicit denies and Host/Sandbox safety checks enforced
- CLI, TUI, and an HTTP/SSE Server ship from the same runtime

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
| Model providers | OpenAI-compatible endpoints; HTTP hot-update registry | 15+ providers; mid-session switching | 75+ providers via Models.dev, including local models | Anthropic Claude (API, Bedrock, Vertex) |
| Embedding & surfaces | HTTP/SSE protocol, `ChatSurface` Web Component, CLI/TUI | TUI, print/JSON, RPC, in-process Node SDK | TUI, Web/Desktop, IDE/ACP, `@opencode/client` | CLI, IDE extensions, headless `-p`, Claude Agent SDK (TS/Python) |
| Tools, MCP & Skills | Session-scoped lazy tool catalogs; MCP + OAuth; Skills | 4 core tools (`read`, `write`, `edit`, `bash`); TypeScript extensions + Skills; built-in/extension MCP | Full toolset, MCP, Skills, plugins | Full toolset, MCP, Skills, Hooks, plugins |
| Subagents | Built-in `subagent`, `subagent_fork`, `subagent_collect` with live UI | Not built in; add via extensions/packages | Built-in primary + background subagents | Built-in subagents, fork subagents, agent teams |
| Permissions & recovery | Core-enforced approvals; durable inbox + ordered event log (`lastSequence`) | No approval popups by default; tree-structured JSONL sessions (`/tree`) | Permission rules, Build/Plan modes, local session snapshots | Granular permissions, Hooks, worktrees, `/rewind` |
| Runtime & storage | Bun `>=1.4.4`; Memory, File, SQLite, or PostgreSQL ports | Node.js; local JSONL session trees | Client/server (Bun) + local persistence | Node.js; local + cloud sessions |
| Multimodal | Two-stage vision parsing; local DOCX, PDF, CSV, XLSX | Image input through the selected model | Image/PDF input through the selected model | Image/PDF input tuned for Claude |
| **Pros** | Clean five-layer ports; versioned protocol any UI/language can drive; drop-in `ChatSurface`; pluggable DB persistence with crash recovery; Core-enforced permissions; two-stage multimodal | Radical minimalism (4 tools, tiny prompt) keeps token overhead low; self-modify via TypeScript extensions + npm/git packages; tree-structured session branching; flexible TUI/RPC/SDK modes | Largest open-source ecosystem here; 75+ providers + local models; mature TUI, Web, Desktop, IDE/ACP; client/server service; built-in agents, subagents, MCP, Skills | Tight model–harness co-optimization for Claude; polished Hooks, Skills, worktrees, rewind, agent teams; official TS/Python Agent SDK; strong IDE/CI integrations |
| **Cons** | Early beta (`0.4.0-beta.x`) with a smaller ecosystem; Runtime/Server/CLI require Bun (no Node.js server target yet); fewer built-in providers than OpenCode; terminal UI is functional rather than best-in-class | No built-in subagents or plan mode; no permission gates or sandboxing by default (extensions required); local JSONL storage rather than a multi-client service backend; no embeddable web chat UI | Full product monorepo rather than a lightweight embeddable chat library; major upgrades can break server API consumers (e.g. 2.0); module/storage swaps are more opinionated than Nexum's ports | Closed source and tied to Anthropic models; no arbitrary OpenAI-compatible or local models; paid plan or API budget required; runtime is not an open, vendor-neutral protocol |
| **Best for** | Building your own web, desktop, or internal agent product with an embeddable chat UI, versioned protocol, swappable DB, and durable recovery | Developers who want a minimal terminal harness to customize in TypeScript with minimal prompt overhead | Everyday terminal, IDE, or desktop coding with a mature, model-agnostic open-source agent | Teams committed to Anthropic Claude who want the most polished, enterprise-ready agent out of the box |

## Why the name Nexum?

`Nexum` means “connection” or “binding”. The runtime connects Agent semantics,
environment capabilities, protocols, and interaction Surfaces. The name stays
simply Nexum because the project is about composing and reusing these parts,
not about one UI or one kind of Agent.

## Install the published package

Nexum publishes one package for users: `nexum-ai`. The internal source packages
are not separate user-facing installation targets. Install the compiled
artifact and import the pieces you need through subpaths:

```bash
npm install nexum-ai
```

```ts
import { createLocalRuntime } from "nexum-ai/application"
import { Nexum } from "nexum-ai/client"
import { createFilePersistence } from "nexum-ai/persistence/file"
```

See the [module documentation index](docs/modules/README.md) for every public
entry point and its parameters.

### Optional Web access

Web search and page fetching are exposed through the optional `nexum-ai/web`
subpath. Register concrete Providers from `nexum-ai/integrations`, then bind
them at Runtime or Session scope:

```ts
import { createEmbeddedRuntime } from "nexum-ai/application"
import { createNexumWebBindingRegistry } from "nexum-ai/web"
import { HttpWebFetchProvider, TavilySearchProvider } from "nexum-ai/integrations"

const web = createNexumWebBindingRegistry({
  searchProviders: [new TavilySearchProvider()],
  fetchProviders: [new HttpWebFetchProvider()],
  runtimeBinding: {
    search: { providerID: "tavily", credential: { source: "env", name: "TAVILY_API_KEY" } },
    fetch: { providerID: "http-fetch" },
  },
})
const runtime = createEmbeddedRuntime({ model, web })
const session = await runtime.createSession({ directory: process.cwd() })
```

Web is disabled by default. Credential sources are explicit (`value`, `env`,
or `credential`); Nexum never scans environment variables or silently falls
back to another Provider. Raw credentials stay in process-local bindings and
are excluded from Session persistence, prompts, events, and tool results.

## Compatibility and integration

The published artifact is an ESM package with JavaScript and TypeScript
declarations for every public subpath. Browser applications can import
`nexum-ai/chat-surface` and `nexum-ai/chat-surface/styles.css` from common ESM
bundlers such as Vite, Webpack, or Rollup. The Chat Surface build targets
Chrome 61, Edge 16, Firefox 60, and Safari 11, and does not require Bun at
browser runtime.

The current Runtime, Server, and CLI release targets Bun `>=1.4.4`. They use
Bun-specific runtime APIs for HTTP, SQLite, process execution, and the CLI
entrypoint, so `nexum-ai/server` and `nexum` are not currently Node.js runtime
targets. A Node.js deployment requires a separate Node adapter and must not be
assumed to work from the browser package alone.

Chat Surface is designed for host adaptation rather than a fixed page layout:
the host supplies the Server URL or a custom `ChatProtocolAdapter`, can force
the component theme to `light` or `dark`, can hide its header, and can override
its CSS variables. The component uses its container size to arrange controls in
one or two rows, so it can be embedded in a narrow panel without importing the
internal Test Workbench.

### Standard authenticated fetch for ChatSurface

Pass the host's authenticated `fetch` when creating a
`ChatProtocolAdapter`. Every adapter request, including permission-policy
requests, uses this fetcher. Keep the incoming headers when adding the access
token:

```ts
import type { NexumFetch } from "nexum-ai/client"
import { createChatProtocolAdapter } from "nexum-ai/surface-adapter"

const authenticatedFetch: NexumFetch = async (input, init) => {
  const headers = new Headers(init?.headers)
  headers.set("Authorization", `Bearer ${await getAccessToken()}`)
  return globalThis.fetch(input, { ...init, headers })
}

const adapter = createChatProtocolAdapter({
  baseUrl: "https://api.example.com",
  fetch: authenticatedFetch,
})
```

If `fetch` is omitted, Nexum falls back to `globalThis.fetch`. The fetcher is
the standard integration boundary for access tokens, tenant headers, tracing,
and other host transport concerns.

### Session extension context and Plugin Hooks

Products may attach one JSON-compatible object when creating a Session. Nexum
stores and forwards this object unchanged to the active Plugin Hook; it does
not define or interpret fields such as tenant, user, project, or billing
dimensions, and it does not calculate token usage:

```ts
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  extensionContext: {
    tenant: { key: "tenant-a" },
    project: { key: "project-a" },
    product: "craft",
  },
})
```

A Plugin declares a `nexum.plugin-hook.v1` export and receives a versioned
event envelope with `sessionID`, the unchanged `extensionContext`, and the
event `data`. The Plugin or product decides whether to aggregate usage, apply
business dimensions, or send the event to another system. Nexum only provides
the transport and failure isolation boundary; a failing Hook does not fail the
Agent run. Start with the [Plugin integration guide](docs/capabilities/plugin-integration.md),
then see [Plugin capabilities](docs/capabilities/plugins.md) for the full
manifest and control-plane reference.

## Use global and Session prompts

Nexum keeps two prompt layers separate:

| Layer | Scope | How to configure it |
| --- | --- | --- |
| Global role prompt | Runtime-wide default behavior shared by model calls | `client.experimental.nexum.rolePrompt.update({ prompt })` |
| Session prompt | Instructions for one selected Session only | The Chat Surface header, or `client.experimental.nexum.session.update({ sessionID, sessionPrompt })` |

The global role prompt is the right place for stable defaults such as “answer
in Chinese” or “act as a careful coding assistant”. A Session prompt is the
right place for task-specific instructions such as “only summarize this
repository” or “format the final answer as a table”. A Session prompt does not
replace the global role prompt; it is an additional Session-scoped instruction.

### Edit a Session prompt in Chat Surface

Pass an existing Session ID to `ChatSurface` and keep its header visible:

```tsx
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"

export function AgentPanel(props: { sessionID: string; serverUrl: string }) {
  return (
    <ChatSurface
      sessionID={props.sessionID}
      client={{ baseUrl: props.serverUrl }}
      title="Project assistant"
    />
  )
}
```

In the top-right Session prompt entry:

1. Click the entry to see the prompt saved for the current Session.
2. Enter or edit the instruction, then choose **Save**.
3. Choose **Clear** or save an empty editor to remove the Session prompt.

The editor disables duplicate saves while the request is pending, preserves
the draft when saving fails, and does not silently discard unsaved changes when
you press `Escape` or click outside the panel. `showHeader={false}` hides this
entry; use the Client API below when the host supplies its own controls.

### Create, update, or clear directly with Client

`sessionPrompt` is optional when creating a Session. Later changes use the same
Session update method; `null` clears the saved value:

```ts
import { Nexum } from "nexum-ai/client"

const client = Nexum.make({ baseUrl: "http://127.0.0.1:4097" })
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  name: "Project assistant",
  sessionPrompt: "只输出结论，并列出可执行的下一步",
})

await client.experimental.nexum.session.update({
  sessionID: session.id,
  sessionPrompt: "先检查测试，再给出修复建议",
})

await client.experimental.nexum.session.update({
  sessionID: session.id,
  sessionPrompt: null,
})
```

### Custom Surface Adapter

The default `ChatProtocolAdapter` already maps the editor to the Session
update API. A custom adapter may implement the optional capability explicitly:

```ts
import { ChatSurface } from "nexum-ai/chat-surface"
import { Nexum } from "nexum-ai/client"
import { createChatProtocolAdapter } from "nexum-ai/surface-adapter"

export function AgentPanel(props: { sessionID: string; serverUrl: string }) {
  const client = Nexum.make({ baseUrl: props.serverUrl })
  const adapter = {
    ...createChatProtocolAdapter({ baseUrl: props.serverUrl }),
    updateSessionPrompt: async ({ sessionID, sessionPrompt }) => {
      await client.experimental.nexum.session.update({ sessionID, sessionPrompt })
    },
  }

  return <ChatSurface sessionID={props.sessionID} adapter={adapter} title="Project assistant" />
}
```

If a custom adapter omits `updateSessionPrompt`, Chat Surface remains usable for
reading the current value but presents the editor as read-only. See the
[Chat Surface example](docs/examples/chat-surface.md),
[Session guide](docs/capabilities/session.md), and
[Surface Adapter API](docs/modules/nexum-surface-adapter.md) for the full
integration boundary.

## Use Subagents

The [recording in Highlights](#highlights) above shows this flow end to end:
delegation, live child states, and collected results in ChatSurface.

A Subagent is an independent child Session delegated by the main Agent. It is
useful for work that can be split, run in parallel, or kept in a separate
context, such as frontend implementation, test coverage, documentation, or
code review. Users do not need a new command or an `@subagent` mention. Ask
the main Agent in ordinary natural language:

```text
Start a subagent named “Frontend implementation” to build the login page,
connect the API, and add tests. Report the result when it is done.
```

To let the child inherit the current Session history and task context, say so
explicitly:

```text
Fork a “Quality check” subagent from the current Session to review the
implementation and add missing tests.
```

When the Subagent Runtime is configured and delegation is appropriate, the
main Agent uses model Tool Calling to invoke one of these tools:

- `subagent`: create an independent child.
- `subagent_fork`: create a child from the current Session history.
- `subagent_collect`: read the persisted final result of a completed child
  when needed.

This is not a fixed Application-level keyword matcher and `@subagent` is not a
special Skill syntax. The model decides whether to delegate after the
Application exposes the tools, while Application validates the request and
the Runtime manages the child Session.

In ChatSurface, the parent message stream shows an activation receipt and the
right-side panel lists the active children and their states. Selecting a child
opens its read-only full Session transcript, including the user task, Agent
responses, reasoning, tool calls, and tool results. The transcript has no
composer or input box; follow-up instructions still go through the main
Agent. Pending child permissions can be resolved from the detail view.

If the host has not configured the Subagent Runtime, the main Agent does not
receive these tools and the Subagent panel is unavailable. Natural language
alone cannot bypass Runtime configuration or permission policy.

## Build your first complete Agent application

If you are new to Nexum, start with [Build a complete Agent application](docs/examples/full-stack-chat.md).
The tutorial creates a SQLite-backed runtime, exposes it through HTTP/SSE, and
connects a client to the Chat Surface. Session listing, switching, history,
renaming, deletion, cancellation, and continuation are documented together in
the [Session guide](docs/capabilities/session.md).

## Configure text and multimodal models

The local Server reads model definitions from `model-config.json`. By default
the file is `.nexum/model-config.json`; override it with
`NEXUM_MODEL_CONFIG_FILE`. The default task model should be an `llm`. An image
attachment is first sent to a model whose `kind` is `multimodal` and whose
capabilities include `vision`, then the normalized description is sent to the
default task model. If no such model is configured, the image prompt is
rejected with `NEXUM_MULTIMODAL_UNSUPPORTED`.

Create `.nexum/model-config.json` before starting the service:

```json
{
  "version": 2,
  "defaultModelID": "coding",
  "models": [
    {
      "id": "coding",
      "kind": "llm",
      "capabilities": ["text", "streaming", "tool_calling"],
      "baseUrl": "https://api.example.com/v1",
      "model": "coding-model",
      "credentialRef": "CODING_MODEL_API_KEY"
    },
    {
      "id": "vision-parser",
      "kind": "multimodal",
      "capabilities": ["text", "vision", "streaming"],
      "baseUrl": "https://vision.example.com/v1",
      "model": "vision-model",
      "credentialRef": "VISION_MODEL_API_KEY"
    }
  ]
}
```

Start the Server with the credential references available in the Server
process:

```bash
export CODING_MODEL_API_KEY="your-coding-key"
export VISION_MODEL_API_KEY="your-vision-key"
export NEXUM_MODEL_CONFIG_FILE="$PWD/.nexum/model-config.json"
bun run dev:server
```

The same registry can be changed after startup through
`PUT /api/experimental/nexum/models`; select the default task model with
`PUT /api/experimental/nexum/models/{id}/default`. A model can use an inline
`credential` for trusted backend-only setup, but `credentialRef` is recommended;
credential values are never returned by the API. DOCX and PDF text is extracted
by Chat Surface before the prompt is sent. CSV and XLSX are also parsed locally
into worksheet-delimited TSV text for the ordinary task model; spreadsheet
embedded images and charts are not parsed yet. Embedded PDF images are not
parsed yet. See the [model and runtime capability guide](docs/capabilities/model-runtime.md)
and [Runtime API](apis/nexum.md) for the full contract.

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
- replaceable Memory, Persistence, Event, and Protocol ports;
- JSON envelopes, capabilities, ordered events, SSE delivery, stable errors, and restart recovery.

These capabilities fit coding Agents, internal assistants, automation workbenches,
long-running jobs, terminal Agents, and embedded chat components.

## Choose a composition

Start from a complete [composition example](docs/examples/README.md), then
replace only the ports you need:

| Example | Main pieces | Use it when |
| --- | --- | --- |
| [Embedded Agent](docs/examples/embedded-runtime.md) | `nexum-ai/application` + Core + Memory Persistence | Your application calls the Agent in-process |
| [Local file runtime](docs/examples/local-file-runtime.md) | Application + File Persistence | A CLI or desktop app needs restart recovery |
| [SQLite + HTTP/SSE](docs/examples/sqlite-http-runtime.md) | Application + SQLite + Server + Client | Web, desktop, or another language needs a service |
| [Chat Surface](docs/examples/chat-surface.md) | Client + Protocol + Surface Adapter + Chat Surface | You need an embeddable chat UI |

Each example explains the parameters, data flow, and the next document to read.

## When should you replace a module?

| Your goal | Keep | Replace or add |
| --- | --- | --- |
| Embed an Agent in one process | Application + Core | Use `createEmbeddedRuntime` |
| Keep data after a restart | Runtime semantics | File or SQLite Persistence |
| Support multiple clients | Runtime + Persistence | Server + Protocol + Client |
| Use another model provider | Core ports | A `ModelPort` Integration |
| Use a different UI | Runtime + Protocol | Your Surface or a Surface Adapter |
| Add organization-specific tools | Core loop | Application Tool Registry / Host |
| Connect an MCP server | Application | MCP Integration and permissions |

The choice is a composition decision, not a rewrite. Keep the Core semantics
stable and replace the environment adapter, transport, or Surface at the
boundary that needs to change.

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

### Package responsibilities

| Package | Boundary | Responsibility | Typical choice |
| --- | --- | --- | --- |
| [`nexum-ai/core`](docs/modules/nexum-core.md) | Runtime foundation | Coding Loop, Session, Permission, Question, Context, Skill, Memory, and ports | Every Runtime |
| [`nexum-ai/persistence`](docs/modules/nexum-persistence.md) | Persistence contract | Store composition and Event Hub ports | Custom storage |
| [`nexum-ai/persistence/memory`](docs/modules/nexum-persistence-memory.md) | Persistence implementation | In-process stores without a file or database | Embedding and tests |
| [`nexum-ai/persistence/file`](docs/modules/nexum-persistence-file.md) | Persistence implementation | Local JSON-file stores with atomic writes | CLI and local apps |
| [`nexum-ai/persistence/sqlite`](docs/modules/nexum-persistence-sqlite.md) | Persistence implementation | SQLite schema, transactions, and restart recovery | Web/Server |
| [`nexum-ai/persistence/postgres`](docs/modules/nexum-persistence-postgres.md) | Persistence implementation | PostgreSQL pool, startup migrations, and concurrent Session persistence | Production Server |
| [`nexum-ai/integrations`](docs/modules/nexum-integrations.md) | External integration | Model, Host, project context, Skill source, and MCP adapters | Replace providers or host capabilities |
| [`nexum-ai/application`](docs/modules/nexum-application.md) | Application composition | Runtime Composer, registries, brokers, and configured loop | Create a complete Runtime |
| [`nexum-ai/protocol`](docs/modules/nexum-protocol.md) | Protocol model | `nexum.runtime.v1`, envelopes, Session, interaction, and event models | Other languages/transports |
| [`nexum-ai/client`](docs/modules/nexum-client.md) | Protocol consumer | HTTP requests, validation, error normalization, and SSE | Web, CLI, desktop, custom clients |
| [`nexum-ai/server`](docs/modules/nexum-server.md) | Protocol binding | Expose a composed Runtime through HTTP/SSE | Local service or backend |
| [`nexum-ai/surface-adapter`](docs/modules/nexum-surface-adapter.md) | Surface adapter | `ChatProtocolAdapter` and chat operation normalization | Reuse chat transport |
| [`nexum-ai/chat-surface`](docs/modules/nexum-chat-surface.md) | UI component | Embeddable chat component and Web Component | In-app chat |
| `nexum-test` | Internal demo | Complete Web workbench that imports `nexum-ai/chat-surface` | Repository validation only |
| `nexum-ai/cli` | Terminal Surface | REPL and runtime management commands | Terminal Agent |

### Dependency direction

```text
nexum-ai/persistence/* ──> nexum-ai/persistence ──> nexum-ai/core
nexum-ai/integrations ─────────────────────────────> nexum-ai/core
nexum-ai/application ──> nexum-ai/core + persistence/* + integrations
nexum-ai/protocol       protocol models only; no Runtime implementation
nexum-ai/client ───────> nexum-ai/protocol
nexum-ai/server ───────> nexum-ai/core + nexum-ai/application + nexum-ai/protocol
nexum-ai/surface-adapter ──> nexum-ai/client
nexum-ai/chat-surface ─────> nexum-ai/surface-adapter
nexum-ai/cli ──────────────> nexum-ai/surface-adapter + nexum-ai/client
```

Core never imports implementation packages. Persistence and Integrations
implement ports; Application composes them; Client does not depend on Core or
Server; and Surfaces do not copy the Agent Loop.

## Runtime events and interaction

Core produces facts, Protocol names them, and a Surface decides how to show
them. Common events include `assistant.text`, `tool.request`, `tool.result`,
`permission.requested`, `question.request`, `context.compaction.*`,
`skill.activated`, and `session.completed/failed/cancelled`.

Long-running input, event sequences, permission waits, Questions, compaction,
and terminal states can be observed and recovered. Start with the [Session
guide](docs/capabilities/session.md), [events and SSE guide](docs/capabilities/events.md),
[Question protocol](docs/ui/question.md), and [Permission protocol](docs/ui/permission.md).

## Documentation

Start at the [Nexum documentation hub](docs/README.md). It is organized for
beginners, with composition examples first and module/API/protocol references
linked from each step.

- [Composition examples](docs/examples/README.md)
- [Capabilities](docs/capabilities/session.md)
- [Module API index](docs/modules/README.md)
- [Runtime API reference](apis/nexum.md)
- [UI interaction protocols](docs/ui/interaction-protocol.md)
- [Architecture](docs/architecture/module-boundaries.md)

Every public usage page has a Chinese mirror. Use the language link at the top
of a page to switch languages; the two versions keep the same sections,
examples, module names, and API references.

## Project status

Nexum currently includes composable Core, Persistence, Integrations,
Application, Protocol, Server, Client, and Surface layers, with file and SQLite
Persistence, HTTP/SSE, CLI, permissions, Questions, Skills, MCP, and execution
recovery covered by implementations or verification entry points. The project
continues to evolve through replaceable ports and versioned protocols.

## License

MIT

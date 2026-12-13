# Nexum Quick Start

[English](QUICKSTART.md) · [简体中文](QUICKSTART.zh-CN.md) · [日本語](QUICKSTART.ja-JP.md) · [한국어](QUICKSTART.ko-KR.md) · [Español](QUICKSTART.es.md) · [Português (Brasil)](QUICKSTART.pt-BR.md) · [繁體中文](QUICKSTART.zh-TW.md)

This guide covers installation, runtime configuration, and integration
patterns. For an overview of why Nexum exists and how it compares to Pi,
OpenCode, and Claude Code, see the [project README](README.md).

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

The [recording in Highlights](README.md#highlights) above shows this flow end to end:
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

## Package responsibilities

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

## Dependency direction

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

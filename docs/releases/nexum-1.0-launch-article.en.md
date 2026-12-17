# Nexum 1.0: an embeddable, protocol-first Agent Runtime (TS/Bun, MIT)

I've been building Nexum for months and just shipped v1.0. It's an
open-source Agent Runtime for teams who want agent capability inside
their own product instead of moving the team into someone else's tool.

If you want a ready-made terminal coding agent, use Claude Code or
OpenCode — Nexum won't be easier. It's for a different situation: you
want to embed agents into your own app (internal assistant, ops
workbench, chat in a business system), and you want to keep control of
the frontend, the database, and the model endpoint.

## What it is

Five layers, each behind a replaceable port:

- **Core**: agent semantics (loop, sessions, permissions, context, skills)
- **Persistence / Integrations**: memory/file/SQLite/PostgreSQL storage, models, MCP, shell
- **Application**: composes the layers into a runtime
- **Protocol / Client / Server**: versioned `nexum.runtime.v1` contracts + HTTP/SSE
- **Surface**: ChatSurface web component, CLI, TUI — different skins on the same runtime

Consumers depend on Protocol only. React or Vue, Node or Go — your
agent core logic doesn't change.

## Six named concepts

Most agent frameworks compete on tool count and model count. We
packaged the differentiators as named runtime semantics:

**Skill-driven lazy Function Calling.** Skills declare their tools in
frontmatter; each session resolves its own Function Calling catalog and
host providers stay lazy until that moment. The model never sees tools
it cannot use — no wasted tokens, no misuse.

**First-class Plugin packages.** One `@plugin` activation unlocks a
bundle of skills, functions, workflows, and lifecycle hooks; the entry
module loads only after activation. A built-in requirement-orchestration
plugin decomposes a request into parallel subagent sessions, and plugin
model reasoning streams to the UI unmodified.

**Durable inbox.** Prompt admission is persisted before execution
starts. Crash, disconnect, or deploy — the session resumes from the
ordered event log at `lastSequence`.

**Protocol-enforced permissions.** Dangerous tool calls pause for a
structured human decision. The check lives in Core, not in the prompt.

**Session-scoped state.** Tool catalogs, skills, plugins, and prompts
resolve per session. Switching sessions switches the entire capability
set.

**Goal Mode.** A per-session switch that auto-approves ask-only
permissions while explicit denies and host/sandbox checks stay enforced.

## Capability map

- **Models**: 9 official adapters (OpenAI Responses, Anthropic Messages,
  DeepSeek, Moonshot/Kimi, Qwen, GLM, MiniMax, Mistral, Gemini), 50
  built-in presets, provider catalog with hot-updatable registry over
  HTTP, OpenAI-compatible endpoints.
- **Subagents**: `subagent` / `subagent_fork` / `subagent_collect` with
  live UI — child sessions, read-only transcripts, collected results.
- **Tools**: session-scoped lazy catalogs; MCP + OAuth, HTTP tools, and
  local JS functions share one `NexumToolBinding` contract and one
  permission/timeout/cancellation boundary.
- **Multimodal**: two-stage vision parsing (vision model reads the
  image first); DOCX/PDF/CSV/XLSX parsed locally.
- **Persistence**: memory / file / SQLite / PostgreSQL ports.
- **Surfaces**: ChatSurface (container-responsive, light/dark themes,
  CSS-variable overrides, `<nexum-chat>` web component) + CLI + TUI +
  HTTP/SSE from the same package.

## Stress test before 1.0

One persistent session, Goal Mode on, requirements document attached,
40–50 concurrent clients with a mixed long-task workload, 12 hours:

| Dimension | Result |
| --- | --- |
| Server errors | 588,425 requests, zero 5xx |
| Peak throughput | 377 RPS |
| Injected failure: PostgreSQL pause | recovered in 8.1–12.1s |
| Injected failure: connection kill | recovered in ~3s |
| Injected failure: hard process kill | recovered in 4.2–4.3s |
| Long-cycle execution | 27 automated rounds, 100/100 state checks |

## Honest cons

Young ecosystem. Server side requires Bun (no Node.js server target
yet). Smaller provider catalog than OpenCode (9 adapters / 50 presets vs
75+). The terminal TUI is functional rather than pretty.

## Quick start

```bash
npm install nexum-ai
```

```ts
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"

export function ChatPanel(props: { sessionID: string; apiBaseUrl: string }) {
  return <ChatSurface sessionID={props.sessionID} client={{ baseUrl: props.apiBaseUrl }} />
}
```

- GitHub: https://github.com/lvdaxianer/nexum-ai
- npm: https://www.npmjs.com/package/nexum-ai
- Full release notes: https://github.com/lvdaxianer/nexum-ai/blob/develop/docs/releases/1.0.0.md

Criticism welcome — several design decisions here are arguable and I
know it.

# `nexum-ai/client`

[English](nexum-client.md) · [简体中文](nexum-client.zh-CN.md) · [日本語](nexum-client.ja-JP.md) · [한국어](nexum-client.ko-KR.md) · [Español](nexum-client.es.md) · [Português (Brasil)](nexum-client.pt-BR.md) · [繁體中文](nexum-client.zh-TW.md)

The Client is the TypeScript consumer for Nexum HTTP/SSE. Import it from
`nexum-ai/client`.

## Public API

```ts
import { Nexum } from "nexum-ai/client"

const client = Nexum.make({ baseUrl: "http://127.0.0.1:4097" })
```

`Nexum.make(options)` accepts `baseUrl` (the Server base URL, without the API
path) and an optional `fetch` implementation for SSR, tests, or a host runtime.

### Session methods

| Method | Required | Optional | Purpose |
| --- | --- | --- | --- |
| `session.create(input)` | `directory` | `name`, `mode` (`plan` or `build`), `sessionSkills` | Create a Session and optionally copy private Skills |
| `session.list()` | none | none | Query Sessions for a picker |
| `session.fork(input)` | `sessionID` | `name` | Create a new Session with copied metadata and canonical history |
| `session.state(input)` | `sessionID` | none | Read status, pending interactions, and cursor |
| `session.messages(input)` | `sessionID` | `before`, `limit`, `snapshotID` | Read paginated history |
| `session.setMode(input)` | `sessionID`, `mode` (`plan` or `build`) | none | Switch Agent mode while idle |
| `session.prompt(input)` | `sessionID`, `text` | none | Submit a user task |
| `session.continue(input)` | `sessionID` | none | Continue recoverable work |
| `session.cancel(input)` | `sessionID` | none | Cancel the current run |
| `session.events(input, options)` | `sessionID` | `afterSequence`, `signal` | Subscribe to SSE |
| `session.skills.list(input)` | `sessionID` | none | Read Session Skill binding status and safe Skill summaries |
| `session.skills.detail(input)` | `sessionID`, `name` | none | Read one Session Skill binding |
| `session.skills.refresh(input)` | `sessionID` | optional `name` | Re-scan Session-owned Skill metadata |
| `session.skills.add(input)` | `sessionID`, `name`, optional `path` | none | Copy and bind a private Session Skill |
| `session.skills.addMany(input)` | `sessionID`, `skills[]` | none | Atomically copy and bind up to 64 private Session Skills |
| `session.skills.enable(input)` | `sessionID`, `name` | none | Enable a ready global Skill for this Session |
| `session.skills.update(input)` | `sessionID`, `name`, `path` | none | Atomically replace a private Skill source |
| `session.skills.disable(input)` | `sessionID`, `name` | none | Remove the Skill binding from this Session |

The current protocol exposes these methods under
`client.experimental.nexum.session`. `session.id` becomes the `sessionID` for
later calls. Configure the default role prompt separately with
`rolePrompt.update({ prompt })`; do not put it in `session.prompt`.

`session.create({ mode })` chooses the initial Agent mode for that Session. The
Application Runtime may provide `defaultAgentMode` for embedded callers, but an
explicit Session mode always wins; if neither is set, the Core default is
`build`.

Plan mode is the read-and-plan phase: Core permits reads and writes only below
`.nexum/plans/` and rejects business-file writes, Shell, MCP, and Skill
management before permission evaluation. Build mode keeps the normal execution
behavior. A running Session cannot switch modes.

`session.fork({ sessionID, name? })` calls the experimental Fork endpoint and
returns the new `NexumSession` envelope. The fork gets a new ID, copies the
source directory, mode, Prompt Profile, and canonical message history, and
starts idle with no source events or pending runtime interactions. Omit
`name` to use `<source name> (Fork)`. Each call creates a new Session;
retries are not deduplicated.

## Other groups

The Client also exposes capability discovery, model configuration, role prompt,
Permission, Question, Skill, MCP, and health methods. Their request/response
schemas are defined by [Protocol](nexum-protocol.md) and the [Runtime API](../../apis/nexum.md).

The Client validates JSON envelopes, protocol versions, SSE events, and stable
errors. It does not own Session rules or UI state.

### Role prompt methods

| Method | Input | Purpose |
| --- | --- | --- |
| `rolePrompt.get()` | none | Read the current prompt and source |
| `rolePrompt.update({ prompt })` | `prompt` | Update the Runtime-level default role |
| `rolePrompt.reset()` | none | Restore the default prompt |

The role prompt is configured separately from `session.prompt({ text })`. The
former is a Runtime instruction; the latter is the user's current task.

### Other method groups

| Group | Methods | Purpose |
| --- | --- | --- |
| Capabilities | `capabilities()` | Discover enabled operations, events, and interactions |
| Model | `experimental.nexum.model.get/update/probe()` | Read, update, and probe model configuration |
| Permission | `session.permission.list/reply()` | Read pending requests and submit decisions |
| Permission policy | `experimental.nexum.permissionPolicy.list/create/update/remove()` | Manage policy rules |
| Question | `session.question.list/reply/cancel()` | Read, answer, or cancel Questions |
| Skill | `experimental.nexum.skill.list/detail/register/registerMany/update/refresh/validate/unregister/remove()` | Manage global Skill sources; `registerMany` accepts up to 64 entries |
| Session Skill | `experimental.nexum.session.skills.list/add/addMany/enable/update/disable()` | Manage the selected Session's Skill bindings and private copies |

JSON requests use `Accept: application/json` and `Content-Type:
application/json`; SSE uses `Accept: text/event-stream`. Client errors expose a
stable code, status, message, and optional trace ID. An `AbortSignal` controls
the lifetime of an event subscription; the Surface owns event deduplication and
UI projection.

## Release 1.4.0 capabilities

- HTTP failures throw `NexumClientError`: legacy `code`/`errorCode`, `status`, and `traceId` remain available, while `error` (`NexumClientErrorDetails`) always provides normalized `code`, `type`, safe `message`, and optional `retryable`, `recoverable`, `recoveryAction`, `phase`, `fingerprint`, and sanitized `diagnostics`. Legacy responses get a safe fallback error.
- Experimental Browser HTTP control is available under `client.experimental.nexum.browser`: `listSessions`, `createSession`, `getSession`, `closeSession`, `createPage`, `observe`, `act`, and `artifacts` (all scoped by owner `sessionID`). Browser must be enabled on the Server or calls return `503` with `NEXUM_BROWSER_UNAVAILABLE`.
- Consume `orchestration.task.updated` and terminal `continuationAvailable` through `session.events()`; resume SSE with cursors as usual and treat `continuationAvailable === false` as do-not-offer-retry.

[Browser Runtime](../capabilities/browser.md)

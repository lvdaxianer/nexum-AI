# Session capability

[English](session.md) · [简体中文](session.zh-CN.md) · [日本語](session.ja-JP.md) · [한국어](session.ko-KR.md) · [Español](session.es.md) · [Português (Brasil)](session.pt-BR.md) · [繁體中文](session.zh-TW.md)

A Session is a durable, recoverable Agent task. It has a stable ID, a working
directory, a display name, lifecycle status, message history, pending
interactions, and an event cursor. The browser or UI should store the ID and
ask the Server for data; it should not read the Persistence database directly.
Each Session also persists an Agent mode: `plan` for read-and-plan work or
`build` for normal execution. Existing Sessions default to `build`.

## Minimal flow

```ts
const session = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  name: "My Agent",
  mode: "plan",
  goalMode: true,
})

await client.experimental.nexum.session.prompt({
  sessionID: session.id,
  text: "Summarize this project",
})
```

## Session API

Stable chat admission methods are under `client.session` in the current
protocol version: `prompt`, `messages`, `continue`, `fork`, and `model`. Session
lifecycle, state, events, Permission/Question, and other management methods
remain under `client.experimental.nexum.session`; their HTTP routes are stable
under `/api/nexum`.

| Method | Required input | Result | Use |
| --- | --- | --- | --- |
| `create(input)` | `directory`; optional `name`, `mode`, `goalMode` | `NexumSession` | Create a Session with Plan/Build mode and optional Goal mode |
| `list()` | none | `NexumSession[]` | Load the top-level Session picker; child Sessions are omitted |
| `fork(input)` | `sessionID`; optional `name`, `idempotencyKey` | `NexumSession` | Clone metadata and canonical history into a new Session |
| `state(input)` | `sessionID` | `NexumSessionState` | Restore status, current `activity` phase when running, pending interactions, and `lastSequence` |
| `messages(input)` | `sessionID`; optional `before`, `limit`, `snapshotID` | `NexumSessionMessages` | Page through history |
| `update(input)` | `sessionID`, `name` | `NexumSession` | Rename a Session |
| `setMode(input)` | `sessionID`, `mode` (`plan` or `build`) | `NexumSession` | Switch Agent mode when idle |
| `delete(input)` | `sessionID` | `{ id, deleted: true }` | Delete the Session and its history |
| `prompt(input)` | `sessionID`, `text`; optional `idempotencyKey` | accepted result | Queue new user input |
| `continue(input)` | `sessionID`; optional `idempotencyKey` | accepted result | Continue recoverable work |
| `cancel(input)` | `sessionID` | cancelled result | Cancel a run and pending interaction |
| `model(input)` | `sessionID`, model selection | `NexumSession` | Change the fixed model snapshot while idle |
| `events(input, options)` | `sessionID`; optional `afterSequence`, `signal` | `AsyncIterable<NexumEvent>` | Stream and resume events |

Session Skill bindings use the same Session boundary but are separate from
global Skill registration:

| Method | Input | Result | Use |
| --- | --- | --- | --- |
| `skills.list({ sessionID })` | `sessionID` | `NexumSessionSkill[]` | Read binding status and safe Skill summaries |
| `skills.enable({ sessionID, skillID })` | `sessionID`, `skillID` | `NexumSessionSkill` | Validate and enable a ready global Skill after `skill.use` permission |
| `skills.disable({ sessionID, skillID })` | `sessionID`, `skillID` | `{ skillID, disabled: true }` | Remove only this Session's binding |

An enabled binding is automatically reconciled before the next model request.
It is not copied into canonical history, and its metadata never contains Skill
source text, executable functions, connection objects, or credentials. A
binding with a missing or non-ready global Skill is returned as `unavailable`
and skipped for invocation; another Session is unaffected.

The important parameters are `sessionID` (the ID returned by `create` or
`list`), `directory` (an absolute path on the Server host), `name` (a user-facing
label), `mode` (`plan` or `build`), `text` (the current task), `limit` (history page size), and
`afterSequence` (the last event already processed by the client).

Embedded callers may configure `defaultAgentMode` when constructing the
Application Runtime. An explicit `mode` on `session.create()` overrides that
Runtime default; when neither is present, the Core default is `build`.

Plan mode exposes read operations and allows writes only below
`.nexum/plans/`. Core rejects business-file writes, Shell, MCP, and Skill
management before permission evaluation. Build mode keeps the normal tool and
permission behavior. A running Session cannot switch mode; retry after it
reaches a terminal state or cancel the run first.

## List and switch Sessions

Load `list()` for a sidebar. It returns only top-level Sessions. Child Sessions
are still addressable by their known IDs and through the parent Session's
subagent APIs, but are not duplicated in the top-level picker. When the user
selects an item, update the selected ID and pass it to Chat Surface:

```tsx
<ChatSurface sessionID={selectedSessionID()} client={{ baseUrl }} />
```

Chat Surface reloads `state` and `messages`, then subscribes to `events` from
the correct sequence. A custom UI should perform the same three operations.

## Goal object lifecycle

Goal objects are persisted long-running task records and are separate from the
Session `goalMode` permission-policy switch. A Goal has a stable `goalID`,
objective, success criteria, progress, execution identity, lifecycle status,
and verification evidence. Supported statuses are `created`, `active`,
`paused`, `blocked`, `completed`, `failed`, and `cancelled`.

Use the experimental Goal routes to create, inspect, update, pause, resume,
replace, verify, or cancel a Goal. Pause, resume, replace, and cancel accept an
`Idempotency-Key`; retries replay the original result and do not create a second
execution or change a terminal Goal. A failed verification keeps the Goal
blocked with a caller-safe summary; model text alone does not complete
a Goal.

### GoalRun supervision

When Goal mode admits a Prompt, Core creates one durable GoalRun in the
execution journal and reuses its identity across automatic continuation and
restart recovery. The fields come from different boundaries:

| Field | Source | Durable fact |
| --- | --- | --- |
| `objective` | Exact admitted `prompt.text`; never a model summary | `goal.started` |
| `criteria[]` | Explicit Goal `successCriteria` and structured orchestration task/delegation acceptance criteria | `goal.criteria.frozen` |
| `progress` | Derived from verifier observations, orchestration state, and Session activity; not a completion claim | Goal state plus runtime snapshots |
| `evidence[]` | Verifier-returned evidence from tests, tools, workers, or other configured boundaries; model prose is excluded | `goal.evidence.recorded` |
| `lastDecision` / `noProgressCount` | Deterministic Supervisor decision and stable observation fingerprint | `goal.decision` |

The Supervisor returns `continue`, `recover`, `completed`, `blocked`,
`cancelled`, or `needs_attention`. `completed` requires passed verification,
non-empty evidence, and every frozen criterion passed. An incomplete or
recoverable result schedules the same Session and GoalRun again. A repeated
observation eventually becomes `needs_attention`; it is not silently treated
as success. The UI may show checking/continuing/recovering while this happens,
and only a verified terminal event should be rendered as target completion.

## Recovery and lifecycle

Prompt input is admitted durably before execution. A restart can therefore
reload the Session, history, pending Permission/Question requests, and event
cursor. Use `state()` to decide whether `continue()` is available. Use
`cancel()` for an active run; use `delete()` only when the user explicitly
confirms removal.

## Related references

- [Complete Agent tutorial](../examples/full-stack-chat.md)
- [Events and SSE](events.md)
- [Client module](../modules/nexum-client.md)
- [Runtime API](../../apis/nexum.md)

## What each Session operation does

| Operation | What the UI normally does | Important input |
| --- | --- | --- |
| `create()` | Create a new item and select it | `directory`, optional `name` |
| `list()` | Fill the Session sidebar | no input |
| `state()` | Restore status, pending Permission/Question, and cursor | `sessionID` |
| `messages()` | Restore the conversation, usually page by page | `sessionID`, optional `before`, `limit`, `snapshotID` |
| `fork()` | Branch the conversation into a new Session | `sessionID`, optional `name` |
| `update()` | Rename the selected Session | `sessionID`, `name` |
| `setMode()` | Change Plan/Build behavior | `sessionID`, `mode` |
| `delete()` | Remove a Session after confirmation | `sessionID` |
| `prompt()` | Queue a new user task | `sessionID`, `text` |
| `continue()` | Resume recoverable work | `sessionID` |
| `cancel()` | Stop the active run or pending interaction | `sessionID` |
| `events()` | Receive and resume live events | `sessionID`, optional `afterSequence`, `signal` |

The stable chat entry point is `client.session`; lifecycle and event methods
are currently exposed under `client.experimental.nexum.session`. The browser
stores the returned `id`; it never invents an ID or reads the SQLite file. The
`name` is only a display label. The `directory` is validated on the Server
host and is not a browser-local file path.

## Create, list, and switch

Create returns the Session snapshot and its stable `id`:

```ts
const created = await client.experimental.nexum.session.create({
  directory: "/workspace/demo",
  name: "Project assistant",
  mode: "plan",
  goalMode: true,
})
```

Load `list()` for a picker. When the user clicks another item, set the selected
ID, call `state()` and `messages()` for that ID, then start `events()` from
the returned `lastSequence`. Chat Surface performs those three reads when its
`sessionID` prop changes.

To branch an existing conversation, call `fork()`. It creates a new Session
with a new `id`, the same `directory`, Agent `mode`, Prompt Profile, and a
copy of the canonical message history. The new Session starts `idle` with an
empty event stream and no pending interactions or execution state. A supplied
`name` is trimmed; when omitted, the server uses `<source name> (Fork)`.

```ts
const forked = await client.experimental.nexum.session.fork({
  sessionID: created.id,
  name: "Alternative approach",
})

// Use forked.id for state, messages, events, and later prompts.
```

Fork is idempotent when the caller supplies an `idempotencyKey`: retrying the
same key and payload returns the same target Session, while a different
payload returns `NEXUM_IDEMPOTENCY_CONFLICT`. Without a key, every successful
call creates another independent Session. It can read a source that is
running, using the persisted history snapshot at the time of the request; it
does not interrupt or take over the source run.

## Prompt admission and model snapshots

Prompt admission is persisted before execution. Callers should send a stable
`idempotencyKey` (or the equivalent `Idempotency-Key` header) for every
retryable user submission. The first payload wins; a same-key retry replays
the accepted or terminal result and never appends another canonical user
message. Continue and fork use the same rule. A conflicting payload returns
`409 NEXUM_IDEMPOTENCY_CONFLICT`.

At creation, the Server captures the configured model as a Session snapshot.
Later Runtime default changes do not affect that Session. `model()` changes
the snapshot only while idle and emits `session.model.changed` without
credentials. If the snapshot cannot be resolved, the request fails with
`NEXUM_MODEL_SNAPSHOT_UNAVAILABLE`; the existing history is preserved.

After a restart, `state()` exposes `recoveryRequired` for Permission or
Question records whose in-process waiter cannot be restored. The caller must
reload state/history and use `continue()` or a new prompt; replying to an
expired interaction is rejected safely.

## Rename and delete

```ts
await client.experimental.nexum.session.update({
  sessionID,
  name: "Renamed assistant",
})

await client.experimental.nexum.session.delete({ sessionID })
```

After a rename, refresh the sidebar from `list()` or update the local snapshot.
After deletion, remove the selected ID and do not render Chat Surface with it.
Deletion is durable: it removes the Session's history and runtime records
according to the configured Persistence adapter. Ask for explicit user
confirmation before calling it.

## Persistence and restart recovery

With SQLite or File Persistence, creating a Session writes its durable record to
the backend store. Prompt admission, messages, events, pending interactions,
and runtime configuration are then available after a server restart. Memory
Persistence is process-local and intentionally loses this data when the
process closes.

The recovery sequence is:

1. call `state()` to obtain the current snapshot and `lastSequence`;
2. call `messages()` to restore canonical history;
3. subscribe with `events({ afterSequence: state.lastSequence })`;
4. deduplicate by `eventID` and keep actions scoped to the selected Session.

Do not decide whether a run completed by looking only at the last visible text;
use the Session state and terminal events.

## Goal supervision, full access, and typed failures

- Goal mode creates/reuses one durable `GoalRun` with frozen `objective` and `criteria[]`, structured `evidence[]` from the verifier boundary, and deterministic Supervisor decisions (`continue`, `recover`, `completed`, `blocked`, `cancelled`, `needs_attention`; default `maxNoProgressCount` is 3). Plain questions without a durable Goal converge when answered; default Workbench skips the implicit intent-classification model call; approved plans proceed to execution; structured Questions use Goal auto-answer defaults. Hard OS/Host/Sandbox boundaries remain.
- A global policy rule `{ scope: "global", action: "*", resource: "*", effect: "allow" }` grants full access and bypasses dangerous-tool `ask` downgrades, while any matching explicit `deny` still wins. Goal mode's automatic interaction handling is separate from this policy rule.
- Failure payloads use the unified error object (`NEXUM_*` codes such as `NEXUM_MODEL_NETWORK_ERROR` and fallback `NEXUM_INTERNAL_ERROR`) and `continuationAvailable`. Clients must branch on `continuationAvailable` and `recoverable`/`recoveryAction` instead of retrying arbitrary terminal text.

Goal-mode recovery is reported through `session.recovery.pending` with `recovery: "goal_supervisor"`.

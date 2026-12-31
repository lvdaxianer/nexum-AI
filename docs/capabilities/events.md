# Events, SSE, and Task Progress

[English](events.md) · [简体中文](events.zh-CN.md) · [日本語](events.ja-JP.md) · [한국어](events.ko-KR.md) · [Español](events.es.md) · [Português (Brasil)](events.pt-BR.md) · [繁體中文](events.zh-TW.md)

Status: current baseline (this page is the consolidated entry point for events and task progress)

Authoritative sources: `packages/nexum-protocol/src/index.ts`, `packages/nexum-core/src/index.ts`, `packages/nexum-core/src/subagent-coordinator.ts`, `packages/nexum-application/src/orchestration-executor.ts`, `packages/nexum-persistence/src/events.ts`, `packages/nexum-server/src/index.ts`, `packages/nexum-client/src/index.ts`

Last verified: 2026-12-26

This document consolidates event material that used to be split across the README, Session, and Plugin docs. It answers four questions in one place:

1. **How to subscribe**: Session SSE or Client `session.events()` (sections 2–3).
2. **What events exist and their fields**: full event catalog and progress-relevant payloads (sections 4–5).
3. **How to recover after a disconnect**: `state.lastSequence`, `Last-Event-ID`, `onGap`, `replayEvents`, and `410` handling (section 8).
4. **How to tell how much of a task is done and combine Goal / Orchestration / task snapshots**: Journal, snapshot composition, and a runnable progress-panel example (sections 6, 7, 9).

## 1. Four data channels to keep separate

Most "event name mismatch" or "subscribed but never received it" issues come from mixing different channels. Task-related data lives on four distinct channels:

| Channel | Contents | How to read | Best for |
| --- | --- | --- | --- |
| **Session SSE live events** | Model output, tool calls, Run/Session lifecycle, `subagent.*`, `prompt.*`, and other runtime facts | `GET /api/nexum/session/{sessionID}/events`; `client.experimental.nexum.session.events(...)` | Live UI, streaming text, event-driven progress panels |
| **Execution Journal** | Append-only persisted facts: `execution.*` and `orchestration.*` (such as `orchestration.plan.accepted`, `orchestration.worker_done`) | `GET /api/experimental/nexum/session/{sessionID}/executions/{executionID}/journal`; `client.experimental.nexum.session.journal(...)` | Auditing, rebuilding single-execution detail after restart, orchestration timelines |
| **Snapshot endpoints** | `state` (with `task`, `orchestrations`, `goals`, `lastSequence`), `goals`, `subagents`, `recovery`, messages | Corresponding GET endpoints or Client methods | Initial page load, reconnect rebuild, aggregate progress numbers, child task lists |
| **Plugin Hook** (`nexum.plugin-hook.v1`) | In-process Server plugin callbacks `handle(event)` subscribed to runtime events such as `run.usage`, `run.settled` | Declare `kind: "hook"` in the Plugin Manifest and return the hook from `mount` | Backend metering, billing, audit, forwarding; **not a replacement for browser SSE** |

Two frequent sources of confusion:

- **`orchestration.plan.accepted`, `orchestration.delegation.started`, `orchestration.delegation.completed`, `orchestration.worker_done`, and `orchestration.plan.completed` are Execution Journal entry types, not Session SSE event types.** They do not appear with those `type` values on `/session/{id}/events`. Live child-task updates on SSE are `subagent.*` events; aggregate progress lives in `state.orchestrations`; the full orchestration timeline lives in the Journal. See section 6.
- **`session.recovery.pending` is a real SSE event, but it is not currently in `NEXUM_EVENT_TYPES`.** It means the current Run settled while work is still pending (waiting on Goal verification or orchestration children). Clients must tolerate string event types outside the enum (sections 4.3 and 5.5).

## 2. Quick subscription

### 2.1 Using the Client SDK

```ts
import { Nexum } from "nexum-ai/client"

const client = Nexum.make({ baseUrl: "http://127.0.0.1:4097" })
const sessionID = "<SESSION_ID>"

// HTTP snapshot methods return a { data, meta } envelope; the snapshot is on .data
const stateRes = await client.experimental.nexum.session.state({ sessionID })
let lastSequence = stateRes.data.lastSequence

for await (const event of client.experimental.nexum.session.events(
  { sessionID },
  {
    afterSequence: lastSequence,
    onGap: async () => {
      const latest = (await client.experimental.nexum.session.state({ sessionID })).data
      // Rebuild panel state from `latest` here; return the highest sequence covered by the snapshot
      return latest.lastSequence
    },
  },
)) {
  // events() yields a bare NexumEvent, not wrapped in { data, meta }
  console.log(event.sequence, event.type, event.data)
  lastSequence = event.sequence
}
```

Client namespaces and return conventions:

- Session management methods (`create`, `state`, `events`, `goals`, `journal`, `replayEvents`, etc.) live under `client.experimental.nexum.session`, even though most of their HTTP routes are stable under `/api/nexum`. `subagent` and `workItem` are siblings of `session` under `client.experimental.nexum`. `client.session` only exposes `prompt`, `steer`, `cancelPrompt`, `prompts`, `messages`, `continue`, `fork`, `model`, and `models`.
- Regular HTTP methods such as `create`, `state`, `goals`, and `journal` return `{ data, meta }` envelopes; read business data from `res.data` (for example `stateRes.data.lastSequence`, `goalsRes.data`). `session.events()` is an SSE async iterator that yields `NexumEvent` directly.
- Types can be imported from `nexum-ai/protocol` (`NexumEvent`, `NexumSessionState`, `NexumOrchestrationState`, `NexumGoal`).

### 2.2 Using HTTP SSE directly

```bash
curl -N --no-buffer \
  -H 'Accept: text/event-stream' \
  "http://127.0.0.1:4097/api/nexum/session/<SESSION_ID>/events?afterSequence=0"
```

Reconnecting with a cursor:

```bash
curl -N --no-buffer \
  -H 'Accept: text/event-stream' \
  -H 'Last-Event-ID: <EVENT_ID>' \
  "http://127.0.0.1:4097/api/nexum/session/<SESSION_ID>/events?afterSequence=42"
```

### 2.3 Related HTTP endpoints at a glance

| Purpose | Method and path | Client method (under `client.experimental.nexum` unless noted) |
| --- | --- | --- |
| Session SSE stream | `GET /api/nexum/session/{sessionID}/events` | `session.events({ sessionID }, options)` |
| Bounded event replay (JSON, not SSE) | `GET /api/experimental/nexum/session/{sessionID}/events` | `session.replayEvents({ sessionID, afterSequence?, limit? })` |
| Session state snapshot | `GET /api/nexum/session/{sessionID}/state` | `session.state({ sessionID })` |
| Execution recovery summary | `GET /api/nexum/session/{sessionID}/recovery` | `session.recovery({ sessionID })` |
| Paginated message history | `GET /api/experimental/nexum/session/{sessionID}/messages` (`client.session.messages` on stable namespace) | `session.messages({ sessionID, before?, limit?, snapshotID? })` |
| Execution Journal | `GET /api/experimental/nexum/session/{sessionID}/executions/{executionID}/journal` | `session.journal({ sessionID, executionID })` |
| Goal list / detail | `GET /api/experimental/nexum/session/{sessionID}/goals[/{goalID}]` | `session.goals(...)` / `session.goal(...)` |
| Create / update Goal progress | `POST /api/experimental/nexum/session/{sessionID}/goals`, `PATCH .../goals/{goalID}` | `session.createGoal(...)` / `session.updateGoal(...)` |
| Goal lifecycle actions | `POST .../goals/{goalID}/(pause\|resume\|replace\|verify\|cancel)` | `session.pauseGoal` / `resumeGoal` / `replaceGoal` / `verifyGoal` / `cancelGoal` |
| Toggle Session Goal Mode | `PUT /api/nexum/session/{sessionID}/goal-mode` with body `{ "enabled": true }` | (No wrapper yet; call HTTP directly) |
| SubAgent list / detail | `GET /api/experimental/nexum/session/{sessionID}/subagents[/{childSessionID}]` | `subagent.list({ parentSessionID })` / `subagent.detail(...)` (`subagent` is a sibling of `session`) |
| Work Item SSE stream | `GET /api/experimental/nexum/work-items/{workItemID}/events` | `workItem.events({ workItemID }, options)` |
| Capabilities discovery (with `eventTypes`) | `GET /api/nexum/capabilities` | Client capabilities method or direct HTTP |

All successful JSON responses use `{ "data": ..., "meta": { "protocolVersion": ..., "traceId": ... } }`. Error responses include `errorCode`, `message`, `traceId`, and sometimes `data`.

## 3. SSE connection, frames, and cursors

### 3.1 Response and frame format

`GET /api/nexum/session/{sessionID}/events` supports `GET` only. Response headers:

- `Content-Type: text/event-stream; charset=utf-8`
- `Cache-Control: no-store`
- `Connection: keep-alive`

After connecting, the Server sends a comment frame followed by `transport.connected`:

```text
: nexum-events-connected

event: transport.connected
id: transport:...
data: {"eventID":"transport:...","runID":"transport","type":"transport.connected","sessionID":"...","sequence":0,"occurredAt":"...","data":{"status":"connected","transport":true}}

```

It then streams business events and heartbeats:

- When idle, `transport.heartbeat` is sent every **15 seconds** by default (`heartbeatMs` default `15_000`), with `data` `{ "status": "alive", "transport": true }`.
- All `transport.connected`, `transport.heartbeat`, and `transport.disconnected` frames have **`sequence: 0`** and `runID: "transport"`. They are transport control frames, not business facts: **never advance a business cursor with them, trigger `onGap` from them, or use them to change task state**. Raw SSE parsers must skip `sequence === 0` themselves (Client `events()` skips them automatically).
- On stream shutdown or an internal iterator error the Server may send `transport.disconnected` and close the stream. **The Server does not close the SSE connection just because a Run reached a terminal state**; subsequent wake-up Runs on the same Session continue on the same stream.

Business events look like:

```text
event: assistant.text
id: event_001
data: {"eventID":"event_001","runID":"run_001","type":"assistant.text","sessionID":"session_001","sequence":12,"occurredAt":"2026-11-24T00:00:00.000Z","data":{"content":"incremental text"}}

```

The SSE `event:` field equals `type`; `id:` equals `eventID` (or `${sessionID}:${sequence}` for legacy events missing `eventID`).

### 3.2 Cursor parameters and precedence

Three cursor inputs are accepted:

| Parameter | Location | Behavior |
| --- | --- | --- |
| `afterSequence` | query, non-negative integer | Returns only events with `sequence` **strictly greater** than this value; non-integers or negatives return `400 NEXUM_INVALID_REQUEST` |
| `Last-Event-ID` | HTTP Header | Standard SSE reconnect header; value is a previous `eventID` |
| `after` | query | Compatibility query parameter for `Last-Event-ID`; Header wins if both are present |

Replay rules (Event Hub `replayHistory`):

- `afterSequence` only: returns retained events with `sequence > afterSequence`.
- `Last-Event-ID` / `after` that is found in the retained window: uses that event's `sequence` as the floor; if `afterSequence` is also supplied, takes **`max(eventID sequence, afterSequence)`** and returns only strictly greater events.
- `Last-Event-ID` / `after` that is **not in the retained window** (for example a UUID `eventID` already evicted, or not found after restart):
  - If a valid `afterSequence` is also given, falls back to filtering by `afterSequence`;
  - If `afterSequence` is omitted, it replays **all retained events in the window**! Always keep your own `lastSequence` and deduplicate by `(sessionID, sequence)`; never assume server replay is duplicate-free.
- On initial page load, fetch `state` first to get `lastSequence`, then subscribe with `?afterSequence=<lastSequence>` to skip historical replay.

### 3.3 Event envelope fields

Common fields on business events (`NexumEvent` / `RuntimeEvent`):

| Field | Type | Rule |
| --- | --- | --- |
| `eventID` | string | Unique event ID; used in SSE `id`; deduplicate on it |
| `runID` | string | Associates one run; in Core `runID` equals the run's `executionID`; defaults to `"unknown"` on legacy events |
| `type` | string | Event type string; `NexumEvent<T>` defaults `T` to `NexumEventType`, but runtime streams can include extension strings |
| `sessionID` | string | Owning Session. Note `subagent.*` events carry the **parent** Session ID here |
| `sequence` | number | Per-Session cursor starting at 1 (transport frames are fixed at 0); continues from the persisted last sequence after restart |
| `occurredAt` | string (ISO time) | Occurrence timestamp |
| `requestId` / `traceId` / `workflowId` | optional strings | Request, trace, and workflow correlation IDs forwarded from execution context |
| `data` | optional object | Structured payload interpreted per `type` |

`sequence` is a **Session-scoped** cursor, not a global one. When aggregating multiple Sessions, track `(sessionID, sequence)` separately for each Session.

### 3.4 Persistence, retention window, and `410`

- The Event Hub keeps history in memory by default; with `filePath` configured it persists a JSON file atomically (temp file + rename). Initial load waits via `ready()`; corrupted files or write failures throw `NexumEventStoreError`.
- Each Session retains at most the most recent **`256`** business events; older ones are evicted and `oldestSequence` is the smallest retained `sequence`.
- Each subscriber has a **`512`** `eventID` deduplication window; replay and live pushes enter the same queue, and clients still need their own `eventID` / `sequence` deduplication.
- When the requested cursor is older than the window (`cursor < oldestSequence - 1`), both SSE and JSON replay return:
  - HTTP `410` with `errorCode: "NEXUM_EVENT_CURSOR_EXPIRED"`;
  - `data.cursor`: `{ "oldestSequence": number, "latestSequence": number }`;
  - `data.snapshot`: `{ "state": "/api/nexum/session/.../state", "messages": "/api/experimental/nexum/session/.../messages" }` (authoritative snapshot URLs).

Correct handling of `410`: **rebuild from `state` + messages only, then resubscribe from the new `lastSequence`**. Do not resubmit the Prompt, and do not mark the Session `failed`, `cancelled`, or `completed`.

## 4. Complete event catalog

### 4.1 All `NEXUM_EVENT_TYPES` grouped

`NEXUM_EVENT_TYPES` in `packages/nexum-protocol/src/index.ts` is the public event enum; a running instance also exposes `eventTypes` via `GET /api/nexum/capabilities`.

| Group | Event types |
| --- | --- |
| Transport control (`sequence = 0`) | `transport.connected`, `transport.heartbeat`, `transport.disconnected` |
| Session lifecycle and metadata | `session.started`, `session.name.updated`, `session.model.changed`, `session.completed`, `session.failed`, `session.cancelled` |
| Prompt queue | `prompt.submitted`, `prompt.queued`, `prompt.steered`, `prompt.cancelled`, `prompt.delivered`, `prompt.completed`, `prompt.failed` |
| Run lifecycle and settlement | `run.started`, `run.completed`, `run.failed`, `run.cancelled`, `run.timeout`, `run.usage`, `run.settled` |
| Run phase observability | `run.phase` |
| Assistant output | `assistant.thinking`, `assistant.reasoning`, `assistant.text` |
| Tool calls | `tool.request`, `tool.result`, `tool.started`, `tool.completed` |
| Permission and questions | `permission.requested`, `question.request`, `question.result`, `question.cancelled` |
| Context and project context | `context.compaction.started`, `context.compaction.completed`, `context.compaction.failed`, `context.project.loaded` |
| Skill | `skill.updated`, `skill.activated`, `skill.failed` |
| Plugin lifecycle and model stream | `plugin.updated`, `plugin.activated`, `plugin.failed`, `plugin.deactivated`, `plugin.model.started`, `plugin.model.reasoning`, `plugin.model.text`, `plugin.model.reasoning.unavailable`, `plugin.model.completed`, `plugin.model.failed` |
| Model attempts and retries | `model.attempt`, `model.retry` |
| Coding Loop limits | `coding-loop.limit.reached` |
| SubAgent lifecycle and progress | `subagent.started`, `subagent.completed`, `subagent.failed`, `subagent.cancelled`, `subagent.inactive`, `subagent.result.ready`, `subagent.review.ready`, `subagent.workspace.integration.completed`, `subagent.workspace.integration.conflicted`, `subagent.workspace.cleanup.completed`, `subagent.workspace.cleanup.failed`, `subagent.permission.requested`, `subagent.permission.resolved`, `subagent.heartbeat`, `subagent.progress`, `subagent.fallback.started`, `subagent.close.requested`, `subagent.closed` (18 total) |
| Work Items and Missions | `work-item.created`, `work-item.status.changed`, `mission.created`, `mission.started`, `mission.completed`, `mission.failed` |
| Workspace | `workspace.requested`, `workspace.provisioning`, `workspace.ready`, `workspace.started`, `workspace.task.completed`, `workspace.review.requested`, `workspace.integration.requested`, `workspace.integration.completed`, `workspace.integration.conflicted`, `workspace.cleanup.requested`, `workspace.cleaned`, `workspace.failed` |

Notes:

- `session.name.updated` is published asynchronously only after the first user Prompt is accepted while the session name is still the default. Model failure does not affect the Prompt, and manual names are never overwritten. ChatSurface treats it as a sidebar sync signal, not a chat message.
- `subagent.*` is published on the **parent Session's** event stream (`sessionID` = parent Session ID, `data.childSessionID` identifies the child). Subscribe to the child Session's own SSE stream to see its `assistant.text` and `tool.*` details.
- `work-item.*` is consumed from `GET /api/experimental/nexum/work-items/{workItemID}/events` (Event Hub key `work-item:{workItemID}`). `mission.*` and `workspace.*` events are delivered according to the `sessionID` or stream they are published on; correlate them by `type` and the IDs in `data`.
- Notification Center events (`notification.created/updated/deleted/read_all`) belong to a separate stream typed by `NEXUM_NOTIFICATION_EVENT_TYPES`, not the runtime event enum.

### 4.2 Events with typed `data` in Protocol

`NexumEventDataByType` provides exact TypeScript payload types for:

- `prompt.*` (7 events): `NexumPromptQueueEventData` (`promptID`, `executionID`, `status`, `errorCode?`, `correlation?`)
- `session.name.updated`, `session.model.changed`
- `skill.updated`, `plugin.updated` / `activated` / `failed` / `deactivated`
- `plugin.model.*` (6 events): `NexumPluginModelEventData`
- `model.attempt` (`attempt`, `maxRetries`), `model.retry` (plus `delayMs`, `errorCode?`, `willRetry: true`, `role?`, `model?`)
- `run.started`, `run.usage`, `run.settled`, `run.completed` / `run.failed` / `run.cancelled` / `run.timeout`
- `subagent.*` (mostly `NexumSubagentEventData` plus result/permission specializations; see section 5)
- `work-item.*`, `mission.*`, `workspace.*`

For other events `data` is `JsonObject`. Preserve unknown payloads as JSON rather than forcing them into text or dropping the envelope.

### 4.3 Runtime events outside the enum

Core's internal `publish(type: string, data?)` accepts any string, so the following types appear on live SSE even though they are absent from `NEXUM_EVENT_TYPES`:

| Event type | `data` fields | When emitted and how to handle |
| --- | --- | --- |
| `session.recovery.pending` | `{ recovery: "goal_supervisor" \| "orchestration_waiting", reason: "verification_incomplete" \| "no_progress" \| "unrecoverable_failure" \| "required_children_active", summary?: string, continuationAvailable?: boolean }` | The Goal Supervisor requires verification/continuation, detected no progress, or orchestration children are still active. Followed by `run.settled` with `result: "recovery_waiting"` for recoverable cases; never treat it as completion |
| `model.first_token.timeout` | `{ attempt: number }` | First-token timeout; usually followed by `model.retry` or a failure terminal |
| `model.reasoning.timeout` | `{ attempt: number }` | Reasoning phase timeout; handle similarly |
| `loop-hook.failed` | `{ phase: string }` | Loop Hook failed; Core isolates the Hook error and continues the main loop, so treat as diagnostic info |

Also, when `contextualLifecycle` is `false` (execution context has none of `requestId` / `traceId` / `workflowId` / `promptID`), Core skips `session.started`, `run.started`, `tool.started`, and some terminal summary frames. Normal Prompt submissions carry a `promptID` and get the full lifecycle event sequence.

### 4.4 Recoverable runtime phases

`run.phase` is the low-latency progress signal for work that may produce no model text for a while. Its data is `{ executionID, phase, step? }`, where `phase` is one of `preparing`, `compacting`, `waiting_model`, `streaming_reasoning`, `streaming_text`, `waiting_tool`, `running_tool`, `waiting_permission`, `waiting_question`, `retrying`, or `settling`. The payload is observational and contains no prompt, hidden reasoning, credentials, or raw tool input.

While a Session is running, `GET /api/nexum/session/{sessionID}/state` may also return `activity: { executionID, phase, updatedAt, step? }`. On Session switch, show a local recovery/reconnect indicator immediately, apply `state.activity` when it arrives, then apply ordered `run.phase` SSE events. Idle and terminal Sessions omit active `activity`; unknown phases must not erase the last trustworthy state.

### 4.5 Phase-aware progress events

For progress displays, prefer `run.phase` over inferring state from `assistant.text`. `waiting_model` covers the silent wait before the first model chunk, `waiting_tool` / `running_tool` cover tool boundaries, and `settling` precedes terminal lifecycle events. If phase publication or decoding fails, keep the existing Session lifecycle and transport recovery behavior.

## 5. Fields and semantics of progress-critical events

For progress panels, rely on the events below rather than parsing `assistant.text` to guess state.

### 5.1 Run and Prompt lifecycle

| Event | Main `data` fields | Progress meaning |
| --- | --- | --- |
| `session.started` | none or `{}` | Session turn started (requires `contextualLifecycle`) |
| `run.started` | `modelBindings?`, `correlation?`; on SSE the Server decorates `task: { executionID, status: "running", taskStartedAt }` | A Run started. `runID` equals `executionID`; use `task.taskStartedAt` as the elapsed-time baseline |
| `prompt.queued` / `prompt.submitted` | `{ promptID, executionID, status, errorCode?, correlation? }` | Prompt queued or submitted (`status` is a `NexumPromptQueueStatus`) |
| `prompt.steered` / `prompt.delivered` | same | Prompt steered into the loop or delivered at a safe boundary |
| `prompt.completed` / `prompt.failed` / `prompt.cancelled` | same (`failed` may carry `errorCode`) | Terminal status of a single queued Prompt item |
| `run.usage` | `modelCalls`, `promptTokens?`, `completionTokens?`, `contextTokens?`, `contextTokenSource?`, `contextTokenConfidence?`, `contextTokenBreakdown?`, `estimatedPromptTokens?`, `promptTokenDelta?`, `modelBindings?` | Usage/context report emitted right before `run.settled`; good for token display, not a percentage |

### 5.2 Tool calls: pairing the two event pairs

The four tool events describe the **same** tool call, not four separate tasks:

| Event | Emission condition | `data` fields |
| --- | --- | --- |
| `tool.request` | Every tool call | `{ toolCallID, toolName, action, resource, input }` (`input`/`resource` redacted for secrets) |
| `tool.started` | Requires `contextualLifecycle` | `{ toolCallID, toolName }` |
| `tool.result` | Every tool result | `{ toolCallID, ok, output, errorCode?, status? }` (includes redacted `output`) |
| `tool.completed` | Mostly requires `contextualLifecycle` (a few early rejections such as plan-mode restriction emit unconditionally) | `{ toolCallID, ok, errorCode?, status? }` (**no `output`**) |

Recommended panel handling:

- Track active tools with a map keyed by `toolCallID` populated from **`tool.request` (or `tool.started`, pick one convention)**, and remove/mark done on the **first** of `tool.result` or `tool.completed`. Because both pairs can arrive, applying them idempotently by `toolCallID` is safe.
- Never count both `tool.request` and `tool.started` as separate invocations.
- To show tool output snippets, read `tool.result.data.output`; `tool.completed` carries status only.

### 5.3 Model retries and context compaction

- `model.attempt`: `{ attempt, maxRetries }` (1-based attempt number).
- `model.retry`: `{ attempt, maxRetries, delayMs, errorCode?, willRetry: true, role?, model? }`. Only update a "retrying (N/M, wait delayMs)" notice; **do not render it as a new message or task**. Clear the notice on subsequent model output or `run.settled`.
- `context.compaction.started` / `completed` / `failed`: compaction phase indicator. The long task is still running; never treat compaction as Session terminal.

### 5.4 SubAgent events (child progress on the parent stream)

All `subagent.*` events have `sessionID = parentSessionID`. Core `data` fields (`NexumSubagentEventData` plus implementation extras):

| Field | Meaning |
| --- | --- |
| `parentSessionID`, `childSessionID` | Parent/child Session IDs; subscribe to `childSessionID`'s own SSE for child streaming detail |
| `name`, `label?`, `taskPreview?` | Agent name, display label, and task preview |
| `mode` | `"continuable"` or `"one_shot"` |
| `status` | `"starting" \| "running" \| "completed" \| "failed" \| "cancelled" \| "inactive"` |
| `depth` | Nesting depth |
| `taskID?`, `dispatchID?`, `acceptanceCriteria?` | Linked orchestration task ID, dispatch ID, and acceptance criteria (presence depends on emission path) |
| `executionID?`, `runID?` | Child's current/recent execution and run IDs (read `data.executionID`, distinct from envelope `runID`) |
| `elapsedMs?`, `lastEventAt?`, `activityState?` | Elapsed time, last activity timestamp, and activity state (refreshed by `subagent.heartbeat` / `subagent.progress`) |
| `failureCode?`, `attempt?`, `executionEpoch?`, `missedAttempts?`, `resultID?` | Failure code, redispatch attempt, epoch, missed attempts, and result ID |

Progress semantics:

- `subagent.progress` / `subagent.heartbeat` mainly signal liveness and current status; they **do not carry a uniform 0–100 percentage**, so do not fabricate precise percentages from them.
- Use `subagent.started` → `subagent.progress` → `subagent.completed` / `failed` / `cancelled` for coarse child status. For verified task completion in an orchestration plan, trust `state.orchestrations.verifiedTasks`.

### 5.5 Run / Session terminals and `session.recovery.pending`

On a normal terminal outcome, Core emits (subject to `contextualLifecycle`):

- `run.completed` / `run.failed` / `run.cancelled` / `run.timeout`: `data` includes `elapsedMs?`, `timeoutMs?`, `eventCount?`, `failureCode?`, `failureFingerprint?`, `terminalState?`; SSE decorates `data.task`.
- `session.completed` / `session.failed` / `session.cancelled`: Session-level terminal status.
- `run.usage`: emitted immediately before `run.settled`.
- `run.settled`: `data.result` is normally `"completed" | "failed" | "cancelled" | "timeout"`, **but is `"recovery_waiting"` in the `session.recovery.pending` case** (`NexumRunSettledEventData.result` in Protocol does not list that literal yet, so type/parse it as a broader string). Server decorates `data.task` (with `taskElapsedMs` / `status`). Use `run.settled` to clear the per-run busy/retry lock and loading state.

Pay special attention to the `session.recovery.pending` → `run.settled(result: "recovery_waiting")` pair:

1. The parent model turn ended, but Goal Supervisor verification is incomplete (`recovery: "goal_supervisor"`) or orchestration children are still running (`recovery: "orchestration_waiting"`).
2. Session status becomes `idle`; `state.task.status` is typically `"waiting"`, while `state.orchestrations` persists with a state such as `waiting_children`.
3. When children settle, the Runtime automatically wakes the parent Session via Outbox and starts a new Run.
4. Therefore a progress panel **must not mark the whole task complete or stop listening on `run.settled`**. Check `data.result === "recovery_waiting"` or refresh `state` for active `orchestrations` / `goals`; only `session.completed` with `data.goalVerified === true` is a verified Goal completion.

## 6. Execution Journal and `orchestration.*` facts

### 6.1 Querying and structure

Call `client.experimental.nexum.session.journal({ sessionID, executionID })` or HTTP `GET /api/experimental/nexum/session/{sessionID}/executions/{executionID}/journal` and read `res.data.entries`.

- Which `executionID` to pass: **pass the parent execution ID** for orchestration facts (from `state.task.executionID`, the `prompt` response's `executionID`, or `run.started`'s `data.task.executionID`). Orchestration entries are recorded under `plan.parentExecution.executionID`.
- Entry structure:

```json
{
  "journalID": "j_...",
  "sessionID": "session_...",
  "executionID": "parent executionID",
  "sequence": 3,
  "type": "orchestration.delegation.started",
  "occurredAt": "2026-12-26T00:00:00.000Z",
  "data": { "planID": "plan_...", "delegationID": "del_...", "childSessionID": "child_...", "executionID": "child executionID" }
}
```

- Journal `sequence` is the **Journal-local** sequence, a separate numbering space from SSE `event.sequence`.
- The Journal endpoint is an HTTP pull of an append-only list (no SSE stream for the Journal). Trigger throttled pulls from SSE events or poll periodically when you need live updates.

### 6.2 All Journal entry types

`NexumExecutionJournalEntry.type` in `packages/nexum-protocol/src/index.ts`:

| Group | Types |
| --- | --- |
| Execution flow (`execution.*`) | `execution.claimed`, `execution.started`, `execution.step.started`, `execution.step.completed`, `execution.tool.completed`, `execution.permission.resolved`, `execution.compaction.started`, `execution.compaction.completed`, `execution.compaction.failed`, `execution.completed`, `execution.failed`, `execution.cancelled` |
| Orchestration (`orchestration.*`) | `orchestration.plan.accepted`, `orchestration.delegation.started`, `orchestration.worker_done`, `orchestration.delegation.completed`, `orchestration.delegation.failed`, `orchestration.delegation.cancelled`, `orchestration.workspace.integrated`, `orchestration.workspace.cleaned`, `orchestration.plan.completed`, `orchestration.plan.failed`, `orchestration.plan.cancelled` |

`data` for key orchestration entries:

| Journal `type` | Main `data` fields | Meaning |
| --- | --- | --- |
| `orchestration.plan.accepted` | `{ planID, plan }` | Plan accepted and persisted. `plan` holds `tasks` (definitions, dependencies, acceptance criteria) and `delegations` |
| `orchestration.delegation.started` | `{ planID, delegationID, childSessionID, executionID }` | A delegation actually started a child execution; `data.executionID` is the **child execution ID** |
| `orchestration.worker_done` | `{ planID, taskID, delegationID, dispatchID, executionID, executionEpoch, outcome, failureCode? }` | One worker dispatch reported its result |
| `orchestration.delegation.completed` / `failed` / `cancelled` | `{ planID, delegationID, failureCode? }` | Delegation reached a terminal state; only `completed` contributes verified tasks |
| `orchestration.workspace.integrated` / `cleaned` | `{ planID, delegationID, workspaceID?, ... }` | Child workspace integrated / cleaned up |
| `orchestration.plan.completed` / `failed` / `cancelled` | `{ planID }` | Whole orchestration plan reached a terminal state |

**`worker_done` does not mean verified completion.** A task can produce multiple `worker_done` entries across failed attempts (`attempt` / `executionEpoch` increments), and one delegation can cover multiple `taskID`s. Compute "tasks done" from `state.orchestrations.verifiedTasks` (which the Server computes from deduplicated `taskIDs` of delegations in `delegation.state === "completed"`), not by counting `worker_done` rows. Use `worker_done` and the Journal for timelines, retries, and delivery summaries.

## 7. Snapshot composition: Session state, Goal, Orchestration, SubAgent

### 7.1 `state` fields and progress math

`GET /api/nexum/session/{sessionID}/state` (`stateRes.data`) contains:

| Field | Type | Use in a progress panel |
| --- | --- | --- |
| `session` | `NexumSession` | Basic session info: `status` (`idle/running/completed/failed/cancelled`), `name`, `goalMode`, etc. |
| `lastSequence` | number | Current last Event Hub sequence; **the starting cursor for SSE subscription** |
| `task` | `NexumTaskTimingSummary` (optional) | Timing summary of current/latest execution: `executionID`, `status` (`"running" \| "waiting" \| "final"`), `taskStartedAt?`, `taskCompletedAt?`, `taskElapsedMs?`, `correlation?` |
| `orchestrations` | `NexumOrchestrationState[]` (present when non-empty) | Aggregate orchestration progress (table below) |
| `goals` | `NexumGoal[]` | Persisted Goals with verification status |
| `queuedPrompts` | `NexumPromptQueueItem[]` (optional) | Queued Prompts (`promptID`, `status`, `text`) |
| `pendingPermissions` / `pendingQuestions` | arrays | Pending approvals/questions; highlight when non-empty instead of reporting a stall |
| `recoveryRequired` | array | Interactions needing recovery (`status` `recovery_required` or `orphaned`) |
| `canContinue` / `canCancel` | boolean | Whether Continue is allowed / Session can be cancelled |

Each entry of `orchestrations` (`NexumOrchestrationState`):

| Field | Meaning |
| --- | --- |
| `planID` | Plan ID |
| `state` | `"validated" \| "running" \| "waiting" \| "waiting_children" \| "recovering" \| "cancelling" \| "blocked" \| "completed" \| "failed" \| "cancelled"`. `waiting_children` means the parent turn yielded to running children; `recovering` means supervised recovery is underway |
| `totalTasks` | Total planned tasks (`plan.tasks.length`) |
| `verifiedTasks` | Deduplicated count of planned `taskIDs` belonging to delegations with `delegation.state === "completed"` |
| `activeChildren` | Children currently `running` |
| `queuedChildren` | Delegations queued for a concurrency slot (default concurrency cap 8) |
| `failedChildren` | Delegations currently `failed` |
| `updatedAt` | Last update timestamp |

Suggested panel metrics:

- **Overall orchestration percentage**: `totalTasks > 0 ? Math.round(verifiedTasks / totalTasks * 100) : 0`. Pair the number with `state` (a non-terminal plan showing 100% is still finishing), and treat `state === "completed"` as plan completion.
- **Child parallelism**: `activeChildren` running / `queuedChildren` queued / `failedChildren` failed.
- **Elapsed time**: for `task.status === "running"`, tick `Date.now() - Date.parse(task.taskStartedAt)`; for `"final"`, show `task.taskElapsedMs`; for `"waiting"`, label "waiting on children / Goal verification".
- **Human input blocking**: surface `pendingPermissions.length + pendingQuestions.length > 0` prominently.

### 7.2 Goal snapshots and progress semantics

`NexumGoal` fields: `goalID`, `objective`, `successCriteria` (array), `status`, `progress?` (**text summary, not a numeric percentage**), `executionID?`, `createdAt`, `updatedAt`, `startedAt?`, `completedAt?`, `verification?` (`{ status: "pending" | "passed" | "failed", summary, evidence?, verifiedAt }`), `failureCode?`.

Goal `status` values: `created`, `active`, `paused`, `blocked`, `completed`, `failed`, `cancelled`.

Guidelines:

- Goals **do not have a 0–100 numeric progress field**. Show a `status` badge + `progress` text + `verification.status` (full completion requires `verification.status === "passed"`), optionally listing `successCriteria`.
- Goal verification loops require Goal Mode (`session.goalMode === true`) plus a created Goal. Ways to enable:
  - HTTP: pass `"goalMode": true` in `POST /api/nexum/session` body, or call `PUT /api/nexum/session/{sessionID}/goal-mode` with `{ "enabled": true }` afterwards.
  - Note: `client.experimental.nexum.session.create` currently only forwards `directory`, `name`, `mode`, `sessionPrompt`, and `sessionSkills` — **it drops `goalMode` and `extensionContext`**. With the Client, create via HTTP directly or call HTTP `PUT .../goal-mode` after creation.
- Goal HTTP actions map 1:1 to Client methods (`createGoal` / `updateGoal` (`progress` text) / `pauseGoal` / `resumeGoal` / `replaceGoal` / `verifyGoal` (`passed`, `summary`, `evidence`) / `cancelGoal`). State-changing operations accept `idempotencyKey`.
- There is no dedicated `goal.updated` SSE type. Refresh `state.goals` on `run.settled`, `session.recovery.pending`, a timer, or `onGap` recovery.

### 7.3 Where to get the per-task list

`state.orchestrations` gives aggregate counts only, not task titles/statuses. To render a task list, combine two sources:

1. **Live SubAgent catalog (preferred first source)**:
   - `client.experimental.nexum.subagent.list({ parentSessionID: sessionID })` → `res.data.subagents` (`subagent` is a sibling of `session` under `client.experimental.nexum`).
   - Each item (`NexumSubagentCatalogItem`) has `childSessionID`, `name`, `label?`, `taskPreview?`, `status`, `startedAt?`, `completedAt?`, `elapsedMs?`, `failureCode?`, `attempt?`, `lastEventAt?`, etc.
   - Throttle refreshes from `subagent.*` SSE events. Use `client.experimental.nexum.subagent.detail({ parentSessionID, childSessionID })` or subscribe to the child's own SSE to drill in.
2. **Raw plan structure from the Journal (for task dependencies / acceptance criteria / original task IDs)**:
   - Fetch the parent `executionID` Journal and read `data.plan` from the latest `orchestration.plan.accepted` (`plan.tasks` and `plan.delegations`).
   - Build a `delegationID ↔ childSessionID` map from `orchestration.delegation.started` entries and join with `subagent.list` on `childSessionID` to show plan title/criteria and live child status in one row.

## 8. Disconnect recovery and Client `events()` behavior

### 8.1 Standard recovery order

After a page reload, network drop, or `410` cursor expiry:

```text
1. GET /session/{id}/state
     → session.status, task, orchestrations, goals, queuedPrompts, pending*, lastSequence
2. (Chat UIs only) GET latest page of messages, paginate upward with the same snapshotID
     → rebuild message bodies from canonical history, never from the event window
3. Subscribe to SSE with ?afterSequence={lastSequence}
     → apply only sequence > lastSequence, deduplicate by eventID
4. As live events arrive
     → update streaming text/tool cards/child rows; throttled-refresh state around run.settled / orchestration events
```

If `state.lastSequence` is ahead of your local cursor, local events were missed. Prefer replaying from the server cursor (or pulling via `replayEvents` if still inside the window) rather than forcing increments onto an old snapshot.

### 8.2 Internals of Client `session.events()`

`client.experimental.nexum.session.events({ sessionID }, options)` is a stateful reconnecting async generator, not a one-shot fetch:

- **Skips transport frames**: events with `sequence === 0` are ignored automatically; only business events with positive sequence are yielded.
- **Deduplicates and tracks cursor**: maintains internal `lastSequence` (initialized to `options.afterSequence ?? 0`) and `lastEventId` (initialized to `options.afterEventID`); drops `sequence <= lastSequence`; reconnect requests send `afterSequence=lastSequence` and `Last-Event-ID`.
- **Stays open across Runs**: receiving `run.settled` or `session.*` terminal **does not break the loop immediately**. While the underlying SSE stream stays open, subsequent events (such as a wake-up Run after children finish) keep yielding. The generator only returns normally when the underlying stream ends AND a terminal event (`session.completed/failed/cancelled`, `run.settled`, `run.timeout`) was seen on this connection; otherwise it treats the close as "stream ended before terminal" and reconnects. Pass `options.signal` (`AbortSignal`) to stop on demand.
- **Auto-reconnect**: defaults `maxReconnects = 3`, `maxReconnectTimeMs = 30_000`, `reconnectBaseDelayMs = 250`, `reconnectMaxDelayMs = 5_000` with exponential backoff and 0.75–1.25 jitter. Exhaustion throws `NexumClientError` with `code = "NEXUM_TRANSPORT_ERROR"`.
- **Errors not retried**: non-transport `NexumClientError`s are thrown immediately — **including `410` (`code = "NEXUM_EVENT_CURSOR_EXPIRED"`) and `400`**. Catch them outside, fetch fresh `state`, and re-call `events()` with the new `afterSequence`.
- **`onGap` for sequence holes**: when `event.sequence > lastSequence + 1` arrives, calls `options.onGap({ sessionID, expectedSequence, receivedSequence })`.
  - Inside the callback, fetch `state` (and messages) to rebuild the panel, then return the highest `sequence` covered by the snapshot (number or `{ sequence, terminal?: boolean }`).
  - Client sets `lastSequence` to that value, clears `lastEventId`, and resubscribes with `afterSequence = recovery.sequence` (events already covered by the snapshot are not yielded again).
  - Returning `{ sequence, terminal: true }` ends iteration cleanly (useful when the snapshot already shows a final state and you want to stop).
  - A missing callback, empty/invalid return value, or a second gap after recovery throws an error with `code = "NEXUM_EVENT_GAP"`. Keep an outer loop that handles `NEXUM_EVENT_GAP` by doing a full snapshot rebuild.
- **Short-lived streams / tests**: with `closeOnStreamEnd: true`, the generator returns normally as soon as the stream ends.

### 8.3 `replayEvents`: paginated JSON catch-up

When not maintaining SSE or manually filling a window, use bounded JSON replay:

```ts
const page = await client.experimental.nexum.session.replayEvents({
  sessionID,
  afterSequence: lastSequence,
  limit: 100,
})
// page.data: { events, cursor: { oldestSequence, latestSequence }, nextSequence, hasMore }
for (const event of page.data.events) {
  // Apply event (still deduplicate by sequence yourself)
}
if (page.data.hasMore) {
  // Next page: pass afterSequence: page.data.nextSequence - 1
}
```

It shares the 256-event retention window and returns `410` if the cursor is too old (then rebuild from `data.snapshot`).

## 9. Complete task progress panel example

The following self-contained TypeScript script (`bun run progress-panel.ts <sessionID>`) combines **live SSE + `state` snapshot (`task` / `orchestrations` / `goals`) + SubAgent catalog + Journal timeline**, handling cross-Run long connections, `recovery_waiting`, reconnects, `410` cursor expiry, and `onGap` recovery.

```ts
import { Nexum, NexumClientError } from "nexum-ai/client"
import type { NexumSessionState, NexumSubagentCatalogItem } from "nexum-ai/protocol"

const baseUrl = process.env.NEXUM_URL ?? "http://127.0.0.1:4097"
const sessionID = process.argv[2] ?? "<SESSION_ID>"

const client = Nexum.make({ baseUrl })

type PanelModel = {
  snapshot?: NexumSessionState
  subagents: readonly NexumSubagentCatalogItem[]
  runningTools: Map<string, string>
  retryNotice?: string
  lastEventType?: string
  lastSequence: number
  journalSummary: string[]
}

const model: PanelModel = {
  subagents: [],
  runningTools: new Map(),
  lastSequence: 0,
  journalSummary: [],
}

let refreshTimer: ReturnType<typeof setTimeout> | undefined

// Pull authoritative snapshot and child catalog: initial load, throttled sync, and recovery
async function refreshSnapshot(): Promise<void> {
  const [stateRes, subagentRes] = await Promise.all([
    client.experimental.nexum.session.state({ sessionID }),
    client.experimental.nexum.subagent.list({ parentSessionID: sessionID }),
  ])
  model.snapshot = stateRes.data
  model.subagents = subagentRes.data.subagents
  if (stateRes.data.lastSequence > model.lastSequence) {
    model.lastSequence = stateRes.data.lastSequence
  }
  render()
}

// Throttle snapshot pulls so dense subagent.progress / tool bursts do not flood HTTP
function scheduleRefresh(delayMs = 300): void {
  if (refreshTimer) return
  refreshTimer = setTimeout(() => {
    refreshTimer = undefined
    void refreshSnapshot().catch((error) => console.error("Snapshot refresh failed:", error))
  }, delayMs)
}

// Pull parent-execution orchestration facts from the Journal for a compact timeline
async function refreshJournal(): Promise<void> {
  const executionID = model.snapshot?.task?.executionID
  if (!executionID) return
  const res = await client.experimental.nexum.session.journal({ sessionID, executionID })
  model.journalSummary = res.data.entries
    .filter((entry) => entry.type.startsWith("orchestration."))
    .slice(-12)
    .map((entry) => `${entry.occurredAt.slice(11, 19)} ${entry.type} ${JSON.stringify(entry.data ?? {})}`)
}

function applyEvent(event: { type: string; sequence: number; eventID: string; data?: unknown }): void {
  if (event.sequence <= model.lastSequence) return // dedupe / stale protection
  model.lastSequence = event.sequence
  model.lastEventType = event.type
  const data = (event.data ?? {}) as Record<string, unknown>

  // Maintain running tools idempotently by toolCallID without double counting
  if (event.type === "tool.started" || event.type === "tool.request") {
    const toolCallID = typeof data.toolCallID === "string" ? data.toolCallID : undefined
    if (toolCallID) model.runningTools.set(toolCallID, String(data.toolName ?? "tool"))
  }
  if (event.type === "tool.completed" || event.type === "tool.result") {
    const toolCallID = typeof data.toolCallID === "string" ? data.toolCallID : undefined
    if (toolCallID) model.runningTools.delete(toolCallID)
  }

  if (event.type === "model.retry") {
    model.retryNotice = `Model retrying: attempt ${data.attempt}/${data.maxRetries}`
  }
  if (event.type === "assistant.text" || event.type === "run.started") {
    model.retryNotice = undefined
  }

  // Aggregate verifiedTasks is computed server-side; sync from state after relevant facts
  if (
    event.type === "run.settled" ||
    event.type === "session.recovery.pending" ||
    event.type === "session.completed" ||
    event.type === "session.failed" ||
    event.type === "session.cancelled" ||
    event.type.startsWith("subagent.") ||
    event.type.startsWith("prompt.")
  ) {
    scheduleRefresh()
  }
  render()
}

function render(): void {
  const s = model.snapshot
  const orchestrations = s?.orchestrations ?? []
  const lines: string[] = []
  lines.push(`=== Session ${sessionID} | status=${s?.session.status ?? "unknown"} | cursor=${model.lastSequence} ===`)

  if (s?.task) {
    lines.push(`Current execution: executionID=${s.task.executionID} status=${s.task.status} startedAt=${s.task.taskStartedAt ?? "-"}`)
  }
  if (orchestrations.length === 0) {
    lines.push("Orchestration: none (regular single-Agent task)")
  }
  for (const o of orchestrations) {
    const percent = o.totalTasks > 0 ? Math.round((o.verifiedTasks / o.totalTasks) * 100) : 0
    lines.push(
      `Plan ${o.planID} [${o.state}]: verified ${o.verifiedTasks}/${o.totalTasks} (${percent}%) | ` +
        `children running=${o.activeChildren} queued=${o.queuedChildren} failed=${o.failedChildren}`,
    )
  }
  for (const g of s?.goals ?? []) {
    lines.push(
      `Goal [${g.status}] verification=${g.verification?.status ?? "-"}: ${g.objective}` +
        (g.progress ? ` | progress: ${g.progress}` : ""),
    )
  }
  if (model.subagents.length > 0) {
    lines.push("SubAgents:")
    for (const sub of model.subagents) {
      lines.push(`  - [${sub.status}] ${sub.label ?? sub.name} (${sub.taskPreview ?? sub.childSessionID})`)
    }
  }
  if (model.runningTools.size > 0) {
    lines.push(`Running tools: ${[...model.runningTools.values()].join(", ")}`)
  }
  if (model.retryNotice) lines.push(model.retryNotice)
  const pendingCount = (s?.pendingPermissions.length ?? 0) + (s?.pendingQuestions.length ?? 0)
  if (pendingCount > 0) lines.push(`Note: ${pendingCount} permission/question requests awaiting user input`)
  if (model.journalSummary.length > 0) {
    lines.push("Recent orchestration Journal:")
    for (const line of model.journalSummary) lines.push(`  ${line}`)
  }
  console.clear()
  console.log(lines.join("\n"))
}

async function main(): Promise<void> {
  await refreshSnapshot()
  await refreshJournal().catch(() => undefined)

  let controller = new AbortController()
  process.on("SIGINT", () => controller.abort())

  // Outer loop recovers from 410 cursor expiry, NEXUM_TRANSPORT_ERROR exhaustion, and NEXUM_EVENT_GAP
  while (!controller.signal.aborted) {
    try {
      for await (const event of client.experimental.nexum.session.events(
        { sessionID },
        {
          afterSequence: model.lastSequence,
          signal: controller.signal,
          onGap: async ({ expectedSequence, receivedSequence }) => {
            console.error(`Event gap detected (${expectedSequence}..${receivedSequence}); rebuilding from snapshot`)
            await refreshSnapshot()
            // Snapshot now covers model.lastSequence; Client resubscribes from afterSequence=that value
            return model.lastSequence
          },
        },
      )) {
        applyEvent(event)
      }
      // Stream ended normally (terminal seen + underlying stream closed): check if work is still active
      await refreshSnapshot()
      const hasActiveWork =
        model.snapshot?.session.status === "running" ||
        (model.snapshot?.orchestrations ?? []).some((o) =>
          !["completed", "failed", "cancelled"].includes(o.state),
        )
      if (!hasActiveWork) break
      await new Promise((resolve) => setTimeout(resolve, 500))
    } catch (error) {
      if (controller.signal.aborted) break
      const isRecoverable =
        (error instanceof NexumClientError &&
          (error.code === "NEXUM_TRANSPORT_ERROR" || error.code === "NEXUM_EVENT_CURSOR_EXPIRED" || error.code === "NEXUM_EVENT_GAP")) ||
        error instanceof Error
      if (!isRecoverable) throw error
      console.error("Event stream interrupted; rebuilding snapshot and reconnecting:", error)
      await new Promise((resolve) => setTimeout(resolve, 1000))
      await refreshSnapshot()
      controller = new AbortController()
      process.on("SIGINT", () => controller.abort())
    }
  }
}

void main()
```

Key design choices in this example:

1. **SSE handles low-latency detail, snapshots handle authoritative aggregate numbers** (`verifiedTasks/totalTasks`). Relevant facts trigger a 300ms throttled `state` refresh instead of guessing progress client-side or hammering HTTP.
2. **`onGap` returns `model.lastSequence`** after `refreshSnapshot()` updates it from `state.lastSequence`. Because the Client only allows one gap recovery per pass, an outer `catch` still handles `NEXUM_EVENT_GAP` with a full snapshot rebuild.
3. **Does not stop early during orchestration**: if the stream ever ends cleanly, the outer `while` checks whether `session.status` is `running` or any `orchestrations` entry is non-terminal before deciding to exit.
4. **Knowing when the entire task is truly done**:
   - Regular task: `session.completed` and `state.session.status === "completed"`.
   - Orchestrated task: `orchestrations` plan reaches `completed` (or `failed` / `cancelled`) and any Goal reaches `status === "completed"` with `verification.status === "passed"`. Intermediate `run.settled` events (especially `result === "recovery_waiting"`) never mean overall completion.

### 9.1 Plain HTTP / curl debugging combination

When you cannot run the TypeScript script, combine these commands manually:

```bash
BASE=http://127.0.0.1:4097
SID=<SESSION_ID>

# 1. Aggregate progress, goals, task timing, and lastSequence (read .data)
curl -s "$BASE/api/nexum/session/$SID/state"

# 2. Live SSE (ideally starting from state.data.lastSequence)
curl -N "$BASE/api/nexum/session/$SID/events?afterSequence=0"

# 3. JSON bounded event replay without holding SSE
curl -s "$BASE/api/experimental/nexum/session/$SID/events?afterSequence=0&limit=50"

# 4. SubAgent catalog (per-child status, timing, failure code)
curl -s "$BASE/api/experimental/nexum/session/$SID/subagents"

# 5. Orchestration Journal (EXECUTION_ID = parent execution ID from state.data.task.executionID)
curl -s "$BASE/api/experimental/nexum/session/$SID/executions/<EXECUTION_ID>/journal"

# 6. Goal list with verification evidence
curl -s "$BASE/api/experimental/nexum/session/$SID/goals"
```

## 10. Choosing between Plugin Hook and external SSE

`plugin-integration.md` and `plugins.md` explain consuming the same runtime facts through **Plugin Hooks**. Differences from SSE:

| Aspect | Session SSE / Client `events()` | Plugin Hook (`nexum.plugin-hook.v1`) |
| --- | --- | --- |
| Where it runs | Any client process (browser, CLI, backend service) over HTTP | A Plugin loaded inside the Nexum Server process |
| How to subscribe | Connect to a `sessionID`'s SSE URL | Declare `kind: "hook"` and `events: [...]` in Manifest `exports`; handle via `handle(event)` |
| Event field names | Envelope `event.type`, `event.data` | Callback uses `eventType` (not `type`) and includes `extensionContext` passed at Session creation |
| Delivery guarantees | `sequence`, `Last-Event-ID` / `afterSequence` replay over a 256-event window, `410` recovery | No SSE cursor concept; Hook exceptions are isolated into Plugin diagnostics and never block the Agent run |
| Typical use cases | Task progress panels, chat UIs, external dashboards | Usage/billing metering, audit persistence, forwarding to enterprise queues |

Rule of thumb: **use SSE + snapshots for human-facing progress panels; use Plugin Hooks for backend metering/audit/forwarding with your own idempotency and storage.**

## 11. Related links

- [Session capability](session.md) (Session CRUD, page recovery protocol, Continue/Cancel)
- [Requirement orchestration Plugin](requirement-orchestration.md) (English only; orchestration lifecycle, concurrency barrier, recovery and Watchdog)
- [Plugin integration guide](plugin-integration.md) (`nexum.plugin-hook.v1` Hook declaration and consumption)
- [Plugin capabilities](plugins.md) (Hook subscriptions and `extensionContext` examples)
- [UI interaction protocol](../ui/interaction-protocol.md)
- [UI states and recovery](../ui/states.md)
- [Runtime flow](../architecture/runtime-flow.md)
- [Nexum HTTP API](../../apis/nexum.md)
- Authoritative source: [`packages/nexum-protocol/src/index.ts`](../../packages/nexum-protocol/src/index.ts), [`packages/nexum-client/src/index.ts`](../../packages/nexum-client/src/index.ts), [`packages/nexum-server/src/index.ts`](../../packages/nexum-server/src/index.ts), [`packages/nexum-server/test/server.test.ts`](../../packages/nexum-server/test/server.test.ts)

## Event additions in 1.4.0

- **`orchestration.task.updated`** (`NexumOrchestrationTaskUpdatedEventData`) carries `{ planID, task, progress }`, where `progress` is a complete `NexumOrchestrationState` snapshot and `task` is the currently running task or first task. Runtime publishes it only when the state/task fingerprint changes. Merge by `planID`, ignore snapshots older than the current `updatedAt`, and preserve task terminal statuses.
- **Typed terminal errors**: terminal events carry structured `error` alongside legacy `failureCode` and `failureFingerprint` (with optional `primaryError` / `recoveryError`). `error` contains `code`, `type`, safe `message`, `retryable`, `recoverable`, `recoveryAction`, `phase`, `fingerprint`, and whitelisted `diagnostics`.
- **Continuation and Goal recovery**: failure/terminal data (`run.failed`, `session.failed`, `run.settled`) and recovery payloads expose `continuationAvailable`. `session.recovery.pending` uses `recovery: "goal_supervisor"` with reasons `verification_incomplete`, `no_progress`, or `unrecoverable_failure` (`orchestration_waiting` still uses `required_children_active`). A recovery-waiting pair emits `session.recovery.pending` followed by `run.settled` with `result: "recovery_waiting"`; do not stop listening or render completion. Only `session.completed` with `goalVerified === true` is a verified Goal completion.

# Events and SSE capability

[English](events.md) · [简体中文](events.zh-CN.md) · [日本語](events.ja-JP.md) · [한국어](events.ko-KR.md) · [Español](events.es.md) · [Português (Brasil)](events.pt-BR.md) · [繁體中文](events.zh-TW.md)

Runtime events are ordered facts. Protocol wraps each event with an ID and a
Session sequence; Server delivers them through SSE; Client or a Surface folds
them into UI state.

## Event envelope

| Field | Meaning |
| --- | --- |
| `eventID` | Unique event ID and SSE `id` |
| `runID` | Run associated with the event |
| `type` | Protocol event type |
| `sessionID` | Session that owns the event |
| `sequence` | Increasing cursor within the Session |
| `occurredAt` | Event timestamp |
| `data` | Type-specific structured payload |

Common types are `assistant.thinking`, `assistant.reasoning`, `assistant.text`,
`tool.request`, `tool.result`, `permission.requested`, `question.request`,
`context.compaction.*`, `skill.activated`, `model.retry`, and
`session.name.updated` and `session.completed/failed/cancelled`.

`session.name.updated` carries `{ name, updatedAt }`. The Server emits it after
the first accepted user Prompt when it can generate a default Session name;
manual names and later Prompts are not overwritten. Surfaces should update the
matching Session list item by ID and must not render this event as chat content.

## Subscribe and resume

```ts
const state = await client.experimental.nexum.session.state({ sessionID })

for await (const event of client.experimental.nexum.session.events(
  { sessionID },
  { afterSequence: state.lastSequence },
)) {
  render(event)
}
```

On reconnect, send the last processed `sequence` as `afterSequence`. Deduplicate
by `eventID`, keep the Session ID in the subscription key, and do not merge
events from different Sessions.

The Client also accepts `afterEventID` for a first connection. It sends that
value as `Last-Event-ID`; the Server uses the event cursor to replay only newer
facts. Transport events such as `transport.connected`, heartbeat, and
`transport.disconnected` are not business facts and use sequence `0`, so they
must not advance the business cursor or trigger a gap recovery.

When a cursor is expired, the Server returns `data.cursor` plus authoritative
`data.snapshot.state` and `data.snapshot.messages` links. Rebuild from that
snapshot and reconnect without resubmitting the Prompt or changing the
Session terminal state.

## Persistence and terminal states

The persistence adapter records the facts required for replay and recovery.
Events may be retained or pruned according to the adapter policy; the client
must use the returned cursor rather than assuming a sequence starts at zero.
Terminal events stop the current run. A Session can still be queried or
continued according to its state.

See [Session](session.md), [UI states](../ui/states.md), and the
[Runtime API](../../apis/nexum.md).

## SSE connection and replay

The stream is opened at:

```text
GET /api/nexum/session/{sessionID}/events
```

The response is `text/event-stream; charset=utf-8` with no-store caching and a
heartbeat comment frame. A client can resume with `Last-Event-ID`, `after`, or
`afterSequence`. Store both the event ID and sequence when possible. The
default in-memory/file history retains the latest 256 events per Session. If
the cursor is older than retained history, the Server returns `410
NEXUM_EVENT_CURSOR_EXPIRED`; rebuild the projection from canonical history and
the current Session state before reconnecting.

## Projection rules

1. Deduplicate events by `eventID`.
2. Accept only a newer `sequence` for the selected Session; when a gap is
   detected, pause incremental consumption and recover state/history before
   resuming. The Client `events()` API exposes this through `onGap`.
3. Append `assistant.text` and `assistant.reasoning` to the current message.
4. Associate `tool.request` and `tool.result` by `toolCallID`.
5. Create pending cards for Permission and Question requests and close them on
   the matching result or cancellation.
6. Treat `model.retry` as a retry indicator, not a new user message.
7. Use terminal events and `run.settled` to release the busy state.

Long-running input, event sequences, permission waits, Questions, compaction,
and terminal states are all observable and recoverable through this model.

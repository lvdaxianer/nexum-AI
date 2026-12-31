# `nexum-ai/chat-surface`

[English](nexum-chat-surface.md) · [简体中文](nexum-chat-surface.zh-CN.md) · [日本語](nexum-chat-surface.ja-JP.md) · [한국어](nexum-chat-surface.ko-KR.md) · [Español](nexum-chat-surface.es.md) · [Português (Brasil)](nexum-chat-surface.pt-BR.md) · [繁體中文](nexum-chat-surface.zh-TW.md)

Chat Surface is an embeddable Solid UI. Import it from `nexum-ai/chat-surface`.
It projects Session history, SSE events, streaming text, tools, Permission,
Questions, cancel/continue, and Skills into a chat component or Web Component.

## Public API

```tsx
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"

export function ChatPanel(props: { sessionID: string; apiBaseUrl: string }) {
  return <ChatSurface sessionID={props.sessionID} client={{ baseUrl: props.apiBaseUrl }} theme="light" />
}
```

`theme` 可选值为 `"light"` 或 `"dark"`。显式传入后，组件只使用自身固定主题，不受宿主 `html[data-theme]` 或系统深色模式影响；不传时使用默认亮色主题。

The Web Component form is `<nexum-chat session-id="..." api-base-url="..." />`.

## Parameters

| Prop | Required | Meaning |
| --- | --- | --- |
| `sessionID` | yes | Existing Session to display and operate |
| `client` | no | Server URL and transport settings |
| `adapter` | no | Custom `ChatProtocolAdapter` |
| `title` | no | Panel title |
| `theme` | no | Forced `"light"` or `"dark"` theme for the component only |

`sessionID` is reactive. When it changes, the component stops the old event
subscription, loads the new state and history, then resumes events from the
new cursor. The host chooses or creates Sessions; Chat Surface does not create
them. See [Session switching](../examples/full-stack-chat.md#step-7-switch-a-session-and-show-its-history).

When the adapter exposes Session Skill operations, Chat Surface loads the
selected Session's bindings and renders enable/disable controls beside the
global Skill list. The control is Session-scoped: it does not replace global
Skill registration or explicit `@skill` autocomplete. A binding marked
`unavailable` is shown as status and is skipped by the runtime until its global
Skill becomes usable again.

## Subagents

When the parent Session spawns subagents, Chat Surface renders them in two
places. An inline receipt card is inserted into the message stream at the
event's position, showing the name, task preview, status, and elapsed time;
later `subagent.*` events update the same card in place to its terminal state,
and clicking it opens the child Session through `onOpenSubagent`. The subagent
catalog appears as a right-side rail in wide containers (≥720px) and as a
panel above the stream in narrow ones; selecting an entry opens a read-only
child Session transcript with the complete history and continued live events.
The transcript shows the title, status, close action, user task, Agent
responses, reasoning, tool calls, and tool results. It has no composer or
input box. User tasks are right-aligned, child responses and execution items
are left-aligned, and process rows use a flat transparent surface. Only the close button or
Escape dismisses it; clicking outside or re-selecting the same subagent keeps it
open so live progress is not lost accidentally. Pending child permissions remain
actionable in the detail view. Nested subagents indent by depth. The
component consumes only the parent Session's `subagent.*` summary events plus
the child observation stream, and child transcript content never enters the
parent conversation.

Users invoke this flow with ordinary natural language, for example “Start a
subagent to implement the login page and add tests.” To inherit the current
Session history, they can ask to “fork a quality-check subagent from the
current Session.” The model selects `subagent` or `subagent_fork` through Tool
Calling after the Application exposes the tools; `@subagent` is not a special
mention. Without the Subagent Runtime, these tools and the subagent panel are
unavailable.

## Solid and Web Component forms

The component is also available as a Light DOM custom element:

```html
<nexum-chat session-id="session-id" api-base-url="http://127.0.0.1:4097" title="Nexum Chat"></nexum-chat>
```

The public entry exports `ChatSurface`, its props and item types, the
`ChatProtocolAdapter` compatibility exports, protocol method constants, and
`defineChatSurfaceElement`. The custom element dispatches
`nexum-chat-ready` with the current `sessionID` in its detail.

## Adapter boundary

The default adapter uses Client. A host can inject another adapter when the
transport is not HTTP/SSE, but it must provide `loadHistory`, `loadState`,
`subscribeEvents`, `listSkills`, `sendMessage`, `replyPermission`,
`replyQuestion`, `cancelQuestion`, `cancelRun`, and `continueRun`.
`loadSessionSkills`, `enableSessionSkill`, and `disableSessionSkill` are
optional host operations; the default adapter maps them to the Session Skill
HTTP routes.
`listSubagents`, `getSubagent`, `startSubagent`, `promptSubagent`, and
`cancelSubagent` are optional subagent operations; the default adapter maps
them to the subagent HTTP routes, and without them the subagent panel stays
hidden while inline receipts remain read-only.
Chat Surface deduplicates by `eventID` and associates cards by request and tool
IDs; it does not implement Core execution or policy decisions.

## Release 1.4.0 capabilities

- **Task progress panel**: ChatSurface consumes `orchestration.task.updated` (`progress` snapshots) and renders a collapsible floating panel with completion count, progress bar, status legend, task status icons, dependency titles, running activity, and `failureCode`. When no non-empty orchestration plan exists, it derives the same view from the direct subagent catalog and activity.
- **Deterministic merging**: incoming snapshots older than the stored `updatedAt` are ignored; already terminal task statuses are preserved; plan state/counters are recomputed from protected tasks; malformed event payloads are ignored without breaking chat. Subagent statuses (`starting`/`running`, `completed`, `failed`, `cancelled`/`inactive`) map into the shared task statuses.
- **Run outcomes and errors**: terminal projection separates user-input wait, permission wait, recovery/checking, retryable vs non-continuable failure (via `continuationAvailable`), `goal_supervisor` states (`checking_goal`, `needs_attention`, `goal_blocked`), and verified completion (`goalVerified === true`). Non-continuable terminal states freeze task timers; terminal status notices are deduplicated. Typed `error` payloads are shown with safe summaries, and upward scroll flicker during live updates is smoothed.

[Browser Runtime](../capabilities/browser.md)

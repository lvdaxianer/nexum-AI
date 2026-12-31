# Nexum chat-Surface

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum chat-Surface is published at `nexum-ai/chat-surface`. It provides the chat-surface boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/chat-surface`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import type { ChatSurfaceProps } from "nexum-ai/chat-surface"
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"
```

```tsx
import { ChatSurface } from "nexum-ai/chat-surface"
import "nexum-ai/chat-surface/styles.css"

export function ChatPanel(props: { sessionID: string; apiBaseUrl: string }) {
  return <ChatSurface sessionID={props.sessionID} client={{ baseUrl: props.apiBaseUrl }} locale="en-US" theme="light" title="Nexum Chat" showHeader={false} />
}
```

## Plugin model reasoning protocol

ChatSurface consumes Plugin model events from the same Session SSE stream as the
main Agent. The frontend keeps the provider's reasoning `delta` unchanged: it
does not summarize, rewrite, or fabricate reasoning when the provider reports
`plugin.model.reasoning.unavailable`.

The public frontend protocol is exported from `nexum-ai/chat-surface`:

```ts
import { CHAT_PLUGIN_MODEL_EVENT_TYPES, readChatPluginModelEvent } from "nexum-ai/chat-surface"
```

`plugin.model.started` creates a temporary Plugin status, consecutive
`plugin.model.reasoning` events are appended by `invocationID`, and
`plugin.model.completed` or `plugin.model.failed` closes only that invocation.
`ChatItem.pluginID` and `ChatItem.pluginInvocationID` identify the source in the
existing message timeline; no additional drawer or layout is required.

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-chat-surface.md)
- [Runtime API](../../apis/nexum.md)

## File attachments

Supported extensions: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz, and .tgz.


Nexum accepts text, configuration, source-code, Markdown, CSV, DOC/DOCX, and PDF files, plus ZIP, TAR, TAR.GZ, and TGZ archives. ChatSurface keeps a file inline only when it is at most 64 KiB and its estimated content is at most 8,000 tokens; images remain bounded inline multimodal attachments.

Larger files are uploaded to a Runtime-managed, Session-scoped attachment workspace separate from the project workspace. Uploads use resumable binary chunks of about 8 MiB, idempotency keys, checksum validation, and status polling. The Prompt carries only an attachment reference, never a large Base64 payload or the server's absolute path.

Models retrieve resources on demand through bounded lexical search and file/line-range reads. Results include source metadata and are capped per call; full-file contents are not placed into context automatically. OCR, RAR, 7z, encrypted archives, and recursive nested-archive extraction are not supported.
## License

MIT

## Release 1.4.0 capabilities

- **Task progress panel**: ChatSurface consumes `orchestration.task.updated` (`progress` snapshots) and renders a collapsible floating panel with completion count, progress bar, status legend, task status icons, dependency titles, running activity, and `failureCode`. When no non-empty orchestration plan exists, it derives the same view from the direct subagent catalog and activity.
- **Deterministic merging**: incoming snapshots older than the stored `updatedAt` are ignored; already terminal task statuses are preserved; plan state/counters are recomputed from protected tasks; malformed event payloads are ignored without breaking chat. Subagent statuses (`starting`/`running`, `completed`, `failed`, `cancelled`/`inactive`) map into the shared task statuses.
- **Run outcomes and errors**: terminal projection separates user-input wait, permission wait, recovery/checking, retryable vs non-continuable failure (via `continuationAvailable`), `goal_supervisor` states (`checking_goal`, `needs_attention`, `goal_blocked`), and verified completion (`goalVerified === true`). Non-continuable terminal states freeze task timers; terminal status notices are deduplicated. Typed `error` payloads are shown with safe summaries, and upward scroll flicker during live updates is smoothed.

[Browser Runtime](../../docs/capabilities/browser.md)

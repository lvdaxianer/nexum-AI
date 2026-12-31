# Nexum protocol

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum protocol is published at `nexum-ai/protocol`. It provides the protocol boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/protocol`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import { NEXUM_API_PREFIX, NEXUM_PROTOCOL_VERSION, type NexumEvent } from "nexum-ai/protocol"

console.log(NEXUM_PROTOCOL_VERSION, NEXUM_API_PREFIX)
function consume(event: NexumEvent) { /* 按事件类型更新 UI */ }
```

## Plugin model reasoning protocol

`nexum.plugin-model.v1` defines how a Plugin exposes a model invocation without hiding the provider stream. The host publishes the exact non-empty provider reasoning deltas as `plugin.model.reasoning`; it must not replace them with a host-generated summary or claim that reasoning exists when the provider did not return it.

The lifecycle is `plugin.model.started`, zero or more `plugin.model.reasoning` and `plugin.model.text` events, then `plugin.model.completed` or `plugin.model.failed`. If no reasoning chunk was returned, the host emits `plugin.model.reasoning.unavailable` with `reason: "not_returned"`. Every event carries `pluginID` and `invocationID`; `runID` and `executionID` preserve correlation with the parent loop.

These events use the existing Session event stream and SSE endpoint. Consumers can render them beside main Agent events and distinguish them by the `plugin.model.*` type and `data.pluginID`; no second transport is required.

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-protocol.md)
- [Runtime API](../../apis/nexum.md)

## File attachments

Supported extensions: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz, and .tgz.


Nexum accepts text, configuration, source-code, Markdown, CSV, DOC/DOCX, and PDF files, plus ZIP, TAR, TAR.GZ, and TGZ archives. ChatSurface keeps a file inline only when it is at most 64 KiB and its estimated content is at most 8,000 tokens; images remain bounded inline multimodal attachments.

Larger files are uploaded to a Runtime-managed, Session-scoped attachment workspace separate from the project workspace. Uploads use resumable binary chunks of about 8 MiB, idempotency keys, checksum validation, and status polling. The Prompt carries only an attachment reference, never a large Base64 payload or the server's absolute path.

Models retrieve resources on demand through bounded lexical search and file/line-range reads. Results include source metadata and are capped per call; full-file contents are not placed into context automatically. OCR, RAR, 7z, encrypted archives, and recursive nested-archive extraction are not supported.
## License

MIT

## Release 1.4.0 capabilities

- `NexumProtocolError` is the dependency-free public error DTO: `code`, `type` (`NexumProtocolErrorType`), `message`, `retryable`, `recoverable`, `recoveryAction`, `phase`, `fingerprint`, bounded `diagnostics`, and optional `traceId`/`requestId`/`runID`/`executionID`. `NexumErrorPayload` adds optional `error` while keeping `errorCode`, `message`, `traceId`, and `meta`.
- `NexumRunTerminalEventData` and `NexumRunSettledEventData` carry optional `error` and `continuationAvailable` (and recovery correlation fields such as `failureFingerprint`, `primaryError`, `recoveryError`). `session.recovery.pending` can carry `recovery: "goal_supervisor"`.
- `orchestration.task.updated` maps to `NexumOrchestrationTaskUpdatedEventData` (`planID`, `task`, `progress: NexumOrchestrationState`) with `NexumOrchestrationTaskState` statuses `queued`, `running`, `completed`, `blocked`, `failed`, `cancelled`. Protocol also exports the shared Browser types and `BrowserInspectBatch*` contracts.

[Browser Runtime](../../docs/capabilities/browser.md)

# Nexum Runtime API

[English](nexum.md) · [简体中文](nexum.zh-CN.md) · [日本語](nexum.ja-JP.md) · [한국어](nexum.ko-KR.md) · [Español](nexum.es.md) · [Português (Brasil)](nexum.pt-BR.md) · [繁體中文](nexum.zh-TW.md)

This is the HTTP/SSE reference for Nexum Server. The base API prefix is
`/api/nexum`; the current experimental prefix is `/api/experimental/nexum`.
All responses use the versioned JSON envelope and Session events are available
as ordered SSE frames.

| Item | Contract |
| --- | --- |
| Module | Nexum Runtime HTTP/SSE API (`apis/nexum.md`) |
| Responsibility | Expose Runtime capabilities, Session lifecycle, interactions, events, Skills, and MCP to a Client |
| Base prefixes | Stable `/api/nexum`; experimental `/api/experimental/nexum` |
| Callers | Nexum Client, Chat Surface, CLI, Web, desktop, and other-language clients |
| Authentication | Loopback may be anonymous; non-loopback requires the configured Bearer token |

### Controller/route coverage

| Route group | Endpoints documented in this module |
| --- | --- |
| Health and discovery | Health, capabilities, model, model registry, role prompt, attachment limits, experimental locale |
| Session | List/create, update/delete, mode, goal mode, state, prompt, cancel, events, messages, indexed attachment reads, continue |
| Session attachments | Experimental resource create, chunk upload, completion, status, and cancellation |
| Human interaction | Permission requests, policy rules, Questions |
| Skills | Global list, detail, register, refresh, validate, activate, unregister, remove source, and Session bindings |
| MCP | Registration, connection control, catalogs, OAuth |

## Beginner request flow

1. `GET /api/nexum/capabilities` to discover the protocol and enabled features.
2. `POST /api/nexum/session` to create a Session, or `GET` to list Sessions.
3. `POST /api/nexum/session/{sessionID}/prompt` to submit user input.
4. `GET /api/nexum/session/{sessionID}/events` to stream progress.
5. `GET /api/nexum/session/{sessionID}/state` and the experimental `messages` endpoint to restore a UI.
6. Reply to Permission/Question requests, or use cancel/continue when appropriate.

## Health and capabilities

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health/live` | Process is alive |
| `GET` | `/health/ready` | Server is ready |
| `GET` | `/api/nexum/capabilities` | Protocol version, features, operations, and event types |

## Model and role prompt

| Method | Path | Body / query | Purpose |
| --- | --- | --- | --- |
| `GET` / `PUT` | `/api/nexum/model` | model configuration for `PUT` | Read or save model settings |
| `POST` | `/api/nexum/model/probe` | probe request | Check model capabilities |
| `GET` | `/api/nexum/providers` | none | Read provider catalog and, when configured, the two model pools |
| `GET` / `PUT` | `/api/experimental/nexum/models` | model definition for `PUT` | List or upsert typed `llm`/`multimodal` model definitions |
| `PUT` | `/api/experimental/nexum/models/{id}/default` | no body | Select the default task model |
| `GET` / `PUT` / `DELETE` | `/api/nexum/role-prompt` | `{ "prompt": "..." }` for `PUT` | Read, update, or reset the Runtime role prompt |

The role prompt is configured separately from a Session's optional
`sessionPrompt` and from each user's `session.prompt({ text })` message.
Do not send credentials back to the browser; use the backend's credential
reference/configuration boundary.

When Application model pools are configured, `GET /api/nexum/providers` includes
`data.modelPools.llm` and `data.modelPools.multimodal`. `llm` is always the
required answer/tool model pool. `multimodal` may be empty and is only used for
image interpretation. A model may appear in both pools and each public model
definition contains capability metadata plus `credentialConfigured`, but never
the credential value.

```json
{
  "data": {
    "modelPools": {
      "llm": [{ "id": "llm-one", "kind": "llm", "capabilities": ["text"], "roles": ["llm"] }],
      "multimodal": [{ "id": "vision-one", "kind": "multimodal", "capabilities": ["text", "vision"], "roles": ["llm", "multimodal"] }]
    }
  }
}
```

## Attachment limits (experimental)

`GET /api/experimental/nexum/attachment-limits` returns the effective limits
used by the Server for Prompt validation and Session attachment resource
creation. ChatSurface and other clients should read this endpoint instead of
duplicating deployment-specific values. The default limits are 100 MiB per file,
256 MiB per request batch, and 10 attachments per batch. `maxInlineImageBytes`
is a separate 20 MiB safety ceiling for images kept inline in a Prompt; the
effective inline image limit is the smaller of it and `maxFileBytes`.

### Read attachment limits

| 项目 | 内容 |
| --- | --- |
| Method | `GET` |
| URL | `/api/experimental/nexum/attachment-limits` |
| Request body | 不适用 |
| Query parameters | 不适用 |
| Request headers | `Accept: application/json` 可选；非 loopback 部署需要 `Authorization: Bearer <ACCESS_TOKEN>` |
| Request cookies | 不适用 |
| Idempotency | 只读且幂等；不适用 |

成功响应为 `200 OK`，`Content-Type` 为 `application/json`，不设置 Cookie：

```json
{
  "data": {
    "maxFileBytes": 104857600,
    "maxBatchBytes": 268435456,
    "maxAttachments": 10,
    "maxInlineImageBytes": 20971520
  },
  "meta": {
    "protocolVersion": "nexum.runtime.v1",
    "traceId": "trace_attachment_limits_001"
  }
}
```

| 字段 | 类型 | 必有 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `data.maxFileBytes` | integer | 是 | `104857600` | 单个附件允许的最大字节数 |
| `data.maxBatchBytes` | integer | 是 | `268435456` | 一次 Prompt 的附件总字节数上限 |
| `data.maxAttachments` | integer | 是 | `10` | 一次 Prompt 最多附件数 |
| `data.maxInlineImageBytes` | integer | 是 | `20971520` | 图片 inline 到 Prompt 时的独立安全上限 |
| `meta.protocolVersion` | string | 是 | 无 | 协议版本 |
| `meta.traceId` | string | 是 | 无 | 排障关联 ID |

```bash
curl 'http://127.0.0.1:4097/api/experimental/nexum/attachment-limits' \
  --header 'Accept: application/json' \
  --header 'Authorization: Bearer <ACCESS_TOKEN>'
```

| HTTP status | `errorCode` | Meaning and caller action |
| --- | --- | --- |
| `200` | none | Effective limits returned successfully. |
| `401` | authentication error | The configured access token is missing or invalid; authenticate and retry. |
| `405` | `NEXUM_METHOD_NOT_ALLOWED` | Use `GET`; do not retry another method. |
| `500` | `NEXUM_INTERNAL_ERROR` | Runtime failure; use the returned `traceId` when retrying or reporting the issue. |

## Global language and Prompt Profile

The experimental locale resource controls the Runtime's global language for
future Sessions. It does not mutate existing Sessions: each Session returns the
immutable Prompt Profile snapshot that was captured when it was created. The
public profile contains language metadata only; the internal system prompt is
never returned over HTTP.

| Method | Path | Body | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/experimental/nexum/locale` | none | Read the current global locale and public Prompt Profile metadata |
| `PUT` | `/api/experimental/nexum/locale` | `{ "locale": "zh-CN" }` | Change the global locale for newly created Sessions |

Supported locales are `zh-CN` (default), `en-US`, and `ja-JP`. The locale
value is a BCP 47-shaped identifier and the Protocol keeps the catalog
extensible.

### Read locale

```http
GET /api/experimental/nexum/locale
Accept: application/json
```

Request headers: `Accept` is optional and cookies are not applicable. A
successful response is `200 OK`:

```json
{
  "data": {
    "locale": "en-US",
    "promptProfile": {
      "version": "1",
      "locale": "en-US",
      "displayName": "English",
      "outputLanguage": "English",
      "reasoningLanguage": "English"
    }
  },
  "meta": {
    "protocolVersion": "nexum.runtime.v1",
    "traceId": "trace_locale_001"
  }
}
```

```bash
curl 'http://127.0.0.1:4097/api/experimental/nexum/locale' \
  --header 'Accept: application/json'
```

### Update locale

```http
PUT /api/experimental/nexum/locale
Content-Type: application/json
Accept: application/json

{ "locale": "ja-JP" }
```

The update is idempotent. It returns the same `NexumLocaleResponse` shape as
the read operation with `200 OK`; the response includes `x-trace-id` and no
cookies. A subsequent `POST /api/nexum/session` captures the new locale.

```bash
curl --request PUT 'http://127.0.0.1:4097/api/experimental/nexum/locale' \
  --header 'Content-Type: application/json' \
  --header 'Accept: application/json' \
  --data '{"locale":"ja-JP"}'
```

| HTTP status | `errorCode` | Meaning and caller action |
| --- | --- | --- |
| `200` | none | Locale response returned successfully. |
| `400` | `NEXUM_INVALID_LOCALE` | Body is missing or locale is not one of the supported catalog values; keep the current selection and show a validation message. |
| `405` | `NEXUM_METHOD_NOT_ALLOWED` | Use `GET` to read or `PUT` to update. |
| `500` | `NEXUM_LOCALE_STORAGE_FAILED` | Locale persistence failed; keep the current UI selection and retry using the returned `traceId`. |

`promptProfile` is also included on newly created and listed Session resources
when the server has a language snapshot. Session-level language changes are not
supported: create a new Session after changing the global locale.

## Session resources

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/nexum/session` | List top-level Sessions |
| `POST` | `/api/nexum/session` | Create a Session |
| `PUT` | `/api/nexum/session/{sessionID}` | Rename/update a Session |
| `PATCH` | `/api/nexum/session/{sessionID}/models` | Update the LLM and optional multimodal bindings |
| `PUT` | `/api/nexum/session/{sessionID}/model` | Legacy alias that updates only the LLM binding |
| `PUT` | `/api/nexum/session/{sessionID}/mode` | Switch between Plan and Build Agent modes |
| `PUT` | `/api/nexum/session/{sessionID}/goal-mode` | Enable or disable autonomous Permission/Question handling |
| `DELETE` | `/api/nexum/session/{sessionID}` | Delete Session history and runtime records |
| `GET` | `/api/nexum/session/{sessionID}/state` | Read status, pending interactions, and event cursor |
| `GET` | `/api/experimental/nexum/session/{sessionID}/executions/{executionID}/journal` | Replay the append-only durable execution facts |
| `GET` | `/api/nexum/session/{sessionID}/skills` | List this Session's Skill bindings |
| `POST` | `/api/nexum/session/{sessionID}/skills` | Add a private Skill by `name`, optionally copying a local source by `path` |
| `GET` | `/api/nexum/session/{sessionID}/skills/{skillID}` | Read one Session Skill binding |
| `POST` | `/api/nexum/session/{sessionID}/skills/refresh` | Re-scan Session-owned Skill metadata |
| `PUT` | `/api/nexum/session/{sessionID}/skills/{skillID}` | Enable a global Skill for this Session |

## Session attachment resources (experimental)

Attachment resources keep large files outside the Prompt JSON body. The
resource directory is Runtime-managed and Session-scoped; by default it is
under the Runtime data directory (or an explicit `attachmentRoot`), not the
Project Workspace. The current upload contract accepts raw binary chunks and
does not expose server filesystem paths. A completed upload is `parsing` until
the parser/indexer marks it `ready`; only `ready` resources may be referenced
by a Prompt.

| Method | Path | Request body | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/experimental/nexum/session/{sessionID}/attachments` | JSON metadata | Create an `uploading` resource and return its `attachmentID` |
| `PUT` | `/api/experimental/nexum/session/{sessionID}/attachments/{attachmentID}/chunks/{chunkIndex}` | `application/octet-stream` | Upload or retry one chunk |
| `POST` | `/api/experimental/nexum/session/{sessionID}/attachments/{attachmentID}/complete` | Optional JSON checksum | Verify the whole file and enter `parsing` |
| `GET` | `/api/experimental/nexum/session/{sessionID}/attachments/{attachmentID}` | None | Read the caller's resource status |
| `DELETE` | `/api/experimental/nexum/session/{sessionID}/attachments/{attachmentID}` | None | Cancel an incomplete resource |
| `POST` | `/api/experimental/nexum/session/{sessionID}/attachments/{attachmentID}/search` | `{ "query": "...", "limit": 8, "maxChars": 16384 }` | Search the persisted lexical index and return bounded source chunks |
| `GET` | `/api/experimental/nexum/session/{sessionID}/attachments/{attachmentID}/read?path=...&startLine=1&endLine=200&maxChars=32768` | None | Read a bounded internal file/line range from a ready resource |

All endpoints require the Session to exist and only access resources whose
manifest is bound to that Session. Loopback callers may omit authentication;
non-loopback deployments use the configured `Authorization: Bearer
<ACCESS_TOKEN>` header. Cookies are not applicable. JSON requests and
responses use `application/json`; chunk requests use
`application/octet-stream`. The default maximum resource size is 100 MiB,
matching `maxFileBytes` from the attachment limits endpoint. The default
maximum chunk size is 8 MiB; the Server options can lower or raise the file and
batch limits.

### Create an attachment resource

```http
POST /api/experimental/nexum/session/{sessionID}/attachments
Content-Type: application/json
Accept: application/json
Idempotency-Key: attachment-create-001

{
  "name": "application-dev.properties",
  "mime": "text/plain",
  "sizeBytes": 4096,
  "sha256": "<FILE_SHA256>"
}
```

`name` must be a single filename without `/` or `\\`; `mime` must be a valid
MIME type; `sizeBytes` is a non-negative safe integer. The successful response
is `201 Created`:

```json
{
  "data": {
    "attachmentID": "att_01HXYZ",
    "name": "application-dev.properties",
    "mime": "text/plain",
    "sizeBytes": 4096,
    "receivedBytes": 0,
    "status": "uploading"
  },
  "meta": { "protocolVersion": "nexum.runtime.v1", "traceId": "trace_att_001" }
}
```

### Upload a chunk and complete the resource

Chunks are addressed by zero-based `chunkIndex`. The body is the raw binary
chunk, not Base64. An optional `x-chunk-sha256` header validates that chunk.
Submitting the same index and identical checksum is an idempotent retry;
submitting different bytes for an accepted index returns a conflict.

```bash
curl --request PUT \
  'http://127.0.0.1:4097/api/experimental/nexum/session/{sessionID}/attachments/{attachmentID}/chunks/0' \
  --header 'Content-Type: application/octet-stream' \
  --data-binary '@application-dev.properties.part-0'

curl --request POST \
  'http://127.0.0.1:4097/api/experimental/nexum/session/{sessionID}/attachments/{attachmentID}/complete' \
  --header 'Content-Type: application/json' \
  --data '{"sha256":"<FILE_SHA256>"}'
```

The chunk response is `200 OK` and includes `chunkIndex`, `acceptedBytes`,
`receivedBytes`, `totalBytes`, and the current resource `status`. Complete
returns `200 OK` with the resource status `parsing`; a parser/indexer will
later transition it to `ready`, `failed`, or `expired`.

The parser handles common text/config/code files, Markdown, CSV, DOC/DOCX,
PDF text objects, ZIP, TAR, TAR.GZ, and TGZ. It does not run OCR and does not
support RAR, 7z, encrypted archives, or recursive nested archive expansion.
Archive paths are validated before any extracted chunk is indexed. A parser
failure transitions the resource to `failed` and returns
`NEXUM_ATTACHMENT_RESOURCE_PARSE_FAILED` when surfaced by a resource
operation.

### Search and read bounded resource content

Search and read require `status: "ready"`. They return only extracted chunks,
never the original binary or a server filesystem path. Search is lexical and
returns top-k chunks with `attachmentID`, internal `path`, source line/page
ranges, and a score:

```http
POST /api/experimental/nexum/session/{sessionID}/attachments/{attachmentID}/search
Content-Type: application/json

{ "query": "database.url", "limit": 8, "maxChars": 16384 }
```

Read accepts a path plus optional positive `startLine`, `endLine`, and
`maxChars` query parameters:

```bash
curl --get \
  'http://127.0.0.1:4097/api/experimental/nexum/session/{sessionID}/attachments/{attachmentID}/read' \
  --data-urlencode 'path=config/application.properties' \
  --data-urlencode 'startLine=1' \
  --data-urlencode 'endLine=80' \
  --data-urlencode 'maxChars=32768'
```

The Runtime also exposes the same bounded operations to the Coding Loop as
the controlled `attachment_search` and `attachment_read` tools. Their result
budgets are capped per call, so large-file analysis proceeds through explicit
search and line-range batches instead of placing the whole file in Prompt
context.

### Query or cancel a resource

`GET` returns the same safe metadata shape without source bytes. `DELETE`
returns the resource with `status: "cancelled"`; a ready or expired resource
cannot be cancelled. The status endpoint never returns a filesystem path,
Base64, or extracted content.

| HTTP status | `errorCode` | Meaning and caller action |
| --- | --- | --- |
| `400` | `NEXUM_ATTACHMENT_RESOURCE_INVALID` | Metadata, chunk index, or request body is invalid; correct the request |
| `404` | `NEXUM_SESSION_NOT_FOUND` / `NEXUM_ATTACHMENT_RESOURCE_NOT_FOUND` | The Session/resource is missing or belongs to another Session; do not retry with the same reference |
| `409` | `NEXUM_ATTACHMENT_RESOURCE_CONFLICT` / `NEXUM_ATTACHMENT_RESOURCE_NOT_READY` | Chunk bytes conflict or the resource is in a state that disallows the operation |
| `413` | `NEXUM_ATTACHMENT_RESOURCE_TOO_LARGE` | The configured resource/chunk limit was exceeded |
| `422` | `NEXUM_ATTACHMENT_RESOURCE_CHECKSUM_MISMATCH` | Retry the affected upload with the correct bytes/checksum |
| `422` | `NEXUM_ATTACHMENT_RESOURCE_PARSE_FAILED` | The parser rejected the file; keep the failed resource for diagnostics and upload a supported replacement |
| `500` | `NEXUM_INTERNAL_ERROR` | Runtime failure; retry with the returned `traceId` according to client backoff |

### Reference a ready resource from a Prompt

The existing inline `attachments` field remains compatible for images and
small callers. New callers may add resource references; the Server replaces
client metadata with the Session-owned status before admission:

```json
{
  "text": "查找数据库连接配置",
  "attachmentResources": [
    { "attachmentID": "att_01HXYZ" }
  ]
}
```

The Server accepts only resources in `ready` state. A foreign, missing, or
still parsing resource returns `404` or `409` before canonical history and
Coding Loop admission. Ordinary history stores only the filename, MIME, size,
status, and safe summary; it never stores the original bytes or complete
extracted body.
| `PATCH` | `/api/nexum/session/{sessionID}/skills/{skillID}` | Replace a private Skill source by `name` and `path` |
| `DELETE` | `/api/nexum/session/{sessionID}/skills/{skillID}` | Disable this Session's Skill binding |
| `GET` | `/api/experimental/nexum/session/{sessionID}/messages` | Read paginated canonical history |
| `POST` | `/api/experimental/nexum/session/{sessionID}/fork` | Create an independent Session from canonical history |
| `GET` | `/api/experimental/nexum/session/{sessionID}/subagents` | List caller-safe child summaries |
| `POST` | `/api/experimental/nexum/session/{sessionID}/subagents` | Spawn or fork a child Session and return an activation receipt |
| `GET` | `/api/experimental/nexum/session/{sessionID}/subagents/{childSessionID}` | Read one child summary/detail |
| `POST` | `/api/experimental/nexum/session/{sessionID}/subagents/{childSessionID}/prompt` | Send a follow-up Prompt to a continuable child |
| `POST` | `/api/experimental/nexum/session/{sessionID}/subagents/{childSessionID}/cancel` | Request child cancellation |
| `POST` | `/api/experimental/nexum/session/{sessionID}/subagents/{childSessionID}/close` | Release a terminal child runtime while retaining its history |

### Create

```http
POST /api/nexum/session
Content-Type: application/json

{ "directory": "/workspace/demo", "name": "My Agent", "mode": "plan", "goalMode": true, "sessionPrompt": "只输出结论，并使用简洁的项目符号。", "sessionSkills": [{ "name": "review", "path": "/workspace/skills/review" }, { "name": "global-review" }] }
```

`directory` is an absolute path on the Server host. The response contains the
stable `session.id`; use it for every later operation. `mode` is optional and
defaults to `build`. `sessionPrompt` is optional, is scoped to this Session,
and may contain up to 32,000 characters. It is injected after the global role
prompt for model calls and is not written to canonical message history.
`goalMode` is optional, must be a boolean, defaults to `false`, and is persisted
with the new Session. It is equivalent to creating the Session and then
enabling Goal mode before the first run.

For embedded Application callers, configure `defaultAgentMode` when creating
the Runtime. A `mode` supplied in this Protocol request overrides that Runtime
default; HTTP callers that omit both values still receive a Build Session.

### Session model bindings

The Session response includes `modelBindings` when model selection is enabled.
The `llm` binding is required; `multimodal` is optional and can be cleared with
`null`. Bindings are persisted, so listing or reopening the Session returns the
last successful selection. A running Session rejects changes; an active Run
keeps its frozen snapshots and uses the selection that existed at admission.

```http
PATCH /api/nexum/session/<SESSION_ID>/models
Content-Type: application/json

{ "llm": "llm-two", "multimodal": "vision-one" }
```

The body must contain at least one field. `llm` and a non-null `multimodal` are
model IDs from the corresponding public pool. Sending `{ "multimodal": null }`
removes only the optional multimodal binding. The operation is atomic and is
idempotent when the same bindings are submitted again; no idempotency key is
used. On success the response is the updated Session and the Session event
stream receives `session.model.changed` with `previous`, `current`, and
`changedRoles` safe snapshots. The response and event never contain credentials.

```json
{
  "data": {
    "id": "session_01",
    "status": "idle",
    "modelBindings": {
      "llm": { "modelID": "llm-two", "kind": "llm", "capabilities": ["text"], "configDigest": "sha256:..." },
      "multimodal": { "modelID": "vision-one", "kind": "multimodal", "capabilities": ["text", "vision"], "configDigest": "sha256:..." }
    }
  }
}
```

The legacy alias remains available for older clients:

```bash
curl --request PUT 'http://127.0.0.1:4097/api/nexum/session/<SESSION_ID>/model' \
  --header 'Content-Type: application/json' \
  --data '{"modelID":"llm-two"}'
```

It changes only `modelBindings.llm` and preserves any existing multimodal
binding. Both endpoints require the same authentication as the rest of the
Nexum API and return `x-trace-id`.

| HTTP status | `errorCode` | Meaning and caller action |
| --- | --- | --- |
| `200` | none | Binding update committed; render the returned Session as the new selection. |
| `400` | `NEXUM_INVALID_REQUEST` | Body is empty, an ID is malformed, or clearing the value would leave no LLM; keep the previous selection. |
| `404` | `NEXUM_SESSION_NOT_FOUND` | Session does not exist; refresh the Session list. |
| `409` | `NEXUM_SESSION_RUN_CONFLICT` | Session is running; keep the pending chip selection separate and retry after a terminal state. |
| `503` | `NEXUM_MODEL_SNAPSHOT_UNAVAILABLE` | Requested model is not currently available or model binding support is not configured; retain the previous selection. |

No cookies are used. Clients should load the provider catalog and Session
resource before rendering the two independent chips near the composer. The LLM
chip is always shown when the pool is available; the multimodal chip is shown
only when the pool is non-empty, and a successful change should be labelled as
effective on the next Run.

### Switch Agent mode

Plan mode is the read-and-plan phase. Core permits reads and writes under the
current workspace's `.nexum/plans/` directory, and rejects business-file writes,
Shell, MCP, and Skill-management calls before Permission evaluation. Build mode
keeps the normal tool and permission behavior. Mode is persisted with the
Session and cannot change while the Session status is `running`.

#### Method and URL

```http
PUT /api/nexum/session/{sessionID}/mode
Content-Type: application/json
Accept: application/json
```

| Parameter | Location | Type | Required | Values / constraints | Description |
| --- | --- | --- | --- | --- | --- |
| `{sessionID}` | path | string | yes | URL-encoded Session ID | Target Session |
| `mode` | JSON body | string | yes | `plan` or `build` | Target Agent mode |

Request headers: `Content-Type: application/json` is required for a JSON body;
`Accept` is optional. Request cookies are not applicable. No idempotency key is
used; setting the already active mode is idempotent.

```bash
curl --request PUT 'http://127.0.0.1:4097/api/nexum/session/<SESSION_ID>/mode' \
  --header 'Content-Type: application/json' \
  --header 'Accept: application/json' \
  --data '{"mode":"plan"}'
```

Successful response (`200 OK`):

```json
{
  "data": {
    "id": "session_01",
    "name": "My Agent",
    "directory": "/workspace/demo",
    "status": "idle",
    "mode": "plan",
    "createdAt": "2026-11-27T08:00:00.000Z",
    "updatedAt": "2026-11-27T08:01:00.000Z"
  },
  "meta": {
    "protocolVersion": "nexum.runtime.v1",
    "traceId": "trace_mode_001"
  }
}
```

The response headers include `Content-Type: application/json` and
`x-trace-id`; response cookies are not applicable. The `mode` field is returned
by create, list, update, and state responses as well.

| HTTP status | `errorCode` | Meaning and caller action |
| --- | --- | --- |
| `400` | `NEXUM_INVALID_REQUEST` | Body is missing or `mode` is not `plan`/`build`; correct the request. |
| `404` | `NEXUM_SESSION_NOT_FOUND` | Session does not exist; refresh the Session list. |
| `409` | `NEXUM_SESSION_RUN_CONFLICT` | Session is running; wait for a terminal state or cancel it before switching. |
| `500` | `NEXUM_SESSION_MODE_UPDATE_FAILED` | Server-side update failure; retain the current UI mode and report the `traceId`. |

Example error (`409 Conflict`):

```json
{
  "errorCode": "NEXUM_SESSION_RUN_CONFLICT",
  "message": "Session 当前正在运行，不能切换 Agent 模式",
  "traceId": "trace_mode_002",
  "meta": { "protocolVersion": "nexum.runtime.v1", "traceId": "trace_mode_002" }
}
```

### Switch Goal mode

Goal mode is a per-Session autonomous execution setting. When enabled, every
Permission decision and structured Question is handled automatically: `ask`,
explicit `deny`, and `requiresExplicitConsent` Permission requests are allowed,
and Questions choose the recommended option (or the first option when none is
recommended). Existing pending Permission/Question requests are settled when
the mode is enabled. This does not bypass operating-system, Host, or Sandbox
hard boundaries. The setting is persisted with the Session, inherited by new
child Sessions, and defaults to `false` for new Sessions.

Goal mode does not treat the Agent's “完成” text as business acceptance. When a
persisted Goal has success criteria, the configured verifier must pass before
the Goal enters `completed`; an incomplete recoverable verification continues
the run, while a failed unrecoverable verification enters `blocked`/`failed`.
Without explicit criteria, Runtime may record an inferred provisional checklist,
but it does not claim externally verified business completion without a verifier.

#### Method and URL

```http
PUT /api/nexum/session/{sessionID}/goal-mode
Content-Type: application/json
Accept: application/json

{ "enabled": true }
```

| Parameter | Location | Type | Required | Values / constraints | Description |
| --- | --- | --- | --- | --- | --- |
| `{sessionID}` | path | string | yes | URL-encoded Session ID | Target Session |
| `enabled` | JSON body | boolean | yes | `true` or `false` | Whether to enable Goal mode |

Request headers: `Content-Type: application/json` is required for a JSON body;
`Accept` is optional. Request cookies are not applicable. No idempotency key is
used; setting the already active value is idempotent.

```bash
curl --request PUT 'http://127.0.0.1:4097/api/nexum/session/<SESSION_ID>/goal-mode' \
  --header 'Content-Type: application/json' \
  --header 'Accept: application/json' \
  --data '{"enabled":true}'
```

Successful response (`200 OK`) returns the updated Session, including its
`goalMode` boolean:

```json
{
  "data": {
    "id": "session_01",
    "name": "My Agent",
    "directory": "/workspace/demo",
    "status": "idle",
    "mode": "build",
    "goalMode": true,
    "createdAt": "2026-11-27T08:00:00.000Z",
    "updatedAt": "2026-11-27T08:02:00.000Z"
  },
  "meta": {
    "protocolVersion": "nexum.runtime.v1",
    "traceId": "trace_goal_mode_001"
  }
}
```

The response headers include `Content-Type: application/json` and `x-trace-id`;
response cookies are not applicable. The `goalMode` field is returned by
create, list, update, and state responses as well.

| HTTP status | `errorCode` | Meaning and caller action |
| --- | --- | --- |
| `400` | `NEXUM_INVALID_REQUEST` | Body is missing or `enabled` is not boolean; correct the request. |
| `404` | `NEXUM_SESSION_NOT_FOUND` | Session does not exist; refresh the Session list. |
| `405` | `NEXUM_METHOD_NOT_ALLOWED` | Use `PUT` to update Goal mode. |
| `500` | `NEXUM_SESSION_GOAL_MODE_UPDATE_FAILED` | Server-side update failure; retain the current UI value and report the `traceId`. |

### Goal objects

`goalMode` is only a Session permission policy. A Goal object is a separate
persisted long-running task with its own `goalID`, objective, success criteria,
progress, execution identity, lifecycle, and verification evidence. Creating or
changing a Goal never changes `goalMode`.

The experimental endpoints are:

| Method | Path | Meaning |
| --- | --- | --- |
| `GET` | `/api/experimental/nexum/session/{sessionID}/goals` | List persisted Goals |
| `POST` | `/api/experimental/nexum/session/{sessionID}/goals` | Create one non-terminal Goal for the Session |
| `GET` | `/api/experimental/nexum/session/{sessionID}/goals/{goalID}` | Read one Goal |
| `PATCH` | `/api/experimental/nexum/session/{sessionID}/goals/{goalID}` | Update progress |
| `POST` | `/api/experimental/nexum/session/{sessionID}/goals/{goalID}/pause` | Pause an active/created/blocked Goal; accepts `Idempotency-Key` |
| `POST` | `/api/experimental/nexum/session/{sessionID}/goals/{goalID}/resume` | Resume and associate an execution identity; accepts `Idempotency-Key` |
| `POST` | `/api/experimental/nexum/session/{sessionID}/goals/{goalID}/replace` | Replace a non-active Goal objective and criteria; accepts `Idempotency-Key` |
| `POST` | `/api/experimental/nexum/session/{sessionID}/goals/{goalID}/verify` | Record `passed`, caller-safe `summary`, and optional `evidence` |
| `POST` | `/api/experimental/nexum/session/{sessionID}/goals/{goalID}/cancel` | Cancel a non-terminal Goal; accepts `Idempotency-Key` and repeated cancel is idempotent |

Goal status is one of `created`, `active`, `paused`, `blocked`, `completed`,
`failed`, or `cancelled`. Model text alone cannot complete a Goal: callers must
submit verification, and a failed verification leaves the Goal `blocked` with a
safe verification summary. Session state includes `data.goals` so ChatSurface
can restore the same Goal identity, progress, start time, and execution linkage
after reconnect or process recovery.

#### GoalRun and Supervisor contract

Goal mode also maintains an internal durable GoalRun in the execution journal;
it is not a second public HTTP resource. Its source boundaries are explicit:

| Field | Runtime source | Event/fact |
| --- | --- | --- |
| `objective` | Exact admitted `prompt.text` | `goal.started` |
| `criteria[]` | Explicit Goal `successCriteria` and orchestration task/delegation acceptance criteria | `goal.criteria.frozen` |
| `progress` | Derived from verifier observations, orchestration state, and Session activity | `state`, `goals`, and runtime events |
| `evidence[]` | Structured evidence returned by the configured verifier; model text is never evidence | `goal.evidence.recorded` |
| `lastDecision` / `noProgressCount` | Deterministic Supervisor result and stable observation fingerprint | `goal.decision` |

The Supervisor returns `continue`, `recover`, `completed`, `blocked`,
`cancelled`, or `needs_attention`. Only `completed` after passed verification,
non-empty evidence, and all frozen criteria passing may emit
`session.completed`. A recoverable incomplete result emits
`session.recovery.pending` with `recovery: "goal_supervisor"` and resumes the
same Session/GoalRun automatically. Clients must not offer a manual Continue
for this Goal-mode recovery. `needs_attention`, cancellation, and unrecoverable
failure stop automatic continuation and remain caller-visible.

### List, switch, and restore

Call `GET /api/nexum/session` for the sidebar. This list contains only
top-level Sessions; child Sessions created through the subagent APIs are
classified from the persisted parent-child relation and are not duplicated in
the sidebar. When a user selects an item,
call `state` and `messages` for that ID, then subscribe to `events` using
`state.lastSequence` as `afterSequence`. Chat Surface performs this sequence
automatically when its `sessionID` changes. A Session snapshot includes the
optional `sessionPrompt` only when a non-blank Session-level prompt is set;
blank values are treated as unset.

### Rename and delete

```http
PUT /api/nexum/session/{sessionID}
Content-Type: application/json

{ "name": "Renamed Agent" }
```

```http
DELETE /api/nexum/session/{sessionID}
```

Deletion removes the Session, messages, interactions, and events while keeping
the working directory and model configuration. Treat it as a destructive user
action and refresh the Session list after success.

## Run control

| Method | Path | Body | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/nexum/session/{sessionID}/prompt` | `{ "text": "...", "skills": [...], "attachments": [...] }` | Admit and run user input with Skills and ordered mixed attachments |
| `GET` | `/api/nexum/session/{sessionID}/prompts` | — | List queued and completed Prompt lifecycle records |
| `POST` | `/api/nexum/session/{sessionID}/steer` | `{ "text": "...", "promptID": "...", "idempotencyKey": "..." }` | Enqueue or safely steer a Prompt at a delivery boundary; duplicate keys replay the original record |
| `POST` | `/api/nexum/session/{sessionID}/prompt/{promptID}/cancel` | `Idempotency-Key` or `{ "idempotencyKey": "..." }` | Cancel a queued Prompt before delivery; duplicate keys replay the original record |
| `POST` | `/api/nexum/session/{sessionID}/cancel` | empty | Cancel the active run |
| `POST` | `/api/experimental/nexum/session/{sessionID}/continue` | `{}` | Continue from a recoverable User/Tool boundary |
| `GET` | `/api/nexum/session/{sessionID}/events` | `afterSequence` query | Subscribe to SSE |

`prompt` returns an accepted result before the run finishes. Use SSE and a
terminal event to determine completion; do not treat the HTTP response as the
final answer.

## Interaction replies and transport recovery

`GET /api/experimental/nexum/session/{sessionID}/interactions` returns pending
or recovery-required Permission/Question requests with stable `requestID`
values. Reply with `POST /api/nexum/session/{sessionID}/permission/{requestID}/reply`
or `POST /api/nexum/session/{sessionID}/question/{requestID}/reply`. Both reply
routes accept an optional `Idempotency-Key` header or `idempotencyKey` JSON
field; repeating the same reply replays the original result, while changing the
reply for the same key returns `NEXUM_IDEMPOTENCY_CONFLICT`.

`GET /api/experimental/nexum/session/{sessionID}/events` supports bounded
replay with `afterSequence` and `limit`. A `410 NEXUM_EVENT_CURSOR_EXPIRED`
response includes `data.cursor` and authoritative `data.snapshot.state` and
`data.snapshot.messages` links. Rebuild state from those links and reconnect
with the returned cursor; do not resubmit the Prompt or mark the Session failed.

## Experimental subagents

Subagents are parent-scoped child Sessions. The start body is JSON with a
non-empty `name` and `text`; `kind` is `spawn` (default) or `fork`, `mode` is
`continuable` (default) or `one_shot`, and `label`/`idempotencyKey` are
optional. The response is immediate and contains `parentSessionID`,
`childSessionID`, `name`, `mode`, `status: "started"`, `executionID`, and an
`idempotent` flag. The child continues asynchronously on its own Session.

`prompt` accepts `{ "text": "...", "idempotencyKey": "..." }` and only works
for a continuable child. `cancel` is idempotent for an already terminal child.
`close` is parent-scoped and only accepts a terminal child. It is idempotent,
releases the child runtime, and does not delete the child Session, result, or
child event history. One-shot children are closed automatically after their
result is settled; clients may still call this endpoint safely after that.
Use the list/detail routes after reconnect or refresh; they expose status,
depth, task preview, safe timestamps, elapsed time, failure code, and recovery
attempt count, watchdog activity state, and close timestamp, but never
filesystem paths, credentials, request hashes, or raw exceptions.

The parent Session's SSE stream carries `subagent.started`, then one terminal
`subagent.completed`, `subagent.failed`, `subagent.cancelled`, or
`subagent.inactive` event. During execution it may additionally carry
`subagent.heartbeat`, `subagent.progress`, and `subagent.fallback.started`.
Closing emits `subagent.close.requested` followed by `subagent.closed`. Each
event keeps the parent `sessionID` and includes
safe `parentSessionID`/`childSessionID` correlation plus `eventID`, `sequence`,
`runID`, `executionID`, `executionEpoch`, and optional `traceId`. Progress
events expose `activityState` (`active`, `waiting_permission`,
`waiting_response`, `fallback`, or `closed`), `attempt`, `missedAttempts`, and
`lastEventAt`. Clients must deduplicate by
`eventID`, reject older `sequence` values, and reconnect using the parent
cursor. Child transcript events are available only on the child Session's own
SSE stream.

### Child workspace isolation

Each child catalog item may include a `workspace` object. The object is a
caller-safe workspace identity, not a permission grant:

```json
{
  "workspace": {
    "workspaceID": "workspace:session_child",
    "path": "/workspace/.nexum/subagents/session_child",
    "reference": "directory",
    "baselineRevision": "abc123",
    "cleanupStatus": "active"
  }
}
```

`workspaceID` is stable for the child and differs between parallel children.
`path` and `reference` describe the Server-side execution boundary; clients
must not treat them as a path on the client machine or bypass the Permission
Broker. `baselineRevision` records the workspace baseline when one is
available. `cleanupStatus` is `active`, `cleaned`, or `failed`; a failed
cleanup may include the caller-safe `cleanupFailureCode`, while successful
cleanup includes `cleanedAt`.

Workspace creation happens before child activation. If it fails, the Server
returns `NEXUM_SUBAGENT_FAILED` and does not leave an active child catalog
entry. Cleanup is persisted with the child entry, is idempotent across
retries/restarts, and is repeated only while the workspace is not already
`cleaned`.

### Close a terminal child

#### Request

```http
POST /api/experimental/nexum/session/{sessionID}/subagents/{childSessionID}/close
Accept: application/json
```

Path parameters are both required strings: `{sessionID}` is the parent Session
and `{childSessionID}` must belong to that parent. The request body, cookies,
authentication header, and idempotency key are not applicable. Loopback access
may be anonymous; non-loopback access follows the Server Bearer-token policy.

#### Success response

```json
{
  "data": {
    "parentSessionID": "session_parent",
    "childSessionID": "session_child",
    "status": "closed",
    "closedAt": "2026-12-07T10:00:00.000Z",
    "idempotent": false
  },
  "meta": { "traceId": "trace_subagent_close" }
}
```

`idempotent` is `true` when the child was already closed. The response has
`Content-Type: application/json` and does not set cookies.

#### Errors

| HTTP status | Error code | Trigger and caller action |
| --- | --- | --- |
| `404` | `NEXUM_SESSION_NOT_FOUND` | Parent Session does not exist; stop or create the parent first |
| `404` | `NEXUM_SUBAGENT_PARENT_MISMATCH` | Child is absent or belongs to another parent; do not retry with that parent |
| `409` | `NEXUM_SUBAGENT_INVALID_TRANSITION` | Child is still starting/running; wait for a terminal event |
| `503` | `NEXUM_SUBAGENT_NOT_CONFIGURED` | Runtime close capability is unavailable; retry only after configuration is fixed |
| `500` | `NEXUM_SUBAGENT_FAILED` | Unexpected server-side failure; use `traceId` for diagnosis |

Errors use the normal Nexum JSON envelope, for example:

```json
{
  "errorCode": "NEXUM_SUBAGENT_INVALID_TRANSITION",
  "message": "子代理尚未进入终态，不能关闭",
  "meta": { "traceId": "trace_subagent_close" }
}
```

#### Complete example

```bash
curl --request POST \
  'http://127.0.0.1:4097/api/experimental/nexum/session/session_parent/subagents/session_child/close' \
  --header 'Accept: application/json' \
  --header 'Authorization: Bearer <ACCESS_TOKEN>'
```

Common control errors are `NEXUM_SUBAGENT_NOT_FOUND`,
`NEXUM_SUBAGENT_PARENT_MISMATCH`, `NEXUM_SUBAGENT_BUSY`,
`NEXUM_SUBAGENT_NOT_CONTINUABLE`, and `NEXUM_SUBAGENT_RECOVERY_EXHAUSTED`.
Watchdog and close errors are `NEXUM_SUBAGENT_NO_RESPONSE` and
`NEXUM_SUBAGENT_INVALID_TRANSITION`.
They are stable caller-facing codes; internal stack traces and storage details
are not returned.

### Prompt request contract

`Content-Type: application/json` is required. `text` is a non-empty string.
`skills` is optional; when present it must be an array of structured references.
Each reference may include `namespace`, whose value is `global` or `session`.
When provided, the Runtime resolves the Skill only from that namespace; omitting
it preserves the legacy current-Session-first resolution for older clients.
`attachments` is optional and accepts an ordered array of at most
`data.maxAttachments` objects from the attachment limits endpoint (10 by
default).
Each object requires a safe non-empty `name` of at most 255 characters without
`/` or `\\`, a syntactically valid non-empty MIME type, and canonical Base64 in
`base64`. Any valid MIME type is accepted at this boundary; there is no
extension or MIME allowlist. The total decoded raw attachment size is limited
 to `data.maxBatchBytes` from the attachment limits endpoint (256 MiB by
 default), and the multimodal prompt JSON body is limited to 32 MiB. The
Server normalizes MIME values to lowercase before forwarding or summarizing
attachments. The current model path supports image attachments; a generic file
may pass boundary validation but is rejected during admission with HTTP `422`
and `NEXUM_MULTIMODAL_UNSUPPORTED`.
ChatSurface parses Markdown,
plain text, PDF, and DOCX files in the browser and sends extracted text through
`text`; PDF embedded images are intentionally not processed in this flow.
The server validates that each `mention.start`/`mention.end` range is a valid
UTF-16 range in `text` and that `text.slice(start, end) === mention.text`.
The server never scans ordinary text for `@skill`, so an omitted or empty
`skills` list means no Skill activation.

Request headers: `Content-Type: application/json` is required, `Accept:
application/json` is optional, and `Authorization: Bearer <ACCESS_TOKEN>` is
required for non-loopback deployments. Request cookies are not applicable. The
request body fields are:

| Field | Type | Required | Constraint | Meaning |
| --- | --- | --- | --- | --- |
| `text` | string | yes | Non-empty after trimming | Current user task |
| `skills` | array<object> | no | Structured references whose ranges match `text` | Prompt-scoped Skills |
| `attachments` | array<object> | no | 0-`data.maxAttachments` items; decoded Base64 total at most `data.maxBatchBytes` | Ordered attachment batch |
| `attachments[].name` | string | yes when item exists | 1-255 characters; no `/` or `\\` | Safe original filename |
| `attachments[].mime` | string | yes when item exists | Valid `type/subtype`; no allowlist; normalized to lowercase | Attachment MIME type |
| `attachments[].base64` | string | yes when item exists | Canonical non-empty Base64 | Raw attachment content |

Unknown top-level attachment fields are rejected. Validation occurs before
Coding Loop admission and before the user message can be persisted.

```http
POST /api/nexum/session/{sessionID}/prompt
Content-Type: application/json

{
  "text": "请执行 @dix-coding-workflow",
  "skills": [{
    "id": "dix-coding-workflow",
    "name": "DIX Coding Workflow",
    "namespace": "global",
    "mention": { "start": 4, "end": 24, "text": "@dix-coding-workflow" }
  }],
  "attachments": [{
    "name": "architecture.png",
    "mime": "image/png",
    "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB"
  }, {
    "name": "diagram.webp",
    "mime": "image/webp",
    "base64": "AQIDBA=="
  }]
}
```

On success, the response is `200` and confirms durable admission. When the
runtime has an execution store, `data.executionID` and `data.task` identify the
accepted task; the response body does not contain the final model answer:

```json
{
  "data": {
    "status": "accepted",
    "promptID": "prompt_01",
    "executionID": "exec_01",
    "task": {
      "executionID": "exec_01",
      "status": "running",
      "taskStartedAt": "2026-12-10T09:00:00.000Z"
    }
  }
}
```

Invalid Skill metadata returns `400` with `NEXUM_INVALID_REQUEST`. The
`taskStartedAt` value is the server admission timestamp, after the request has
passed Session admission and immediately before the first execution claim.

The prompt response is `200 OK`, has `Content-Type: application/json`, and does
not set cookies. Example:

```json
{
  "data": { "status": "accepted", "promptID": "prompt_01", "executionID": "exec_01" },
  "meta": { "protocolVersion": "nexum.runtime.v1", "traceId": "trace_prompt_001" }
}
```

Every accepted Prompt also includes a stable `data.promptID`, including direct
admission and idempotent replay. The same ID is forwarded into runtime events
and is safe for client deduplication. The first lifecycle event is
`prompt.submitted`; queued admission then emits `prompt.queued`, while direct
admission reports `status: "delivering"`. Later queue transitions use
`prompt.steered`, `prompt.cancelled`, `prompt.delivered`, `prompt.completed`, or
`prompt.failed`. Lifecycle event data always contains `promptID`,
`executionID`, and the current queue status.

When a Session is busy, `POST /steer` accepts a new Prompt or targets an
existing queued `promptID`; it preserves queue order until a safe delivery
boundary. `POST /prompt/{promptID}/cancel` is idempotent for an already
cancelled item and returns the public Prompt record. Invalid IDs return
`NEXUM_PROMPT_NOT_FOUND`; a busy or unavailable queue returns a caller-safe
`NEXUM_SESSION_RUN_CONFLICT` or `NEXUM_RUNTIME_NOT_CONFIGURED` response.

Attachment validation failures are rejected before Coding Loop admission or
message persistence and return `400 Bad Request`:

```json
{
  "errorCode": "NEXUM_INVALID_REQUEST",
  "message": "attachments 最多支持 10 个附件",
  "traceId": "trace_prompt_002"
}
```

The same `NEXUM_INVALID_REQUEST` code covers an empty/path-shaped filename, an
invalid MIME or Base64 value, more than `data.maxAttachments` attachments, and
a decoded total larger than `data.maxBatchBytes`. The message is caller-safe
Chinese text; clients should branch on `errorCode` and correct the corresponding
input.

#### Complete Prompt example

```bash
curl --request POST \
  'http://127.0.0.1:4097/api/nexum/session/session_01/prompt' \
  --header 'Content-Type: application/json' \
  --header 'Accept: application/json' \
  --header 'Authorization: Bearer <ACCESS_TOKEN>' \
  --data '{
    "text": "请按顺序总结这些附件",
    "attachments": [
      {"name":"architecture.png","mime":"image/png","base64":"AQID"},
      {"name":"diagram.webp","mime":"image/webp","base64":"AQIDBA=="}
    ]
  }'
```

## Permission and Question

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/nexum/session/{sessionID}/permission` | List pending Permission requests |
| `POST` | `/api/nexum/session/{sessionID}/permission/{requestID}/reply` | Reply with `allow_once`, `allow_always`, or `deny` |
| `GET` | `/api/nexum/session/{sessionID}/question` | List pending Questions |
| `POST` | `/api/nexum/session/{sessionID}/question/{requestID}/reply` | Submit the ordered answer array |
| `POST` | `/api/nexum/session/{sessionID}/question/{requestID}/cancel` | Cancel a pending Question |

Every reply must include the current Session and request IDs. A stale or
cross-Session request is not safe to retry; refresh state and remove the old UI
card.

## Events and SSE

```http
GET /api/nexum/session/{sessionID}/events?afterSequence=42
Accept: text/event-stream
```

Each frame carries a JSON `NexumEvent` with `eventID`, `runID`, `sessionID`,
`sequence`, `type`, `occurredAt`, and type-specific `data`. Deduplicate by
`eventID`, keep events scoped to one Session, and reconnect from the last
processed sequence. Common event types include `assistant.text`,
`tool.request`, `tool.result`, `permission.requested`, `question.request`,
`context.compaction.*`, `session.name.updated`, and
`session.completed/failed/cancelled`. The name event carries `{ name,
updatedAt }` and is emitted after the first accepted Prompt when the Session
still has its default name; manual names and later Prompts are preserved.

## Durable execution journal

```http
GET /api/experimental/nexum/session/{sessionID}/executions/{executionID}/journal
Accept: application/json
```

The response is a caller-safe replay projection. Entries are ordered by their
per-execution `sequence` and contain `journalID`, `sessionID`, `executionID`,
`type`, `occurredAt`, and optional redacted `data`:

```json
{
  "data": {
    "sessionID": "session_01",
    "executionID": "exec_01",
    "entries": [
      { "journalID": "journal_01", "sequence": 1, "type": "execution.claimed", "occurredAt": "2026-12-10T09:00:00.000Z" },
      { "journalID": "journal_02", "sequence": 2, "type": "execution.permission.resolved", "occurredAt": "2026-12-10T09:00:01.000Z", "data": { "toolCallID": "call_01", "outcome": "allow" } },
      { "journalID": "journal_03", "sequence": 3, "type": "execution.tool.completed", "occurredAt": "2026-12-10T09:00:02.000Z", "data": { "toolCallID": "call_01", "ok": true } }
    ]
  }
}
```

Supported fact types include admission/start/step facts, permission and tool
outcomes, `execution.compaction.started/completed/failed`, and terminal
settlement facts. Tool output, credentials, raw permission resources, and other
sensitive values are never written to the journal. A missing Session returns
`404 NEXUM_SESSION_NOT_FOUND`; an unavailable journal is treated as an empty
replay projection so clients can fall back to the execution snapshot.

## Skills and MCP

Skills are managed under `/api/nexum/skills`: list, detail, register, refresh,
validate, activate, unregister, and remove a built-in controlled copy. MCP lifecycle endpoints are under
`/api/experimental/nexum/mcp`: list/register, connect, disconnect, delete, and
read tools/resources/prompts. OAuth uses an attempt ID with authorize, status,
complete, and cancel operations.

Global Skill management and Session Skill management are separate. Global
registration stores and validates a source in the Runtime-managed registry;
Session registration copies the source into the private controlled directory
`<skillRoot>/.nexum/sessions/<sessionID>/skills/<skillID>` before writing metadata. The
original source path is never used for later activation:

```http
GET /api/nexum/session/{sessionID}/skills
POST /api/nexum/session/{sessionID}/skills
GET /api/nexum/session/{sessionID}/skills/{skillID}
POST /api/nexum/session/{sessionID}/skills/refresh
PUT /api/nexum/session/{sessionID}/skills/{skillID}
PATCH /api/nexum/session/{sessionID}/skills/{skillID}
DELETE /api/nexum/session/{sessionID}/skills/{skillID}
```

The create body and `POST` body accept `{ "name": "..." }` to copy the
current Global source, or `{ "name": "...", "path": "/absolute/or/host-resolved/path" }`
to scan and copy the supplied local source. The same `POST` endpoint also accepts
an array of these objects, with at most 64 items. A batch is all-or-nothing:
same-digest existing entries are idempotent, duplicate names are rejected, and a
later failure removes only the copies created by that batch. Both forms are
persisted under the controlled Session directory. `PATCH` replaces the private
copy atomically and keeps the binding. `PUT` remains the compatibility operation
for enabling a Global Skill without copying a private source.

The same lifecycle is exposed to the model through the `skill_registry` Runtime
Tool. Its `operation` values include `list`, `detail`, `register`, `register_many`,
`add`, `add_many`, `update`, `refresh`, `validate`, `unregister`, `remove`, and `delete`; mutation
inputs use `name` and `path` with the same scope and idempotence rules as REST.
`register_many` and `add_many` take a `skills` array with at most 64 items and
return results in input order.
For Runtime Tool calls, `path` must be an absolute local directory visible to the
Server and must contain `SKILL.md`; relative paths, URLs, and direct `SKILL.md`
file paths are rejected. Mutation operations must explicitly provide
`scope: "global"` or `scope: "session"`; omitting scope is rejected to prevent
an intended Session Skill from being written to the Global registry.

The response contains `skillID`, digest, `enabled`/`unavailable` status, update
time, and an optional safe Skill summary; it never contains Skill source text,
absolute paths, or credentials. The binding is restored and reconciled before
later model requests. Explicit `@skill` references remain prompt-scoped, and a
private Session Skill wins over a same-ID Global Skill.

### Capability manifests and trust

Skill, Plugin, and MCP registrations can expose a common capability manifest at
the experimental endpoints below. A manifest is caller-visible metadata only;
its `trust` never replaces the Permission Broker.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/experimental/nexum/capabilities/manifests` | List safe manifests |
| `POST` | `/api/experimental/nexum/capabilities/manifests` | Register a complete manifest |
| `GET` | `/api/experimental/nexum/session/{sessionID}/capabilities` | List Session digest pins |
| `POST` | `/api/experimental/nexum/session/{sessionID}/capabilities/{capabilityID}` | Pin a manifest digest for review/activation |

Required manifest fields are `capabilityID`, `kind`, `name`, `version`,
`source`, `digest`, `capabilities`, and `declaredPermissions`. Empty fields or
non-string array entries return `400 NEXUM_INVALID_REQUEST`; credentials,
secrets, and internal paths are not returned. Trust is one of `builtin`,
`verified`, `local`, `unknown`, or `blocked`. Unknown, blocked, unavailable, or
digest-changed capabilities cannot become active silently.

Session state also includes `data.capabilityPins`. If a pinned digest differs
from the current manifest, the pin becomes `review_required`; if the manifest is
missing, it becomes `unavailable`. Pin attempts publish a safe
`capability.activation` event with the capability ID, digest, outcome, and
stable reason. Tool execution still goes through the normal Permission Broker.

## Errors and authentication

Use the stable `errorCode` and optional `traceId` in the JSON envelope. Keep
Session/request IDs in the error context when showing a recoverable UI error.
Non-loopback deployments must configure authentication; health endpoints and
credential storage follow the Server deployment policy.

For the Chinese translation, use the [中文 API document](nexum.zh-CN.md). For
TypeScript calls, use the [Client module](../docs/modules/nexum-client.md).

## Protocol conventions

### Authentication boundary

Loopback development can run without a token. A non-loopback Server must
configure authentication and a safe Host policy. The browser may receive a
credential reference or an authenticated session, but the Server must never
return the model credential, OAuth token, cookie, or secret in a response,
event, history item, or error detail.

### JSON envelope

Successful JSON responses use the versioned envelope:

```json
{
  "data": {},
  "meta": {
    "protocolVersion": "nexum.runtime.v1"
  }
}
```

Errors keep a stable `errorCode`, human-readable `message`, and optional
`traceId`. Clients should branch on `errorCode`, not on English message text.

## Route coverage

| Area | Stable routes | Experimental routes |
| --- | --- | --- |
| Health and discovery | `/health/live`, `/health/ready`, `/api/nexum/capabilities` | — |
| Model and role | `/api/nexum/model`, `/api/nexum/model/probe`, `/api/nexum/role-prompt` | `/api/experimental/nexum/models...` |
| Session | `/api/nexum/session`, `/api/nexum/session/{sessionID}`, `/api/nexum/session/{sessionID}/mode`, `/api/nexum/session/{sessionID}/skills...` | `messages`, `continue`, `fork` |
| Run and events | `prompt`, `cancel`, `events` | — |
| Prompt queue and Goals | `prompts`, `steer`, `prompt/{promptID}/cancel` | `goals...`, `interactions`, event replay |
| Permission and Question | pending/list/reply/cancel routes | — |
| Skills | global list/detail/register/refresh/validate/activate/unregister/remove-source; Session list/enable/disable | — |
| MCP | — | `/api/experimental/nexum/mcp/...` |

Experimental routes may change without compatibility guarantees. Use the
generated Client namespace shown in the module documentation rather than
hard-coding a different path.

### Complete endpoint index

The following index keeps the public route list in one place. `{sessionID}`,
`{requestID}`, `{ruleID}`, `{id}`, and `{attemptID}` are URL path parameters and
must be encoded as path segments.

| Method | Path |
| --- | --- |
| `GET` | `/health/live` |
| `GET` | `/health/ready` |
| `GET` | `/api/nexum/capabilities` |
| `GET`, `PUT` | `/api/nexum/model` |
| `POST` | `/api/nexum/model/probe` |
| `GET`, `PUT` | `/api/experimental/nexum/models` |
| `PUT` | `/api/experimental/nexum/models/{id}/default` |
| `GET`, `PUT`, `DELETE` | `/api/nexum/role-prompt` |
| `GET`, `POST` | `/api/nexum/session` |
| `PUT`, `DELETE` | `/api/nexum/session/{sessionID}` |
| `PUT` | `/api/nexum/session/{sessionID}/mode` |
| `GET` | `/api/nexum/session/{sessionID}/state` |
| `GET` | `/api/nexum/session/{sessionID}/skills` |
| `POST` | `/api/nexum/session/{sessionID}/skills` |
| `GET` | `/api/nexum/session/{sessionID}/skills/{skillID}` |
| `POST` | `/api/nexum/session/{sessionID}/skills/refresh` |
| `PUT` | `/api/nexum/session/{sessionID}/skills/{skillID}` |
| `PATCH` | `/api/nexum/session/{sessionID}/skills/{skillID}` |
| `DELETE` | `/api/nexum/session/{sessionID}/skills/{skillID}` |
| `POST` | `/api/nexum/session/{sessionID}/prompt` |
| `GET` | `/api/nexum/session/{sessionID}/prompts` |
| `POST` | `/api/nexum/session/{sessionID}/steer` |
| `POST` | `/api/nexum/session/{sessionID}/prompt/{promptID}/cancel` |
| `POST` | `/api/nexum/session/{sessionID}/cancel` |
| `GET` | `/api/nexum/session/{sessionID}/events` |
| `GET` | `/api/experimental/nexum/session/{sessionID}/events` |
| `GET` | `/api/nexum/session/{sessionID}/permission` |
| `POST` | `/api/nexum/session/{sessionID}/permission/{requestID}/reply` |
| `GET` | `/api/nexum/session/{sessionID}/question` |
| `POST` | `/api/nexum/session/{sessionID}/question/{requestID}/reply` |
| `POST` | `/api/nexum/session/{sessionID}/question/{requestID}/cancel` |
| `GET` | `/api/experimental/nexum/session/{sessionID}/interactions` |
| `GET`, `POST` | `/api/experimental/nexum/session/{sessionID}/goals` |
| `GET` | `/api/experimental/nexum/session/{sessionID}/goals/{goalID}` |
| `PATCH` | `/api/experimental/nexum/session/{sessionID}/goals/{goalID}` |
| `POST` | `/api/experimental/nexum/session/{sessionID}/goals/{goalID}/pause` |
| `POST` | `/api/experimental/nexum/session/{sessionID}/goals/{goalID}/resume` |
| `POST` | `/api/experimental/nexum/session/{sessionID}/goals/{goalID}/replace` |
| `POST` | `/api/experimental/nexum/session/{sessionID}/goals/{goalID}/verify` |
| `POST` | `/api/experimental/nexum/session/{sessionID}/goals/{goalID}/cancel` |
| `GET` | `/api/nexum/permission/policy` |
| `POST` | `/api/nexum/permission/policy` |
| `PUT` | `/api/nexum/permission/policy/{ruleID}` |
| `DELETE` | `/api/nexum/permission/policy/{ruleID}` |
| `GET` | `/api/nexum/skills` |
| `GET` | `/api/nexum/skills/{id}` |
| `PUT` | `/api/nexum/skills/{id}` |
| `POST` | `/api/nexum/skills/register` |
| `POST` | `/api/nexum/skills/refresh` |
| `POST` | `/api/nexum/skills/validate` |
| `POST` | `/api/nexum/skills/{id}/activate` |
| `DELETE` | `/api/nexum/skills/{id}` |
| `DELETE` | `/api/nexum/skills/{id}/source` |
| `GET` | `/api/experimental/nexum/session/{sessionID}/messages` |
| `GET` | `/api/experimental/nexum/session/{sessionID}/messages/{messageIndex}/attachments` |
| `GET` | `/api/experimental/nexum/session/{sessionID}/messages/{messageIndex}/attachments/{attachmentIndex}` |
| `POST` | `/api/experimental/nexum/session/{sessionID}/continue` |
| `POST` | `/api/experimental/nexum/session/{sessionID}/fork` |
| `GET` | `/api/experimental/nexum/mcp` |
| `POST` | `/api/experimental/nexum/mcp` |
| `POST` | `/api/experimental/nexum/mcp/{id}/connect` |
| `POST` | `/api/experimental/nexum/mcp/{id}/disconnect` |
| `DELETE` | `/api/experimental/nexum/mcp/{id}` |
| `GET` | `/api/experimental/nexum/mcp/{id}/tools` |
| `GET` | `/api/experimental/nexum/mcp/{id}/resources` |
| `GET` | `/api/experimental/nexum/mcp/{id}/prompts` |
| `GET` | `/api/experimental/nexum/capabilities/manifests` |
| `POST` | `/api/experimental/nexum/capabilities/manifests` |
| `GET` | `/api/experimental/nexum/session/{sessionID}/capabilities` |
| `POST` | `/api/experimental/nexum/session/{sessionID}/capabilities/{capabilityID}` |
| `POST` | `/api/experimental/nexum/mcp/{id}/oauth/authorize` |
| `GET` | `/api/experimental/nexum/mcp/oauth/{attemptID}` |
| `POST` | `/api/experimental/nexum/mcp/oauth/{attemptID}/complete` |
| `POST` | `/api/experimental/nexum/mcp/oauth/{attemptID}/cancel` |

## Health, capabilities, and model details

### Health

`GET /health/live` reports that the process is alive. `GET /health/ready`
reports that the Server can accept Runtime requests. Both are lightweight JSON
responses and may be called anonymously; they do not require a request body or
cookie. A caller should use the readiness result before creating a Session.

### Capabilities

`GET /api/nexum/capabilities` returns the protocol version, enabled feature
names, supported operations, event types, and interaction capabilities. Use the
returned status instead of assuming that an optional Model, Skill, Question, or
MCP port is configured.

### `GET` and `PUT /api/nexum/model`

The public model view contains safe configuration only:

| Field | Type | Meaning |
| --- | --- | --- |
| `baseUrl` | string | Upstream OpenAI-compatible endpoint |
| `model` | string | Upstream model name |
| `credentialConfigured` | boolean | Whether the backend has credentials |
| `credentialRef` | string, optional | Name/reference of the backend credential source |

`PUT` accepts the model configuration and saves it through the Runtime store.
It must not include credentials in a browser-visible response.

### Experimental model registry

`GET /api/experimental/nexum/models` returns `{ "data": { "models": [...] } }`.
Each model definition contains `id`, `kind` (`llm` or `multimodal`),
`capabilities` (`text`, `vision`, `reasoning`, `tool_calling`, or `streaming`),
`baseUrl`, `model`, `credentialConfigured`, and an optional `credentialRef`.
Credential values are never returned.

`PUT /api/experimental/nexum/models` creates or replaces one definition. The
JSON body requires `id`, `kind`, `capabilities`, `baseUrl`, and `model`, and may
contain `credential` or `credentialRef` (but not both). A `multimodal` model
intended for image interpretation must advertise the `vision` capability.

```http
PUT /api/experimental/nexum/models
Content-Type: application/json

{
  "id": "vision-parser",
  "kind": "multimodal",
  "capabilities": ["text", "vision", "streaming"],
  "baseUrl": "https://model.example/v1",
  "model": "vision-model",
  "credentialRef": "VISION_MODEL_API_KEY"
}
```

`PUT /api/experimental/nexum/models/{id}/default` selects the default task
model. When a prompt contains an image, the Core admission path first selects a
configured `multimodal` model with `vision`; it parses the image, keeps only
the normalized text and safe attachment summary, and then sends that text to
the default task model. If no suitable model exists, admission fails with
`422 NEXUM_MULTIMODAL_UNSUPPORTED` and the Session remains idle.

### `POST /api/nexum/model/probe`

The optional body is `{ "mode": "text" | "function_calling" | "both" }`;
the default is `both`. A successful probe reports capability status, not model
content or credential values. Invalid mode, missing configuration, upstream
authentication, timeout, and provider failures have distinct stable error
codes.

### Role prompt

`GET /api/nexum/role-prompt` returns `{ prompt, source, updatedAt? }`.
`PUT` accepts `{ "prompt": "..." }` with a non-empty string, and `DELETE`
restores the built-in default. The role prompt is injected as a Runtime system
message before model execution and is not copied into Session history. It is
not the same field as `session.prompt({ text })`.

## Detailed Session requests

### `GET /api/nexum/session`

Returns top-level `NexumSession[]`. Use it to render a sidebar. Child Sessions
remain stored and independently addressable through their known IDs and the
parent Session's experimental `subagents` endpoints; this endpoint does not
infer hierarchy from the working directory or display name. The response includes the
stable `id`, display `name`, working `directory`, lifecycle `status`, persisted
Agent `mode`, optional `sessionPrompt`, and other safe summary fields. It does
not include the full message history. `sessionPrompt` is a string up to 32,000
characters and is omitted when unset; it is distinct from the user's current
prompt message and the global Runtime role prompt.

### `POST /api/nexum/session`

Request body:

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `directory` | `string` | yes | Absolute working directory on the Server host |
| `name` | `string` | no | User-facing display label |
| `mode` | `string` | no | `plan` or `build`; defaults to `build` |
| `goalMode` | `boolean` | no | Enable Goal mode for the new Session; defaults to `false` |
| `sessionPrompt` | `string \| null` | no | Session-specific model guidance; `null` or a blank string leaves it unset |

The response contains the newly created stable `session.id`. With File or
SQLite Persistence, the Session record is written to the backend store before
the response is returned. The browser must use the returned ID for later calls.

### `PUT /api/nexum/session/{sessionID}`

Use this endpoint to change the display name, update the Session prompt, or
clear the Session prompt. At least one field is required; omitted fields keep
their current values.

```json
{
  "name": "Renamed Agent",
  "sessionPrompt": "使用表格输出，并先给结论。"
}
```

To clear only the Session prompt, send `{ "sessionPrompt": null }`. A blank
string is also treated as unset. The response is the updated Session snapshot;
the prompt is never copied into the canonical user/assistant message history.

This does not change the working directory, history, role prompt, or model.
Refresh the list or replace the local sidebar snapshot after success.

| HTTP status | `errorCode` | Meaning and caller action |
| --- | --- | --- |
| `200` | none | Session snapshot returned with the optional `sessionPrompt`. |
| `400` | `NEXUM_INVALID_REQUEST` | Body is missing, contains neither `name` nor `sessionPrompt`, uses a non-string/non-null `sessionPrompt`, or exceeds 32,000 characters. Correct the request. |
| `404` | `NEXUM_SESSION_NOT_FOUND` | Session does not exist; refresh the Session list. |
| `500` | `NEXUM_SESSION_UPDATE_FAILED` | Server-side update failure; retain the current snapshot and report the `traceId`. |

### `PUT /api/nexum/session/{sessionID}/mode`

Accepts `{ "mode": "plan" | "build" }` and returns the updated Session
snapshot. Plan mode allows read operations and writes below `.nexum/plans/` only;
Core rejects business-file writes, Shell, MCP, and Skill-management calls before
Permission evaluation. Build mode retains the regular tool and permission
behavior. The mode is persisted and a running Session cannot switch modes.

### `DELETE /api/nexum/session/{sessionID}`

Deletion is durable and destructive. It removes the Session's messages,
interactions, events, and runtime records according to the Persistence adapter;
it does not delete the working directory or global model configuration. The UI
should ask for confirmation, then clear the selected ID after success.

### `POST /api/experimental/nexum/session/{sessionID}/fork`

Creates a new independent Session from the source Session's persisted
canonical message history. `{sessionID}` is a required URL path parameter and
must be encoded as one path segment. There are no query, form, or cookie
parameters. The source may be running; Fork reads the history snapshot
available when the request is handled and does not interrupt the source run.

Request body:

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `name` | `string` | no | New display name; whitespace is trimmed |

An empty body object is valid. If `name` is omitted, the server uses
`<source name> (Fork)`. The response is the normal `NexumSession` envelope;
the new Session ID is in `data.id`. The new resource preserves the source
`directory`, `mode`, `promptProfile`, and optional `sessionPrompt`, starts
`idle`, and contains a copy of canonical history. It does not inherit events,
execution state, pending Permission/Question requests, or the source ID.

Each successful request creates a new Session and a new ID; the operation is
not idempotent. If history copying fails, the server compensates by removing
the partially created Session and returns a caller-safe error.

```bash
curl --request POST \
  'http://127.0.0.1:4097/api/experimental/nexum/session/session_001/fork' \
  --header 'Content-Type: application/json' \
  --header 'Accept: application/json' \
  --data '{"name":"Alternative approach"}'
```

| HTTP status | `errorCode` | Meaning and caller action |
| --- | --- | --- |
| `200` | none | Fork created; store `data.id` and use it for later Session calls. |
| `400` | `NEXUM_INVALID_REQUEST` | Body is not an object or `name` is not a non-empty string; fix the request. |
| `404` | `NEXUM_SESSION_NOT_FOUND` | Source Session does not exist; refresh the Session list. |
| `500` | `NEXUM_SESSION_FORK_FAILED` | Metadata/history copy failed; retry only if the caller can tolerate another new Session. |

### `GET /api/nexum/session/{sessionID}/state`

Returns `NexumSessionState`, including the Session snapshot, `canContinue`,
pending Permission and Question requests, the latest task timing summary, and
`lastSequence`. It is the first request after a page load or reconnect.

The optional `data.task` object has this shape:

| Field | Type | Meaning |
| --- | --- | --- |
| `executionID` | string | Stable identity for one accepted Prompt and all of its Goal Mode steps |
| `status` | `running \| waiting \| final` | `waiting` means recovery is possible; `final` means the task is completed, failed, cancelled, or recovery-exhausted |
| `taskStartedAt` | ISO-8601 string | Server admission time |
| `taskCompletedAt` | ISO-8601 string, optional | First final settlement time |
| `taskElapsedMs` | non-negative integer, optional | `taskCompletedAt - taskStartedAt` when final |

Permission waits, Question waits, tool calls, subagents, retries, and process
recovery remain part of the same running task. A legacy execution record that
has no task timing fields omits `data.task`; clients must not infer a duration
from Session `createdAt` or `updatedAt`.

```json
{
  "data": {
    "session": { "id": "session_01", "status": "running" },
    "task": {
      "executionID": "exec_01",
      "status": "running",
      "taskStartedAt": "2026-12-10T09:00:00.000Z"
    },
    "canContinue": false,
    "canCancel": true,
    "pendingPermissions": [],
    "pendingQuestions": [],
    "lastSequence": 42
  }
}
```

## Session history

### `GET /api/experimental/nexum/session/{sessionID}/messages`

Query parameters:

| Parameter | Type | Meaning |
| --- | --- | --- |
| `before` | string | Page boundary for older messages |
| `limit` | non-negative integer | Maximum number of messages |
| `snapshotID` | string | Keep pagination stable while new messages arrive |

The response is `NexumSessionMessages` with `messages`, `total`, `hasMore`, and
an optional `snapshotID`. Load `state()` first, load the initial history, then
subscribe to events from `state.lastSequence`. A custom UI should follow this
same order when switching Sessions. User history messages may include ordered
mixed `attachments`; clients should render the attachment name, MIME, kind, and
status as a summary, not the Base64 payload or a server path.

### `GET /api/experimental/nexum/session/{sessionID}/messages/{messageIndex}/attachments[/{attachmentIndex}]`

Read one historical image attachment on demand. `attachmentIndex` is an
optional path parameter and defaults to `0`, preserving the legacy single-image
caller. Both indexes must be ASCII decimal digits representing non-negative
safe integers; scientific notation, hexadecimal, decimals, negative values,
and other non-numeric segments return `400 NEXUM_INVALID_REQUEST`. The endpoint
returns only the selected image attachment's name, lowercase MIME, and Base64
content; the paginated history endpoint never inlines Base64. A selected
non-image attachment is not readable through this image-only route and returns
`404 NEXUM_ATTACHMENT_NOT_FOUND`.

#### Request

| Item | Contract |
| --- | --- |
| Method | `GET` |
| Path parameters | `sessionID`: Session ID; `messageIndex`: zero-based decimal history index; `attachmentIndex`: optional zero-based decimal image index, default `0` |
| Query parameters | Not applicable |
| Request body | Not applicable |
| Request headers | `Accept: application/json` optional; Bearer authentication follows the Server deployment policy |
| Request cookies | Not applicable |

```http
GET /api/experimental/nexum/session/session_01/messages/6/attachments/0
Accept: application/json
```

#### Success response

The response is `200 OK` with `Content-Type: application/json` and no response
cookie:

```json
{
  "data": {
    "name": "screen.png",
    "mime": "image/png",
    "base64": "AQIDBA=="
  },
  "meta": {
    "protocolVersion": "nexum.runtime.v1",
    "traceId": "trace_attachment_001"
  }
}
```

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `data.name` | string | yes | Original safe filename |
| `data.mime` | string | yes | Supported image MIME type, normalized to lowercase |
| `data.base64` | string | yes | Selected attachment content only, encoded as canonical Base64 |

#### Errors

| HTTP status | `errorCode` | Trigger and caller action |
| --- | --- | --- |
| `400` | `NEXUM_INVALID_REQUEST` | A path index is not a non-negative safe integer; correct the URL |
| `404` | `NEXUM_SESSION_NOT_FOUND` | Session does not exist; refresh the Session list |
| `404` | `NEXUM_MESSAGE_NOT_FOUND` | History message index does not exist; reload history |
| `404` | `NEXUM_ATTACHMENT_NOT_FOUND` | Attachment index is out of range, the selected message has no readable content, or the selected attachment is not an image; do not retry the same index |

Errors use the stable envelope and do not include Base64 from another
attachment, filesystem paths, credentials, or stack traces.

#### Complete example

```bash
curl --request GET \
  'http://127.0.0.1:4097/api/experimental/nexum/session/session_01/messages/6/attachments/0' \
  --header 'Accept: application/json' \
  --header 'Authorization: Bearer <ACCESS_TOKEN>'
```

## Run control details

### Prompt

```http
POST /api/nexum/session/{sessionID}/prompt
Content-Type: application/json

{ "text": "Summarize this project" }
```

The response only confirms durable admission. The model result arrives through
SSE. `text` is the user's current task; the Runtime role prompt is configured
separately through `/api/nexum/role-prompt`. Image attachments remain in the
canonical user message and are lowered by the OpenAI integration to data-URL
`image_url` content. Non-image files are not lowered by this task and are
rejected as unsupported during admission. The task timer starts at server
admission and continues while the
runtime is running or waiting; a new accepted Prompt gets a new `executionID`
and timer.

### Cancel and continue

`POST /api/nexum/session/{sessionID}/cancel` requests cancellation of the active
run and pending interaction. `POST
/api/experimental/nexum/session/{sessionID}/continue` resumes only when state
reports that continuation is allowed. Both operations should be followed by a
state read and event subscription.

## Permission policy

Pending requests are Session-scoped:

```http
GET /api/nexum/session/{sessionID}/permission
POST /api/nexum/session/{sessionID}/permission/{requestID}/reply
```

The reply decision is one of `allow_once`, `allow_always`, or `deny`. Policy
rules are managed separately:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/nexum/permission/policy` | List rules |
| `POST` | `/api/nexum/permission/policy` | Create a rule |
| `PUT` | `/api/nexum/permission/policy/{ruleID}` | Update a rule |
| `DELETE` | `/api/nexum/permission/policy/{ruleID}` | Remove a rule |

The server validates the request ID and owning Session. A stale, missing, or
cross-Session ID must return a stable error; the client should refresh rather
than retry the old card.

## Question operations

| Method | Path | Body |
| --- | --- | --- |
| `GET` | `/api/nexum/session/{sessionID}/question` | — |
| `POST` | `/api/nexum/session/{sessionID}/question/{requestID}/reply` | Ordered two-dimensional answer array |
| `POST` | `/api/nexum/session/{sessionID}/question/{requestID}/cancel` | — |

The answer array preserves the original Question order and supports both
single- and multi-select options. A UI should disable duplicate submission,
observe the matching event, and refresh state after a protocol error.

## Skill registration

Skill operations use safe summaries and never return absolute source paths,
secrets, or raw command output. The server's `skillRoot` option controls the
managed Skill storage base and must be an absolute path. Builtins supplied through
`builtins: [{ name, path }]` and registered Global copies are both stored under
`<skillRoot>/.nexum/skills`; private Session copies are stored under
`<skillRoot>/.nexum/sessions/<sessionID>/skills`. The original source is used
only during builtin installation, registration, or update and is never used for
later activation.

| Operation | Purpose |
| --- | --- |
| list/detail | Read registered Skill metadata and diagnostics |
| register | Register a source with stable `name` and `path` |
| register_many | Register up to 64 Global sources atomically using `{ name, path }` objects |
| update | Replace a registered Global source by `name` and `path`; the name must stay unchanged |
| refresh | Rescan the source and update the digest/status |
| validate | Check the source without activating it |
| activate | Use a ready Skill for a Session after Permission |
| unregister | Remove an external registry entry and its controlled Global copy; leave the original import source untouched; built-in entries return `NEXUM_SKILL_BUILTIN` |
| remove | Delete a registered Global controlled copy or a builtin controlled copy; unsupported entries return `NEXUM_SKILL_SOURCE_NOT_REMOVABLE` |

`ready`, `invalid`, and `conflict` are distinct states. A duplicate Skill ID
is not silently selected. Activation emits `skill.activated` or `skill.failed`.

### Global registration and update

```http
POST /api/nexum/skills/register
Content-Type: application/json

{ "name": "review", "path": "/workspace/skills/review" }
```

`POST /api/nexum/skills/register` is idempotent for the same name and content
digest.
The same endpoint accepts an array of up to 64 objects and returns an ordered
summary array under `data`:

```json
[
  { "name": "review", "path": "/workspace/skills/review" },
  { "name": "testing", "path": "/workspace/skills/testing" }
]
```

The batch commits atomically. It returns `409 NEXUM_SKILL_BATCH_CONFLICT` when
an existing same-name Skill has different content, and `400
NEXUM_SKILL_BATCH_INVALID` for duplicate names or invalid batch input. Use the
single `PUT` endpoint for updates.
Update a registered Global Skill with:

```http
PUT /api/nexum/skills/review
Content-Type: application/json

{ "name": "review", "path": "/workspace/skills/review-v2" }
```

The update validates the replacement before changing registrations and keeps
the operation serialized. A replacement with another Skill ID is rejected;
built-in entries return `409 NEXUM_SKILL_BUILTIN`.

### Session registration, update, and removal

```http
POST /api/nexum/session/<SESSION_ID>/skills
Content-Type: application/json

{ "name": "review", "path": "/workspace/skills/review" }
```

or copy an existing Global Skill:

```json
{ "name": "review" }
```

The same endpoint accepts a batch and returns `data` as an ordered array:

```json
[
  { "name": "review" },
  { "name": "testing", "path": "/workspace/skills/testing" }
]
```

`name` is required and `path` is optional. The server copies the source into the
Session-controlled directory, records `skillID`, description, digest, status,
and the internal managed path in the metadata index, then evaluates the
Session's `skill.use` permission. In ordinary mode, an unmatched permission
request is emitted as `permission.requested` for the control plane to approve;
Goal Mode auto-allows it. `skill.manage` approval alone is not sufficient for
Session activation. Later list/catalog operations use metadata; activation is
the point that reads the controlled Skill files.

Use `GET /api/nexum/session/<SESSION_ID>/skills/<SKILL_ID>` for one binding or
`POST /api/nexum/session/<SESSION_ID>/skills/refresh` (optionally with
`{ "name": "..." }`) to reconcile the private source and metadata digest.

Replace a private source with `PATCH /api/nexum/session/<SESSION_ID>/skills/review`
and `{ "name": "review", "path": "/workspace/skills/review-v2" }`; the directory swap is
atomic and the existing binding is retained. `DELETE` removes the Session
atomic and the existing binding is retained. `DELETE` removes the Session
binding, private source, and metadata together. If metadata persistence fails,
the private source is not silently removed and the request returns an error. A
successful Session delete also clears any remaining Session Skill metadata.
`DELETE /api/nexum/skills/{id}` unregisters an external
Global source and removes its controlled copy. `DELETE /source` removes the
controlled copy for built-ins.

### `DELETE /api/nexum/skills/{id}/source`

This destructive endpoint deletes a registered Global controlled copy or a `builtin`
Skill installed in `<skillRoot>/.nexum/skills`. It never deletes the original import
source. Callers must use the same
authentication and trace headers described above; the `{id}` path segment must
be URL-encoded.

On success the response is `{ "data": { "id": "example-skill", "deleted": true, "sourceDeleted": true } }`
and a `skill.updated` event with `change: "removed"` is published. A built-in
unregister request returns `409 NEXUM_SKILL_BUILTIN`; attempting this endpoint
for an unknown or unsupported Skill returns `409 NEXUM_SKILL_SOURCE_NOT_REMOVABLE`; an
unknown Skill returns `404 NEXUM_SKILL_NOT_FOUND`. Clients should keep the
current row and offer retry when a destructive request fails. A filesystem
failure that leaves the registration intact returns `500
NEXUM_SKILL_SOURCE_DELETE_FAILED`.
If Registry persistence fails before deletion, the source remains untouched and
the response is `500 NEXUM_SKILL_REGISTRY_STORAGE_FAILED`.

## MCP lifecycle and OAuth

The experimental prefix is `/api/experimental/nexum`:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/mcp` | List safe connection status |
| `POST` | `/mcp` | Register a remote URL |
| `POST` | `/mcp/{id}/connect` | Connect |
| `POST` | `/mcp/{id}/disconnect` | Disconnect |
| `DELETE` | `/mcp/{id}` | Remove registration |
| `GET` | `/mcp/{id}/tools` | Read tools |
| `GET` | `/mcp/{id}/resources` | Read resources |
| `GET` | `/mcp/{id}/prompts` | Read prompts |

OAuth is an attempt lifecycle: create an authorization attempt, query its
status, complete it with a loopback/redirect URL, or cancel it. Tokens and
client secrets are stored on the backend and are not returned by these routes.

## Event semantics

For the full event catalog, progress-critical payloads, the relationship between `orchestration.*` Journal entries and SSE, and a complete progress-panel example, see [Events, SSE, and Task Progress](../docs/capabilities/events.md). This section only summarizes common events and SSE wire details.

The SSE request is:

```http
GET /api/nexum/session/{sessionID}/events?afterSequence=42
Accept: text/event-stream
```

Each frame contains an event ID and a JSON `NexumEvent`. Clients should store
both `eventID` and `sequence`, deduplicate by event ID, and keep events scoped to
one Session. `run.started`, `run.completed`, `run.failed`, `run.cancelled`,
`run.timeout`, and `run.settled` may carry the optional nested `data.task`
summary described above. The existing `data.elapsedMs` remains the elapsed
time for the current run lifecycle; use `data.task.taskElapsedMs` for the full
Prompt-to-final duration. Terminal task summaries are immutable, so duplicate
terminal events must not reset a client timer. `run.settled` can be used to
release a local busy lock.

For example, a terminal SSE payload is:

```json
{
  "type": "run.completed",
  "runID": "exec_01",
  "data": {
    "elapsedMs": 17,
    "task": {
      "executionID": "exec_01",
      "status": "final",
      "taskStartedAt": "2026-12-10T09:00:00.000Z",
      "taskCompletedAt": "2026-12-10T09:00:04.125Z",
      "taskElapsedMs": 4125
    }
  }
}
```

## Minimal client example

```ts
const sessions = await client.experimental.nexum.session.list()
const sessionID = sessions[0]?.id

if (sessionID) {
  const state = await client.experimental.nexum.session.state({ sessionID })
  const history = await client.experimental.nexum.session.messages({ sessionID, limit: 50 })

  for await (const event of client.experimental.nexum.session.events(
    { sessionID },
    { afterSequence: state.lastSequence },
  )) {
    render(history, event)
  }
}
```

This is the complete restore pattern: query the Session, read its state and
history, then subscribe from the returned cursor. For the beginner walkthrough,
see [Build a complete Agent application](../docs/examples/full-stack-chat.md).

## Experimental workspace lifecycle

The `workspace_lifecycle` capability exposes provider-neutral Todo, WorkItem,
Mission, Attempt, and Workspace records. Discover its operations from
`GET /api/nexum/capabilities` before using them.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/experimental/nexum/work-items/todo` | Create an idempotent Todo and its Mission/Attempt records |
| `GET` | `/api/experimental/nexum/work-items` | List WorkItems |
| `GET` | `/api/experimental/nexum/work-items/{workItemID}` | Read a WorkItem with Missions, Attempts, and Workspaces |
| `GET` | `/api/experimental/nexum/work-items/{workItemID}/events` | Subscribe to replayable WorkItem lifecycle events over SSE |
| `GET` | `/api/experimental/nexum/workspaces/{workspaceID}` | Read a Workspace and its related records |
| `POST` | `/api/experimental/nexum/session/{sessionID}/subagents/{childSessionID}/workspace/integrate` | Integrate a completed child workspace |
| `POST` | `/api/experimental/nexum/session/{sessionID}/subagents/{childSessionID}/workspace/cleanup` | Clean up a completed child workspace safely |

Todo creation accepts `title`, optional `description`, `sessionID`, and a
provider-neutral `providerRef` (`provider`, `externalID`, optional `repository`
and `url`). `Idempotency-Key` or `requestID` makes retries return the original
records. Responses use the normal `{ data, meta }` envelope and preserve
`meta.traceId`.

The WorkItem event endpoint does not require a Session. It replays the durable
`work-item.created`, `mission.created`, and later Workspace lifecycle events
for that WorkItem, then keeps the SSE connection open for new events. Use
`Last-Event-ID` or `afterSequence` when reconnecting.

Integration and cleanup reuse the Subagent Coordinator's state gates. Repeated
calls are idempotent; a running child, dirty workspace, conflict, or unknown
ownership returns a stable conflict/error response and retains the workspace.
The existing `GET /api/nexum/session/{sessionID}/events` SSE stream carries
`subagent.workspace.integration.completed`,
`subagent.workspace.integration.conflicted`,
`subagent.workspace.cleanup.completed`, and
`subagent.workspace.cleanup.failed` events with request/trace correlation.

## Experimental external Agent registration

The experimental prefix is `/api/experimental/nexum`. External Agent
registration stores only a protocol descriptor. Credentials are referenced by
`authRef`; credential values and arbitrary authorization headers are rejected.
The HTTP adapter that executes a registered endpoint is a separate runtime
module.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/agents` | List registered Agent descriptors |
| `POST` | `/agents` | Register an HTTP Agent descriptor |
| `GET` | `/agents/{id}` | Read one descriptor |
| `PATCH` | `/agents/{id}` | Enable/disable an Agent or update its roles/capabilities |
| `GET` | `/agents/{id}/health` | Read the Registry health snapshot |

Registration body:

```json
{
  "id": "remote-coder",
  "displayName": "Remote Coder",
  "roles": ["coder"],
  "capabilities": ["text", "streaming", "code_edit"],
  "endpoint": "https://agent.example.test/v1",
  "authRef": "secret://remote-coder/api-key"
}
```

The server supplies `adapterID: "http-agent"`, `transport: "http"`, and the
current Agent Protocol version when omitted. Endpoints may use `http` or
`https`, but cannot include userinfo, query parameters, or fragments. The
health endpoint reports the descriptor's current Registry status and a
`checkedAt` timestamp; it is not a network probe until the HTTP adapter is
enabled.

Use `PATCH /agents/{id}` with `{ "disabled": true }` or
`{ "status": "available" }` to change availability. The same request may
replace the `roles` or `capabilities` arrays as the latest capability snapshot.
The Registry rejects disabled and unavailable Agents during resolution, so a
disabled Agent cannot be selected or started.

## Experimental external event intake

`POST /api/experimental/nexum/triggers` accepts a structured webhook delivery
and passes it to the configured Agent Trigger Intake. The server never creates a
Session or Task from an event; the configured rule must point to an existing
Task. `deliveryID` is the idempotency key, so replaying the same delivery
returns `duplicate: true` and does not enqueue another Inbox message.

```json
{
  "deliveryID": "github-delivery-001",
  "source": "github",
  "eventType": "pull_request.opened",
  "actor": "github:alice",
  "subject": "repo:acme/app#42",
  "occurredAt": "2026-12-20T00:00:00.000Z",
  "payload": { "repository": "acme/app", "action": "opened" }
}
```

The intake classifies deliveries as actor actions or state changes. Actor
action rules may filter by `from` and `subject`; state-change rules require a
`subject` and cannot use `from`. A matching rule writes a `control` message to
the target Task's Durable Inbox. Automatic continuation is reported in the
response's `wakeups` array only when the target Agent is explicitly allowlisted
for `reactive_wakeup`; otherwise the message remains pending for a safe
boundary consumer.

| Status | Error code | Meaning |
| --- | --- | --- |
| `200` | — | Delivery accepted or safely deduplicated |
| `400` | `NEXUM_TRIGGER_INVALID_REQUEST` | Invalid delivery shape or event fields |
| `404` | `NEXUM_TRIGGER_TARGET_NOT_FOUND` | Rule points to a missing Task |
| `503` | `NEXUM_TRIGGER_INTAKE_NOT_CONFIGURED` | Server has no Trigger Intake port |

The endpoint is experimental and requires the same server authentication as
other non-public runtime endpoints.

## Experimental Diff Review feedback

`POST /api/experimental/nexum/review-feedback` accepts a line-level review
comment only when it is bound to an existing `targetTaskID` or
`targetSessionID`. The request must identify the reviewed file, `baseRevision`,
`headRevision`, `startLine`, `endLine`, `side` (`base` or `head`), and comment
body. The server stores the original location and creates a pending delivery
record with idempotency key `review-feedback:<feedbackID>`.

```json
{
  "feedbackID": "review-42",
  "targetTaskID": "task-review",
  "filePath": "packages/app/src/index.ts",
  "baseRevision": "abc123",
  "headRevision": "def456",
  "startLine": 20,
  "endLine": 22,
  "side": "head",
  "body": "请处理这个分支。",
  "context": "该分支来自 pull request 的新增代码。"
}
```

The initial feedback status is `active`. When the injected Core Store has a
Durable Inbox or prompt-admission port, creation also performs one bounded
delivery attempt. Task targets become a `review-feedback` Inbox message;
Session targets use prompt admission. Delivery changes to `delivered` only
after the port accepts the structured payload, and a failed attempt remains
visible with `status: failed` for retry. Later runtime stages may mark the
feedback `stale` or `ambiguous` when a new diff cannot uniquely map the
original location, or `resolved` when the bound Agent reports it handled the
feedback. Repeated `feedbackID` submissions return `duplicate: true` and do
not create a second feedback or delivery record. The endpoint never creates an
implicit Session or Task.

The Core Store can publish `review.feedback.created`,
`review.feedback.delivered`, `review.feedback.delivery.failed`, and
`review.feedback.status.changed` events. ChatSurface consumes these events as
review-panel records and does not need to parse the Agent's natural-language
prompt.

| Status | Error code | Meaning |
| --- | --- | --- |
| `200` | — | Feedback accepted or safely deduplicated |
| `400` | `NEXUM_REVIEW_FEEDBACK_INVALID` | Missing target, file/revision, line range, side, or body |
| `404` | `NEXUM_REVIEW_FEEDBACK_TARGET_NOT_FOUND` | Bound Task or Session does not exist |
| `409` | `NEXUM_REVIEW_FEEDBACK_CONFLICT` | Same feedback ID was used with different content |
| `503` | `NEXUM_REVIEW_FEEDBACK_NOT_CONFIGURED` | Server has no Review Feedback Store port |

The endpoint is experimental and requires the same server authentication as
other non-public runtime endpoints.

When a new file revision is available, Core remaps a feedback location using
the old/new file text and optional context. A unique block match produces an
`active` mapping and updates the current line range to the new revision. No
match produces `stale`; more than one candidate produces `ambiguous`. Both
non-active outcomes retain the original revision and line range, and expose
the candidate list so a reviewer or Agent can resolve the location explicitly.
The runtime never silently selects one of several matching lines.

### HTTP Agent wire contract

`HttpAgentAdapter` sends a `POST` to the registered endpoint with
`Content-Type: application/json` and `Accept: text/event-stream, application/json`.
Every logical delivery carries the same `X-Nexum-Request-Id`,
`Idempotency-Key`, and `X-Nexum-Agent-Protocol: nexum.agent.v1` across bounded
retries. The JSON body contains `operation` (`start`, `resume`, or `recover`),
the task/dispatch/session identifiers, `text`, `attempt`, and the same
`idempotencyKey`.

The response may be SSE, NDJSON, or JSON. Each event must contain a known
`type` and structured `data`; SSE `id` or `sourceEventID` is the delivery key.
The adapter drops repeated delivery keys after reconnect, injects the local
Task/Dispatch/Agent association, and emits one terminal event. A response that
ends before a terminal event is retried within the configured finite retry
budget. Authentication, timeout, rate-limit, protocol, and connectivity
failures become stable `AgentAdapterError` codes without forwarding upstream
response bodies.

## Structured errors, task progress, and Browser routes (1.4.0)

Error responses keep the legacy envelope (`errorCode`, `message`, `traceId`, `meta.protocolVersion`, `meta.traceId`) and may add `error` (`NexumProtocolError` / Core `NexumErrorInfo`). `errorCode` is the HTTP route's stable code (for example `NEXUM_BROWSER_SESSION_NOT_FOUND`); `error.code` is the unified taxonomy code (for example `NEXUM_HTTP_ERROR`, `NEXUM_MODEL_NETWORK_ERROR`, or fallback `NEXUM_INTERNAL_ERROR`) and can differ. `error` also carries `type`, safe `message`, `retryable`, `recoverable`, `recoveryAction`, `phase`, `fingerprint`, and bounded `diagnostics` (`errorName`, `status`, `providerCode`, `retryAfterMs`, `requestBytes`, `providerRequestID`), plus optional `traceId`/`requestId`/`runID`/`executionID`. Raw prompts, credentials, headers, and stacks are never included.

Failure terminal payloads (`run.failed`, `session.failed`, `run.settled`) and recovery events expose `continuationAvailable`: when `false`, the client must not offer manual Continue/retry of the same context. Goal-supervised recovery uses `session.recovery.pending` with `recovery: "goal_supervisor"` and resumes automatically when recoverable.

`orchestration.task.updated` is delivered on Session SSE with `data` shaped as `NexumOrchestrationTaskUpdatedEventData`: `{ planID, task, progress }` (`progress: NexumOrchestrationState`, with per-task `status` in `queued`/`running`/`completed`/`blocked`/`failed`/`cancelled`, `dependsOn`, `updatedAt`, optional `activity` and `failureCode`).

### Browser HTTP API

Browser HTTP control is experimental and mounted under `/api/experimental/nexum/session/{sessionID}/browser`. The TypeScript client exposes the same operations at `client.experimental.nexum.browser` (`listSessions`, `createSession`, `getSession`, `closeSession`, `createPage`, `observe`, `act`, `artifacts`). Runtime must be configured with Browser; otherwise these routes return `503` `NEXUM_BROWSER_UNAVAILABLE`.

| Method | Path (relative to `/api/experimental`) | Success / main input |
| --- | --- | --- |
| `GET` | `/nexum/session/{sessionID}/browser` | `200` `data: BrowserSession[]` owned by `sessionID` |
| `POST` | `/nexum/session/{sessionID}/browser` | Body `{ workspaceID?, profileID?, backend? }` (`backend` must match the runtime backend); `200` `data: BrowserSession` |
| `GET` | `/nexum/session/{sessionID}/browser/{browserSessionID}` | `200` `data: BrowserSession` |
| `DELETE` | `/nexum/session/{sessionID}/browser/{browserSessionID}` | Closes the Browser Session; `200` `data: { closed: true, browserSessionID }` |
| `POST` | `/nexum/session/{sessionID}/browser/{browserSessionID}/page` | Body `{ url?, title? }`; `200` `data: BrowserPage` |
| `POST` | `/nexum/session/{sessionID}/browser/{browserSessionID}/page/{pageID}/observe` | Body `{ includeDOM?, includeAccessibility?, includeScreenshot? }`; `200` `data: BrowserObservation` |
| `POST` | `/nexum/session/{sessionID}/browser/{browserSessionID}/page/{pageID}/action` | Body `BrowserAction` (`pageID` in body, if present, must match path); `200` `data: BrowserActionResult` |
| `GET` | `/nexum/session/{sessionID}/browser/{browserSessionID}/artifacts` | `200` `data: BrowserArtifact[]` |

All routes verify that the owner Nexum `sessionID` exists and that the Browser Session belongs to that owner (`403` `NEXUM_BROWSER_OWNERSHIP_DENIED`; missing resources return `404`). `act` requires the latest snapshot `observationID` and `revision`; stale references return `409`. Errors with an underlying Browser cause also include the structured `error` field.

# `nexum-ai/server`

[English](nexum-server.md) · [简体中文](nexum-server.zh-CN.md) · [日本語](nexum-server.ja-JP.md) · [한국어](nexum-server.ko-KR.md) · [Español](nexum-server.es.md) · [Português (Brasil)](nexum-server.pt-BR.md) · [繁體中文](nexum-server.zh-TW.md)

Import `startNexumServer` from `nexum-ai/server` to expose a composed Runtime over
HTTP/SSE.

## Responsibility

Server owns routing, JSON envelopes, SSE delivery, and the HTTP boundary for
Session, model, role prompt, Permission, Question, Skill, and capability APIs.
It does not own Core decisions or UI rendering.

## Public API

```ts
import { startNexumServer } from "nexum-ai/server"

const server = await startNexumServer({
  hostname: "127.0.0.1",
  port: 4097,
})

await server.stop()
```

| Option | Meaning |
| --- | --- |
| `runtime` | Already-composed `NexumDefaultRuntime`; otherwise a default is created |
| `hostname` | HTTP listen address |
| `port` | HTTP listen port |
| `authToken` | Bearer token for non-loopback deployment |
| `rolePromptStore` | Custom role prompt store |
| `rolePromptFile` | Role prompt file path |

The return value is a `NexumServer` handle with `url` and `stop()`.

## Routes and references

Session routes create, list, update, delete, and read state/history. Prompt,
continue, and cancel drive execution; events are delivered as ordered SSE;
Permission and Question routes expose pending interactions and replies. Read
the [Runtime API](../../apis/nexum.md) for exact paths and payloads.

For non-loopback deployment, configure authentication and a safe host policy.
Server is the transport boundary; Persistence and Application remain the owners
of storage and runtime composition.

## Capability mapping

| Capability | Server behavior |
| --- | --- |
| Health/Capabilities | Return protocol identity, supported operations, and event types |
| Model/Role Prompt | Read, update, reset, and probe Runtime configuration |
| Session | Create, list, update, delete, and read state/history |
| Prompt/Continue/Cancel | Start, resume, or cancel a run |
| Events | Deliver ordered Session events over SSE |
| Permission/Question | Expose pending items and replies |
| Skill | Expose global discovery, registration, update, refresh, validation, removal, and Session-private add/update/delete |

Session Skill routes operate on the selected Session only:

```text
GET    /api/nexum/session/{sessionID}/skills
POST   /api/nexum/session/{sessionID}/skills
GET    /api/nexum/session/{sessionID}/skills/{skillID}
POST   /api/nexum/session/{sessionID}/skills/refresh
PUT    /api/nexum/session/{sessionID}/skills/{skillID}
PATCH  /api/nexum/session/{sessionID}/skills/{skillID}
DELETE /api/nexum/session/{sessionID}/skills/{skillID}
```

The `POST` route accepts a required `name` and an optional `path`; a name-only
request copies the matching Global Skill, while `name + path` is copied into
the Session-controlled Skill directory before metadata is stored.
`PATCH` atomically replaces a private source and `DELETE` removes the private
source and binding. `PUT` enables a Global Skill for compatibility. All routes
reuse the Application `skill.use` permission boundary and return safe Skill
metadata with binding status. Server never returns Skill source text,
credentials, or managed absolute paths.

When a capability is loaded asynchronously, Server returns what is available
now. Client code should refresh the matching list or item when its update event
arrives; Server should not turn plugin loading into a request timeout.

## Release 1.4.0 capabilities

- `startNexumServer` accepts `browser` options for the composed runtime. Browser control routes live under `/api/experimental/nexum/session/:sessionID/browser`: session list/create/get/close, page create, `observe`/`action`, and `artifacts`. Unconfigured Browser returns `503` `NEXUM_BROWSER_UNAVAILABLE`; cross-owner access returns `403` `NEXUM_BROWSER_OWNERSHIP_DENIED`.
- Runtime/HTTP failures use the safe error envelope (`errorCode`, `message`, `traceId`, `meta.protocolVersion`) and attach `error` (`toNexumErrorInfo`) when an underlying cause is available. Internal error markers are stripped before serialization.
- Orchestration execution publishes deduplicated `orchestration.task.updated` events over Session SSE, and terminal events expose `continuationAvailable` for safe replay decisions.

[Browser Runtime](../capabilities/browser.md)

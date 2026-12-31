# MCP Server lifecycle

[English](mcp.md) · [简体中文](mcp.zh-CN.md) · [日本語](mcp.ja-JP.md) · [한국어](mcp.ko-KR.md) · [Español](mcp.es.md) · [Português (Brasil)](mcp.pt-BR.md) · [繁體中文](mcp.zh-TW.md)

MCP integration registers either a remote HTTP server or a local stdio server,
connects it when needed, discovers tools/resources/prompts, and forwards calls
through the Runtime. The UI should show the current status and authorization
state rather than managing a raw JSON-RPC connection.

## Unified registration model

Registration has two independent dimensions:

- **Transport**: HTTP is a remote MCP server. Stdio is a local MCP server whose
  child process is started and owned by the Runtime. Both transports use the
  same Runtime Registry, status, retry, discovery, permission, and cleanup
  paths.
- **Scope**: Global is visible to every Session and persists in the Runtime
  configuration. Session is visible only to one Session and is removed when
  that Session closes. The identity is `scope + serverID`, so the same `id` may
  exist once globally and once in a Session.

CLI, Client, and Web are adapters over the Runtime: CLI registers and diagnoses,
Client calls the HTTP API, and Web renders the snapshot. None of them owns an
MCP transport or a second connection state machine. MCP Server counts are kept
separate from MCP Tool counts and local Function Calling tools. A tool returned
by an MCP server's `tools/list` is an MCP Tool and is called through
`tools/call`; a function declared directly by the application is a local Tool,
even though both can be exposed to a model as Function Calling definitions.

## Lifecycle

1. Register an HTTP or stdio configuration.
2. Connect and observe the server status.
3. Discover tools, resources, or prompts.
4. Invoke a capability through the Runtime and Permission policy.
5. Disconnect or remove the registration when it is no longer needed.

## HTTP API surface

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/mcp` | List registered server status |
| `POST` | `/mcp` | Register an HTTP or stdio server |
| `POST` | `/mcp/{id}/connect` | Connect |
| `POST` | `/mcp/{id}/disconnect` | Disconnect |
| `DELETE` | `/mcp/{id}` | Remove registration |
| `GET` | `/mcp/{id}/tools` | Read tools |
| `GET` | `/mcp/{id}/resources` | Read resources |
| `GET` | `/mcp/{id}/prompts` | Read prompts |

OAuth authorization is exposed as an attempt lifecycle: create an attempt,
read its status, complete it with the redirect URL, or cancel it. Exact request
and response fields are in the [Runtime API](../../apis/nexum.md).

An HTTP registration uses `url`:

```json
{
  "id": "remote-search",
  "name": "Remote Search",
  "transport": "http",
  "url": "https://example.com/mcp"
}
```

A local registration uses `transport: "stdio"`, `command`, and `args`:

```json
{
  "id": "github-tools",
  "name": "GitHub Tools",
  "transport": "stdio",
  "command": "node",
  "args": ["./mcp/github-server.mjs"],
  "cwd": "/workspace/project",
  "env": { "GITHUB_HOST": "github.com" }
}
```

The Runtime owns the child process and passes its stdin/stdout to the MCP SDK;
`cwd` and `env` are applied only to that child. Do not put tokens or other
credential-shaped values in `env`; those keys are rejected before persistence.
A stdio server does not use
OAuth or a URL. Both forms can be supplied as `mcpServers` when creating a
local Runtime. The configuration Store persists them by `id`; reusing the same
`id` with the same normalized configuration is a no-op, while a different
configuration fails instead of silently overwriting the persisted entry.

## Status and retry behavior

The normal status flow is `disabled → pending → retrying → connected`. A
temporary connection failure is retried with bounded delays; invalid
configuration, a request for user authorization, or an explicit disconnect
does not start an automatic retry loop. The Runtime owns the connection and
cleans up the transport and timers when a server or Runtime closes.

The status snapshot may expose a retry attempt and next retry time, but it must
not expose authorization headers, cookies, tokens, secrets, API keys, or OAuth
credentials. A UI can poll while a server is `pending` or `retrying` and stop
polling when the page is hidden or unloaded.

## OAuth boundary

OAuth uses a short-lived attempt ID, expiry, cancellation, state, and PKCE
verifier. Prefer a loopback callback on `127.0.0.1`; when a browser callback is
not available, submit the complete redirect URL to the completion endpoint.
Tokens and client secrets are stored in the credential store and are never
returned by the list, event, tool, or error APIs.

## Tool bridge

Connected tools are registered in the Application Tool Registry with names of
the form `mcp__{server_namespace}__{tool_name}` and retain the MCP
`inputSchema`. Execution still passes through normal Permission and cancellation
boundaries. Tool/resource/prompt catalog changes trigger a refresh event rather
than requiring the UI to create its own JSON-RPC transport.

## Browser tools and one shared MCP Registry

Browser adapters and MCP passthrough share the single MCP Registry injected by Application; Browser never creates a parallel connection registry. In `browser` `normalized` mode, raw MCP tools of the selected adapter server are hidden from the model catalog and replaced by capability-gated `browser_*` (including `browser_inspect_batch` when its capabilities are declared) tools.

In `passthrough` (`browser.passthrough: { serverID, scope? }`), original `mcp__...` tools matching `serverID`, `scope`, and Session visibility remain exposed. Calls use permission action `mcp.call` and resource `mcp://<server>/<tool>` with Session binding isolation. Passthrough does not alter MCP registration, OAuth, credentials, reconnects, or Tool Changed refreshes. See [Browser Runtime](browser.md).

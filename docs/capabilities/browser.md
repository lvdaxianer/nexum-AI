# Browser Runtime

English · [简体中文](browser.zh-CN.md) · [繁體中文](browser.zh-TW.md) · [Español](browser.es.md) · [日本語](browser.ja-JP.md) · [한국어](browser.ko-KR.md) · [Português (Brasil)](browser.pt-BR.md)

Browser is an opt-in Nexum module composed of Core's Browser Contract, Application's Runtime/Tool Catalog, and Integrations adapters. Without `browser` configuration, Runtime creates no browser, extra MCP connection, or Browser Tool. Every MCP-backed Browser Adapter and MCP passthrough shares the single MCP Registry injected by Application.

## Normalized mode

`normalized` maps the selected Provider to standard Browser Tools: `browser_snapshot`, `browser_inspect_batch`, `browser_navigate`, `browser_click`, `browser_fill`, `browser_press`, `browser_scroll`, `browser_wait`, `browser_screenshot`, `browser_console_messages`, `browser_network_requests`, `browser_request`, and `browser_login`. The adapter's capability descriptor controls which tools enter the model catalog; unsupported capabilities return `browser_unsupported_capability` instead of pretending to work.

### Independent URL batch inspection

`browser_inspect_batch` is the high-level Application entry that runs ordered `navigate -> observe` per URL. It enters the model Tool catalog only when the explicitly selected adapter declares both `browser.navigate` and `browser.observe`.

Core's batch scheduler (`createNexumBrowserBatchScheduler`, `NEXUM_BROWSER_BATCH_DEFAULTS` from `nexum-ai/core`) enforces bounded adaptive batches: at most 2 logical items per batch, a 6-second time budget, 8 admission cost, and at most 1 extra retry per failed item by default. Each URL costs 2 admission units (one navigation plus one observation); a retry only re-runs the current item and does not add admission cost. One tool call may span multiple batches, up to 32 URLs of at most 2,048 characters each.

Each item returns `completed`, `failed`, or `pending` with elapsed time, attempt count, and observation. One failed URL never discards successful items; overall status is `completed`, `partial`, or `failed`. External cancellation leaves only unstarted items `pending`. URL usernames, passwords, sensitive query parameters, and fragments are redacted.

Batch inspection never combines click, fill, press, login, or arbitrary requests. Stateful actions that depend on dynamic page state remain single-step tools and must carry the latest `observationID` and `revision`.

## Normalized adapters

| Adapter ID | Provider | Backend | Notes |
| --- | --- | --- | --- |
| `playwright-mcp` | Playwright MCP | `headless-remote` | Reuses a connected MCP Server; basic actions and screenshots follow `tools/list` |
| `chrome-devtools` | Chrome DevTools Protocol | `cdp-attach` or transport-declared remote backend | Reuses the host CDP Transport; no local fallback |
| `browser-use-mcp` | browser-use MCP | `headless-remote` | Maps only explicitly supported tools such as `browser_exec`, `browser_screenshot`, `browser_login` |
| `browserbase` | Browserbase | `headless-remote` | Manages remote Session/Page lifecycle through `BrowserbaseTransport` |

The three adapters added after `playwright-mcp` (`chrome-devtools`, `browser-use-mcp`, `browserbase`) only support `normalized` mode. The host registers and explicitly selects an adapter through `adapterSelection`; Providers never switch automatically and never fall back silently to a local browser.

Using Playwright MCP as an example, MCP Transport and credentials stay with the host; the adapter only references an already connected `serverID`:

```ts
import { createNexumBrowserAdapterRegistry, createNexumBrowserArtifactStore } from "nexum-ai/core"
import { createEmbeddedRuntime } from "nexum-ai/application"
import { createPlaywrightMcpBrowserAdapter } from "nexum-ai/integrations"
import type { McpPort } from "nexum-ai/core"

declare const mcp: McpPort
const artifactStore = createNexumBrowserArtifactStore()
const adapter = createPlaywrightMcpBrowserAdapter({ mcp, serverID: "playwright", artifactStore })
const adapters = createNexumBrowserAdapterRegistry({ adapters: [adapter] })

const runtime = createEmbeddedRuntime({
  browser: {
    adapterRegistry: adapters,
    adapterSelection: { adapterID: "playwright-mcp", mode: "normalized" },
    adapterRegistryOwnership: "owned",
    artifactStore,
  },
})
```

`adapterRegistryOwnership` defaults to `borrowed`. Set it to `owned` only when the Registry belongs exclusively to this Runtime; `runtime.close()` then closes the Registry after Browser Sessions and Backends close. A shared Registry is never closed early by one Runtime.

Each Browser Session is bound to a workspace and optionally an owner Session. Deleting the owner Nexum Session closes its Browser Pages/Sessions before removing MCP Session scope; closing Runtime releases remaining Browser resources along the same boundary. Browser events flow into Runtime EventSink through `browser.events`; large content such as screenshots returns a reference from `NexumBrowserArtifactStore` rather than entering normal events inline.

### Bounded diagnostics, requests, and login

- `browser_console_messages` and `browser_network_requests` return bounded summaries of at most 500 entries and 8 KiB of text; Network URLs have usernames, passwords, and sensitive query parameters removed.
- `browser_request` permits only HTTP(S) `GET`, `POST`, `PUT`, `PATCH`, and `DELETE`, bodies up to 64 KiB, and timeouts up to 30 s. Callers cannot supply raw or sensitive headers; response headers are redacted and oversized responses return a stable error.
- `browser_login` accepts only `credentialRef`, optional `loginURL`, and timeout — never passwords, cookies, storage, or tokens. Secrets resolve inside the host credential boundary and never enter prompts, tool results, events, or adapter config.
- Diagnostics, requests, and login still pass through Session/Workspace ownership and Browser Permission, and tools appear only for declared capabilities. Adapter configs store `credentialRef` only (for example `browserbase/api-key`); browser-use MCP `browser_login` must match the adapter's configured `credentialRef`.

## Passthrough mode

When an MCP Server has no normalized adapter, or you need vendor-specific tools, pass through only the chosen Server:

```ts
const runtime = createEmbeddedRuntime({
  browser: {
    passthrough: {
      serverID: "browser-use",
      scope: { kind: "global" },
    },
  },
})
```

Passthrough does not disguise raw MCP tools as Browser Contract tools; it reuses the MCP Registry and Session Tool Runtime. Only tools matching `serverID`, `scope`, and current Session visibility enter the catalog. Without `browser.passthrough`, ordinary MCP behavior is unchanged. Passthrough calls use permission action `mcp.call` on resource `mcp://<server>/<tool>` and keep Session binding isolation. Passthrough changes exposure only, not MCP registration, OAuth, Credential Store, reconnect, or Tool Changed refresh lifecycles.

## Security and capability boundaries

- The host selects the adapter; the model cannot switch Providers and there is no fallback.
- Credentials, cookies, storage, Authorization headers, and MCP Transports never enter Browser Adapter config.
- Actions carry snapshot `observationID` and `revision`; stale references return `browser_observation_stale`.
- Vendor-specific tools and unmapped MCP tools stay in Passthrough instead of expanding Core's Browser Contract.

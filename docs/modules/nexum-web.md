# `nexum-ai/web`

[English](nexum-web.md) · [简体中文](nexum-web.zh-CN.md) · [日本語](nexum-web.ja-JP.md) · [한국어](nexum-web.ko-KR.md) · [Español](nexum-web.es.md) · [Português (Brasil)](nexum-web.pt-BR.md) · [繁體中文](nexum-web.zh-TW.md)

The Web module is the vendor-neutral seam for optional network search and page fetching. The workspace package is `@nexum/web`; public consumers import it from `nexum-ai/web`.

## Public API

| API | Purpose |
| --- | --- |
| `createNexumWebBindingRegistry(options)` | Register search/fetch Providers and Runtime defaults |
| `NexumWebSearchProvider` | Stable search Provider contract |
| `NexumWebFetchProvider` | Stable page-fetch Provider contract |
| `NexumWebBinding` | Runtime or Session Provider binding |
| `NexumWebCredentialSource` | Explicit `value`, `env`, or `credential` source |
| `NEXUM_WEB_TOOL_DEFINITIONS` | Stable `web_search` and `web_fetch` model tools |

Web is opt-in. If Application receives no Web registry, neither model tool is exposed. Use `runtime.createSession({ web })` for a Session binding or `runtime.bindWeb(sessionID, web)` after creation. A Session binding overrides the Runtime binding for the same capability.

```ts
import { createNexumWebBindingRegistry } from "nexum-ai/web"
import { HttpWebFetchProvider, TavilySearchProvider } from "nexum-ai/integrations"
import { createEmbeddedRuntime } from "nexum-ai/application"

const web = createNexumWebBindingRegistry({
  searchProviders: [new TavilySearchProvider()],
  fetchProviders: [new HttpWebFetchProvider()],
  runtimeBinding: {
    search: { providerID: "tavily", credential: { source: "env", name: "TAVILY_API_KEY" } },
    fetch: { providerID: "http-fetch" },
  },
})
const runtime = createEmbeddedRuntime({ model, web })
const session = await runtime.createSession({ directory: process.cwd() })
```

Credentials are resolved only when a binding explicitly references them. Raw credentials are process-local and are not part of Session persistence, prompts, events, or tool results. Provider implementations live in `nexum-ai/integrations`; this module does not depend on a search vendor.

## Dependency boundary

`@nexum/web` depends on Core types only. Integrations implement its contracts; Application composes the registry into the existing Session Tool catalog, Permission, cancellation, timeout, and ToolPort flow.

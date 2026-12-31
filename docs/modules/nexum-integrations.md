# `nexum-ai/integrations`

[English](nexum-integrations.md) · [简体中文](nexum-integrations.zh-CN.md) · [日本語](nexum-integrations.ja-JP.md) · [한국어](nexum-integrations.ko-KR.md) · [Español](nexum-integrations.es.md) · [Português (Brasil)](nexum-integrations.pt-BR.md) · [繁體中文](nexum-integrations.zh-TW.md)

Integrations connect external systems to Core ports. Import them from
`nexum-ai/integrations`.

## Public API

| API | Input | Returns | Use |
| --- | --- | --- | --- |
| `createOpenAICompatibleModelPort(options)` | model config and request/timeout settings | `ModelPort` | Connect an OpenAI-compatible provider |
| `createLocalHostAdapter(options?)` | working directory and execution boundary | `HostPort` | Files and Shell |
| `createLocalDirectoryValidator()` | none | directory validator | Validate Session directories |
| `createNexumProjectContextPort(options)` | project and context sources | context port | Project instructions and context |
| `createLocalSkillSource(options)` | Optional `skillRoot` (defaults to the user's home directory) | Skill source | Manage the controlled Global/Session Skill directories |
| `createHttpMcpAdapter(options)` | MCP URL, auth, request settings | `McpPort` | HTTP MCP Server |
| `createStdioMcpAdapter(options)` | command, args, environment | `McpPort` | stdio MCP Server |

## Model adapter subpaths

For the complete provider matrix and configuration guide, see
[Model adapters](../capabilities/model-adapters.md).

Model integration is protocol-oriented. The stable Core contract describes a
model port, adapter, preset, capabilities, and modalities; the concrete
transport remains replaceable. The built-in implementations are available from
the existing package through subpaths, without introducing another npm package:

```ts
import {
  createNexumConfiguredModelPort,
  createNexumIntegrationProtocolRegistry,
  createNexumOfficialModelAdapterRegistry,
  createNexumOfficialProviderCatalog,
} from "nexum-ai/integrations/model-adapters"

const protocols = createNexumIntegrationProtocolRegistry()
const adapters = createNexumOfficialModelAdapterRegistry({ protocolRegistry: protocols })
const catalog = createNexumOfficialProviderCatalog({ config: modelConfig })
```

The default official profiles include OpenAI Responses, Anthropic Messages,
DeepSeek, and Moonshot/Kimi presets. The catalog publishes safe model metadata
such as `adapterID`, `presetID`, `modelType`, input/output modalities, and
capabilities. It never publishes API keys or upstream URLs. Built-in entries are
marked `presetSource: "built-in"`; a matching local configuration is retained
as `presetSource: "overridden"`, while an unrelated custom adapter is
`"user-defined"`.

Users select a catalog preset and provide only their credential reference in
their application settings; the runtime resolves the credential at request
time. A missing credential returns the stable `not_configured` model error and
does not issue an upstream request. Applications can register their own
`NexumModelAdapter` and protocol implementation against the same Core ports.

Adapters are environment boundaries. They do not own Session persistence,
Application orchestration, permission policy, or UI state. See [external
integrations](../capabilities/integrations.md) and [Application](nexum-application.md).

## Security and cancellation rules

The local Host resolves paths inside the validated working directory and
propagates `AbortSignal` to Shell and file operations. The model adapter keeps
credentials on the backend, normalizes streaming and JSON responses, and maps
provider failures to stable Core errors. MCP adapters expose safe status and
catalog data without returning OAuth tokens or client secrets.

Choose an Integration when the external technology changes. Keep Session,
Permission, and UI behavior in Core/Application/Surface rather than embedding
those decisions inside an adapter.

## Release 1.4.0 capabilities

- Four normalized Browser Adapter factories are exported from `nexum-ai/integrations`: `createPlaywrightMcpBrowserAdapter` (`playwright-mcp`), `createChromeDevToolsBrowserAdapter` (`chrome-devtools`), `createBrowserUseMcpBrowserAdapter` (`browser-use-mcp`), and `createBrowserbaseBrowserAdapter` (`browserbase`), alongside `BrowserbaseTransport` types.
- Only the host selects the adapter; there is no Provider auto-switch or local-browser fallback. MCP-backed adapters reuse the existing `McpPort`/MCP Registry rather than opening a second registry or changing passthrough tool names.
- Model adapters (`chat-completions`, `messages`, `responses`) classify network, authentication, timeout, rate-limit, and upstream failures into stable typed error codes while preserving safe provider diagnostics and redacting credentials.

[Browser Runtime](../capabilities/browser.md)

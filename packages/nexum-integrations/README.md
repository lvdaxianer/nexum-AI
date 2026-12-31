# Nexum integrations

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum integrations is published at `nexum-ai/integrations`. It provides the integrations boundary of the Nexum Runtime.

The built-in model catalog contains 9 official adapters and 50 presets for OpenAI,
Anthropic, DeepSeek, Moonshot/Kimi, Qwen, GLM, MiniMax, Mistral, and Gemini.
All presets reuse the protocol-neutral Core contracts and require the user to provide
the credential; custom adapters remain supported through the same subpaths.

## Capacity parameters

Model presets expose `contextWindow` (total context capacity) and optional
`maxOutputTokens` (verified maximum output). They are model metadata, not the
same as the Messages protocol's `maxTokens`, which defaults to `8,192` and is
serialized as upstream `max_tokens`. See the [model adapter capacity reference](../../docs/capabilities/model-adapters.md).

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/integrations`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import {
  createNexumIntegrationProtocolRegistry,
  createNexumOfficialModelAdapterRegistry,
  createNexumOfficialProviderCatalog,
} from "nexum-ai/integrations/model-adapters"

const protocols = createNexumIntegrationProtocolRegistry()
const adapters = createNexumOfficialModelAdapterRegistry({ protocolRegistry: protocols })
const catalog = createNexumOfficialProviderCatalog({ config: modelConfig })
```

```ts
import { createOpenAICompatibleModelPort, createLocalHostAdapter } from "nexum-ai/integrations"

const model = createOpenAICompatibleModelPort({ baseUrl, apiKey, model })
const host = createLocalHostAdapter({ directory: process.cwd() })
```

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-integrations.md)
- [Runtime API](../../apis/nexum.md)

## File attachments

Supported extensions: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz, and .tgz.


Nexum accepts text, configuration, source-code, Markdown, CSV, DOC/DOCX, and PDF files, plus ZIP, TAR, TAR.GZ, and TGZ archives. ChatSurface keeps a file inline only when it is at most 64 KiB and its estimated content is at most 8,000 tokens; images remain bounded inline multimodal attachments.

Larger files are uploaded to a Runtime-managed, Session-scoped attachment workspace separate from the project workspace. Uploads use resumable binary chunks of about 8 MiB, idempotency keys, checksum validation, and status polling. The Prompt carries only an attachment reference, never a large Base64 payload or the server's absolute path.

Models retrieve resources on demand through bounded lexical search and file/line-range reads. Results include source metadata and are capped per call; full-file contents are not placed into context automatically. OCR, RAR, 7z, encrypted archives, and recursive nested-archive extraction are not supported.
## License

MIT

## Release 1.4.0 capabilities

- Four normalized Browser Adapter factories are exported from `nexum-ai/integrations`: `createPlaywrightMcpBrowserAdapter` (`playwright-mcp`), `createChromeDevToolsBrowserAdapter` (`chrome-devtools`), `createBrowserUseMcpBrowserAdapter` (`browser-use-mcp`), and `createBrowserbaseBrowserAdapter` (`browserbase`), alongside `BrowserbaseTransport` types.
- Only the host selects the adapter; there is no Provider auto-switch or local-browser fallback. MCP-backed adapters reuse the existing `McpPort`/MCP Registry rather than opening a second registry or changing passthrough tool names.
- Model adapters (`chat-completions`, `messages`, `responses`) classify network, authentication, timeout, rate-limit, and upstream failures into stable typed error codes while preserving safe provider diagnostics and redacting credentials.

[Browser Runtime](../../docs/capabilities/browser.md)

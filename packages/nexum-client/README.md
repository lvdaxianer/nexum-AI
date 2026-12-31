# Nexum client

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum client is published at `nexum-ai/client`. It provides the client boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/client`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import { Nexum } from "nexum-ai/client"

const client = Nexum.make({ baseUrl: "http://127.0.0.1:4097" })
const capabilities = await client.capabilities()
const locale = await client.experimental.nexum.locale.get()
await client.experimental.nexum.locale.update({ locale: "en-US" })
```

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-client.md)
- [Runtime API](../../apis/nexum.md)

## File attachments

Supported extensions: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz, and .tgz.


Nexum accepts text, configuration, source-code, Markdown, CSV, DOC/DOCX, and PDF files, plus ZIP, TAR, TAR.GZ, and TGZ archives. ChatSurface keeps a file inline only when it is at most 64 KiB and its estimated content is at most 8,000 tokens; images remain bounded inline multimodal attachments.

Larger files are uploaded to a Runtime-managed, Session-scoped attachment workspace separate from the project workspace. Uploads use resumable binary chunks of about 8 MiB, idempotency keys, checksum validation, and status polling. The Prompt carries only an attachment reference, never a large Base64 payload or the server's absolute path.

Models retrieve resources on demand through bounded lexical search and file/line-range reads. Results include source metadata and are capped per call; full-file contents are not placed into context automatically. OCR, RAR, 7z, encrypted archives, and recursive nested-archive extraction are not supported.
## License

MIT

## Release 1.4.0 capabilities

- HTTP failures throw `NexumClientError`: legacy `code`/`errorCode`, `status`, and `traceId` remain available, while `error` (`NexumClientErrorDetails`) always provides normalized `code`, `type`, safe `message`, and optional `retryable`, `recoverable`, `recoveryAction`, `phase`, `fingerprint`, and sanitized `diagnostics`. Legacy responses get a safe fallback error.
- Experimental Browser HTTP control is available under `client.experimental.nexum.browser`: `listSessions`, `createSession`, `getSession`, `closeSession`, `createPage`, `observe`, `act`, and `artifacts` (all scoped by owner `sessionID`). Browser must be enabled on the Server or calls return `503` with `NEXUM_BROWSER_UNAVAILABLE`.

[Browser Runtime](../../docs/capabilities/browser.md)

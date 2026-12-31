# Nexum server

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum server is published at `nexum-ai/server`. It provides the server boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/server`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import { createSqliteRuntime } from "nexum-ai/application"
import { startNexumServer } from "nexum-ai/server"

const runtime = await createSqliteRuntime({ databasePath: ".nexum-ai/nexum.db" })
const server = await startNexumServer({ runtime, port: 4097 })
console.log(server.url)
```

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-server.md)
- [Runtime API](../../apis/nexum.md)

## File attachments

Supported extensions: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .xlsx, .doc/.docx, .pdf, .zip, .tar, .tar.gz, and .tgz.


Nexum accepts text, configuration, source-code, Markdown, CSV, XLSX, DOC/DOCX, and PDF files, plus ZIP, TAR, TAR.GZ, and TGZ archives. XLSX workbooks are parsed locally by sheet and indexed for bounded search and reads. ChatSurface keeps a file inline only when it is at most 64 KiB and its estimated content is at most 8,000 tokens; images remain bounded inline multimodal attachments.

Larger files are uploaded to a Runtime-managed, Session-scoped attachment workspace separate from the project workspace. Uploads use resumable binary chunks of about 8 MiB, idempotency keys, checksum validation, and status polling. The Prompt carries only an attachment reference, never a large Base64 payload or the server's absolute path.

Models retrieve resources on demand through bounded lexical search and file/line-range reads. Results include source metadata and are capped per call; full-file contents are not placed into context automatically. OCR, RAR, 7z, encrypted archives, and recursive nested-archive extraction are not supported.
## License

MIT

## Release 1.4.0 capabilities

- `startNexumServer` accepts `browser` options for the composed runtime. Browser control routes live under `/api/experimental/nexum/session/:sessionID/browser`: session list/create/get/close, page create, `observe`/`action`, and `artifacts`. Unconfigured Browser returns `503` `NEXUM_BROWSER_UNAVAILABLE`; cross-owner access returns `403` `NEXUM_BROWSER_OWNERSHIP_DENIED`.
- Runtime/HTTP failures use the safe error envelope (`errorCode`, `message`, `traceId`, `meta.protocolVersion`) and attach `error` (`toNexumErrorInfo`) when an underlying cause is available. Internal error markers are stripped before serialization.
- Orchestration execution publishes deduplicated `orchestration.task.updated` events over Session SSE, and terminal events expose `continuationAvailable` for safe replay decisions.

[Browser Runtime](../../docs/capabilities/browser.md)

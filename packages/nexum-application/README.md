# Nexum application

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum application is published at `nexum-ai/application`. It provides the application boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/application`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import { createEmbeddedRuntime } from "nexum-ai/application"
import type { ModelPort } from "nexum-ai/core"

declare const model: ModelPort
const runtime = createEmbeddedRuntime({ model, defaultAgentMode: "plan" })
const session = await runtime.sessionService.create({
  directory: process.cwd(),
  name: "demo",
  mode: "build",
})
await runtime.codingLoop.run({ sessionID: session.sessionID, text: "检查当前项目" })
```

## Plugin model stream

Plugin model access exposes `NexumPluginModelPort.stream`, an async iterable of protocol-neutral `reasoning`, `text`, and `completed` chunks. A Plugin that needs full observability should consume `stream`; `complete` remains a convenience collector for existing integrations. The host forwards the provider's actual non-empty reasoning chunks and publishes the corresponding `plugin.model.*` events to the same Session event stream used by the main Agent. Plugins must not fabricate or summarize reasoning in place of provider chunks.

```ts
for await (const chunk of context.services.model.stream({
  purpose: "task-analysis",
  messages,
  runID: input.runID,
  executionID: input.executionID,
})) {
  if (chunk.type === "reasoning") observe(chunk.content)
  if (chunk.type === "text") collect(chunk.content)
}
```

When the provider returns no reasoning chunks, the host emits `plugin.model.reasoning.unavailable` instead of inventing one. UI consumers can render Plugin reasoning beside main Agent events by checking the `plugin.model.*` event type and `data.pluginID`; no separate drawer or transport is required.

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-application.md)
- [Runtime API](../../apis/nexum.md)

## File attachments

Supported extensions: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz, and .tgz.


Nexum accepts text, configuration, source-code, Markdown, CSV, DOC/DOCX, and PDF files, plus ZIP, TAR, TAR.GZ, and TGZ archives. ChatSurface keeps a file inline only when it is at most 64 KiB and its estimated content is at most 8,000 tokens; images remain bounded inline multimodal attachments.

Larger files are uploaded to a Runtime-managed, Session-scoped attachment workspace separate from the project workspace. Uploads use resumable binary chunks of about 8 MiB, idempotency keys, checksum validation, and status polling. The Prompt carries only an attachment reference, never a large Base64 payload or the server's absolute path.

Models retrieve resources on demand through bounded lexical search and file/line-range reads. Results include source metadata and are capped per call; full-file contents are not placed into context automatically. OCR, RAR, 7z, encrypted archives, and recursive nested-archive extraction are not supported.
## Tools and on-demand tool loading

- **Default workspace tools**: Application registers `read`, `write`, `delete`, `list` and `search` by default inside the Session workspace behind Host Port and Permission Policy (`read`/`list`/`search` → `read` permission; `write`/`delete` → `write` permission). Legacy `edit` is only a compatibility execution alias and is not in the default model catalog.
- **Attachment-aware lazy tools**: pass `toolResolvers` to `NexumRuntimeOptions` or call `runtime.registerToolResolver(...)` with factories such as `createCsvToolResolver`, `createPdfToolResolver` and `createSpreadsheetToolResolver` from `nexum-ai/function-calling/...`. Runtime resolves them per model request from attachment metadata (`ready` status, dot-prefixed extension, MIME, size) in a Session-isolated catalog, without mutating catalogs on import.
- **Executor and collision rules**: prebuilt Resolver factories contribute nothing without a configured `dataSource`. Host global built-in tool names (such as built-in `attachment_search`/`attachment_read`) take precedence over Function Calling Group or Resolver duplicates so tool schemas do not switch when attachments become `ready`; Skill Session Tools keep precedence over globals. See the localized [Function Calling guide](../../packages/nexum-function-calling/README.md)

## License

MIT

## Release 1.4.0 capabilities

- `NexumRuntimeOptions.browser` is opt-in. `browser.adapterRegistry` + `browser.adapterSelection` select one normalized adapter; `browser.passthrough` filters raw MCP tools by `serverID` and optional `scope`. Both share the single injected MCP Registry, and `browser_inspect_batch` appears only when the adapter declares `browser.navigate` and `browser.observe`.
- Orchestration progress is projected to `NexumOrchestrationState` and published as `orchestration.task.updated` with `{ planID, task, progress }`, deduplicated by state/task fingerprint. Blocked dependency propagation and safe `activity` / `failureCode` summaries keep Surface consumers read-only and bounded.

[Browser Runtime](../../docs/capabilities/browser.md)

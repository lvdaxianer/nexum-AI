# Nexum core

English · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

Nexum core is published at `nexum-ai/core`. It provides the core boundary of the Nexum Runtime.

## Installation

```bash
npm install nexum-ai
```

## Public entry

Import the package from `nexum-ai/core`. Keep Core, Protocol, Server, Client and Surface boundaries separate when composing a Runtime.

## Example

```ts
import { createNexumCodingLoop, createNexumSessionService } from "nexum-ai/core"

const sessions = createNexumSessionService({
  store,
  executionStore,
  directoryValidator,
  defaultAgentMode: "plan",
})
const loop = createNexumCodingLoop({ model, sessions, tools, permission, context })
```

## Related documentation

- [Nexum documentation hub](../../docs/README.md)
- [Module documentation](../../docs/modules/nexum-core.md)
- [Runtime API](../../apis/nexum.md)

## File attachments

Supported extensions: .txt, .md, .properties, .json, .yaml/.yml, .js/.ts, .py, .java, .go, .rs, .c/.cpp, .css/.html/.xml, .csv, .doc/.docx, .pdf, .zip, .tar, .tar.gz, and .tgz.


Nexum accepts text, configuration, source-code, Markdown, CSV, DOC/DOCX, and PDF files, plus ZIP, TAR, TAR.GZ, and TGZ archives. ChatSurface keeps a file inline only when it is at most 64 KiB and its estimated content is at most 8,000 tokens; images remain bounded inline multimodal attachments.

Larger files are uploaded to a Runtime-managed, Session-scoped attachment workspace separate from the project workspace. Uploads use resumable binary chunks of about 8 MiB, idempotency keys, checksum validation, and status polling. The Prompt carries only an attachment reference, never a large Base64 payload or the server's absolute path.

Models retrieve resources on demand through bounded lexical search and file/line-range reads. Results include source metadata and are capped per call; full-file contents are not placed into context automatically. OCR, RAR, 7z, encrypted archives, and recursive nested-archive extraction are not supported.
## License

MIT

## Release 1.4.0 capabilities

- **Unified errors**: `NexumErrorInfo`, `toNexumErrorInfo`, `isNexumErrorInfo` and the `NEXUM_ERROR_CODES`, `NEXUM_ERROR_TYPES`, `NEXUM_ERROR_PHASES`, `NEXUM_RECOVERY_ACTIONS` constants classify failures safely (30 codes including `NEXUM_MODEL_NETWORK_ERROR` and fallback `NEXUM_INTERNAL_ERROR`). Diagnostics are whitelisted and never include credentials, prompts, or stacks.
- **GoalRun and Supervisor**: `decideNexumGoalSupervisor`, `createNexumGoalCriteria`, and `replayNexumGoalRun` back durable `GoalRun` state. Facts (`goal.started`, `goal.criteria.frozen`, `goal.evidence.recorded`, `goal.decision`) freeze objective/criteria and accept only verification-boundary evidence. Decisions are `continue`, `recover`, `completed`, `blocked`, `cancelled`, and `needs_attention` (default no-progress threshold: 3). Only verified non-empty evidence plus all frozen criteria passing permits verified completion.
- **Browser primitives**: Core exports `createNexumBrowserAdapterRegistry`, `createNexumBrowserBatchScheduler`, and `NEXUM_BROWSER_BATCH_DEFAULTS`. `browser_inspect_batch` batches independent `navigate -> observe` work (defaults: 2 items, 6 s, maxActionsPerBatch 8, 1 retry); stateful actions stay single-step with `observationID`/`revision`.

[Browser Runtime](../../docs/capabilities/browser.md)

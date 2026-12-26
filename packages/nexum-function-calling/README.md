# Nexum Function Calling

Function Calling is published through the single package `nexum-ai`, not as a separate public `@nexum/*` package.

```bash
npm install nexum-ai
```

Import the protocol-first registry or a prebuilt group from stable subpaths:

```ts
import { createNexumToolRegistry } from "nexum-ai/function-calling"
import { createCsvTools } from "nexum-ai/function-calling/csv"
import { createFilesystemTools } from "nexum-ai/function-calling/filesystem"

const registry = createNexumToolRegistry({ sessionID: "session-1", capabilities: ["csv.read"] })
registry.registerGroup(createCsvTools(csvDataSource))
registry.registerGroup(createFilesystemTools(filesystemDataSource))
```

The package is exported by default at build time, but tools are never injected into an Agent automatically. Register one Tool or one Group explicitly for the target Session. Tool definitions and results are protocol-serializable, and implementations receive abstract capability Ports rather than concrete filesystems, databases, HTTP clients, or model SDKs.

Built-in groups include `attachment.readonly`, `dataset.csv`, `dataset.json`, `document.readonly`, `filesystem`, `browser.readonly`, `shell`, and `orchestration`. The package no longer publishes the duplicate Git, Web, or legacy Workspace groups. The `filesystem` group is read-only; hosts that need mutations should use the default Application `write` and `delete` tools behind Host and Permission policies.

Hosts may register all groups up front and install a Session-scoped visibility resolver. The resolver can expose `dataset.csv` for a ready CSV attachment, `dataset.json` for ready JSON, and `document.readonly` for ready PDF/DOCX/Markdown/text resources. Pending or failed parsing keeps only generic attachment access. Importing this package never injects tools automatically.

CSV tools expose bounded `csv_inspect`, `csv_sample`, `csv_query`, and `csv_aggregate` operations. They accept structured columns, filters, pagination cursors, and measures; arbitrary SQL is not accepted. Large attachments remain in the Session-scoped attachment workspace and are read on demand with bounded results.

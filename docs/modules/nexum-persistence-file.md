# `nexum-ai/persistence/file`

[English](nexum-persistence-file.md) · [简体中文](nexum-persistence-file.zh-CN.md) · [日本語](nexum-persistence-file.ja-JP.md) · [한국어](nexum-persistence-file.ko-KR.md) · [Español](nexum-persistence-file.es.md) · [Português (Brasil)](nexum-persistence-file.pt-BR.md) · [繁體中文](nexum-persistence-file.zh-TW.md)

File Persistence stores Sessions, messages, events, interactions, and runtime
configuration in a local data directory. It is intended for local CLI and
single-machine applications.

## Public API

```ts
import { createFilePersistence } from "nexum-ai/persistence/file"

const persistence = createFilePersistence({
  dataDirectory: ".nexum",
})
```

| Option | Type | Required | Meaning |
| --- | --- | --- | --- |
| `dataDirectory` | `string` | yes | Directory for runtime data files |

Keep the data directory outside the published source tree and back it up
separately. File Persistence does not automatically migrate its data to SQLite.

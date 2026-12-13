# `nexum-ai/persistence/memory`

[English](nexum-persistence-memory.md) · [简体中文](nexum-persistence-memory.zh-CN.md) · [日本語](nexum-persistence-memory.ja-JP.md) · [한국어](nexum-persistence-memory.ko-KR.md) · [Español](nexum-persistence-memory.es.md) · [Português (Brasil)](nexum-persistence-memory.pt-BR.md) · [繁體中文](nexum-persistence-memory.zh-TW.md)

Memory Persistence is useful for embedded runtimes and fast tests. It creates
no file or database and each composition starts with independent state.

## Public API

```ts
import { createMemoryPersistence } from "nexum-ai/persistence/memory"

const persistence = createMemoryPersistence()
```

`createMemoryPersistence()` returns the complete in-memory Persistence
composition. Data is lost when the process closes. Use [File Persistence](nexum-persistence-file.md)
or [SQLite Persistence](nexum-persistence-sqlite.md) when recovery is required.
